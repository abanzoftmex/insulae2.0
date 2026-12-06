import { Prisma } from "@prisma/client";
import { prisma } from "@/shared/infrastructure/db/prisma";
import type {
  CreateWarehouseMovementInput,
  UpdateWarehouseItemInput,
  WarehouseDashboardData,
  WarehouseInventoryRow,
  WarehouseMovementRow,
  WarehouseMovementType,
  WarehouseResponsibleSummaryRow,
  WarehouseStockSummaryRow,
} from "../domain/warehouse";
import {
  computeInventoryFinancials,
  computeRestockQty,
  computeStockBalance,
  computeStockStatus,
  roundCurrency,
} from "../domain/warehouse-calculations";

export class WarehouseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WarehouseError";
  }
}

const SKU_PREFIX = "ALM-SV";

function getMovementFolioPrefix(type: WarehouseMovementType): string {
  switch (type) {
    case "ENTRADA":
      return "VE-SV";
    case "SALIDA":
      return "VS-SV";
    case "BAJA":
      return "VB-SV";
  }
}

export async function nextWarehouseSequenceCode(
  tx: Prisma.TransactionClient,
  condominiumId: string,
  prefix: string,
): Promise<string> {
  const seq = await tx.warehouseSequence.upsert({
    where: {
      condominiumId_prefix: { condominiumId, prefix },
    },
    create: {
      condominiumId,
      prefix,
      lastNumber: 1,
    },
    update: {
      lastNumber: { increment: 1 },
    },
    select: { lastNumber: true },
  });

  return `${prefix}-${String(seq.lastNumber).padStart(4, "0")}`;
}

export async function syncExpenseToWarehouseInTx(
  tx: Prisma.TransactionClient,
  input: {
    condominiumId: string;
    expenseId: string;
    isFixedAsset: boolean;
    entryDate?: Date | null;
  },
): Promise<void> {
  const existing = await tx.warehouseItem.findUnique({
    where: { expenseId: input.expenseId },
    select: { id: true, isActive: true },
  });

  if (input.isFixedAsset) {
    if (existing) {
      if (!existing.isActive) {
        await tx.warehouseItem.update({
          where: { id: existing.id },
          data: { isActive: true },
        });
      }
      return;
    }

    const sku = await nextWarehouseSequenceCode(tx, input.condominiumId, SKU_PREFIX);
    await tx.warehouseItem.create({
      data: {
        condominiumId: input.condominiumId,
        expenseId: input.expenseId,
        sku,
        entryDate: input.entryDate ?? null,
        quantity: 1,
        unit: "Pieza",
        minStock: 0,
        depreciation: 0,
        isActive: true,
      },
    });
    return;
  }

  if (existing && existing.isActive) {
    await tx.warehouseItem.update({
      where: { id: existing.id },
      data: { isActive: false },
    });
  }
}

export async function syncAllFixedAssetsForCondominium(
  condominiumId: string,
): Promise<void> {
  const fixedExpenses = await prisma.expense.findMany({
    where: {
      condominiumId,
      isActive: true,
      isFixedAsset: true,
    },
    orderBy: [{ date: "asc" }, { id: "asc" }],
    select: {
      id: true,
      date: true,
      warehouseItem: { select: { id: true, isActive: true } },
    },
  });

  const missingOrInactive = fixedExpenses.filter(
    (e) => !e.warehouseItem || !e.warehouseItem.isActive,
  );

  if (missingOrInactive.length > 0) {
    await prisma.$transaction(async (tx) => {
      for (const exp of missingOrInactive) {
        await syncExpenseToWarehouseInTx(tx, {
          condominiumId,
          expenseId: exp.id,
          isFixedAsset: true,
          entryDate: exp.date,
        });
      }
    });
  }

  await prisma.warehouseItem.updateMany({
    where: {
      condominiumId,
      isActive: true,
      expense: {
        OR: [{ isActive: false }, { isFixedAsset: false }],
      },
    },
    data: { isActive: false },
  });
}

function aggregateMovementsByItem(
  movements: Array<{
    warehouseItemId: string;
    type: WarehouseMovementType;
    damagedQty: number;
    totalQty: number;
  }>,
): Map<string, { entriesQty: number; exitsQty: number; bajasQty: number }> {
  const map = new Map<
    string,
    { entriesQty: number; exitsQty: number; bajasQty: number }
  >();

  for (const m of movements) {
    const bucket = map.get(m.warehouseItemId) ?? {
      entriesQty: 0,
      exitsQty: 0,
      bajasQty: 0,
    };
    if (m.type === "ENTRADA") {
      bucket.entriesQty += m.totalQty;
      bucket.bajasQty += m.damagedQty;
    } else if (m.type === "SALIDA") {
      bucket.exitsQty += m.totalQty;
    } else if (m.type === "BAJA") {
      bucket.bajasQty += m.totalQty;
    }
    map.set(m.warehouseItemId, bucket);
  }

  return map;
}

export async function getWarehouseDashboard(
  condominiumId: string,
  condominiumName: string,
): Promise<WarehouseDashboardData> {
  await syncAllFixedAssetsForCondominium(condominiumId);

  const [items, rawMovements] = await Promise.all([
    prisma.warehouseItem.findMany({
      where: {
        condominiumId,
        isActive: true,
        expense: { isActive: true, isFixedAsset: true },
      },
      orderBy: [{ sku: "asc" }],
      include: {
        expense: {
          include: {
            budgetConcept: {
              include: { group: true },
            },
          },
        },
      },
    }),
    prisma.warehouseMovement.findMany({
      where: { condominiumId },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      include: {
        warehouseItem: {
          include: {
            expense: {
              select: { concept: true, amount: true },
            },
          },
        },
      },
    }),
  ]);

  const movementTotals = aggregateMovementsByItem(rawMovements);

  const inventoryRows: WarehouseInventoryRow[] = [];
  const stockSummaryRows: WarehouseStockSummaryRow[] = [];
  const itemLiveState = new Map<
    string,
    { currentStock: number; status: WarehouseInventoryRow["status"]; unitPriceWithIva: number }
  >();

  for (const item of items) {
    const unitPriceOriginal = Number(item.expense.amount);
    const depreciation = Number(item.depreciation);
    const financials = computeInventoryFinancials(unitPriceOriginal, depreciation);

    const mov = movementTotals.get(item.id) ?? {
      entriesQty: 0,
      exitsQty: 0,
      bajasQty: 0,
    };

    const currentStock = computeStockBalance({
      purchasedQty: item.quantity,
      entriesQty: mov.entriesQty,
      exitsQty: mov.exitsQty,
      bajasQty: mov.bajasQty,
    });

    const restockQty = computeRestockQty(item.minStock, currentStock);
    const status = computeStockStatus(currentStock, item.minStock);

    itemLiveState.set(item.id, {
      currentStock,
      status,
      unitPriceWithIva: financials.unitPriceWithIva,
    });

    inventoryRows.push({
      id: item.id,
      expenseId: item.expenseId,
      budgetConceptName: item.expense.budgetConcept?.name ?? null,
      budgetGroupName: item.expense.budgetConcept?.group?.name ?? null,
      projectName: item.expense.projectName ?? item.expense.legacyProjectName ?? null,
      paymentMethod: item.expense.paymentMethod ?? null,
      unitPriceOriginal,
      description: item.expense.concept,
      expenseDate: item.expense.date.toISOString(),
      receiptUrl: item.expense.receiptUrl ?? null,
      legacyReceipt: item.expense.legacyReceipt ?? null,
      isFixedAsset: item.expense.isFixedAsset,
      sku: item.sku,
      supplier: item.supplier ?? null,
      entryDate: item.entryDate ? item.entryDate.toISOString() : null,
      requestedBy: item.requestedBy ?? null,
      quantity: item.quantity,
      unit: item.unit,
      minStock: item.minStock,
      depreciation,
      unitPriceWithIva: financials.unitPriceWithIva,
      ivaIncluded: financials.ivaIncluded,
      unitCostWithoutIva: financials.unitCostWithoutIva,
      totalCostWithIva: financials.totalCostWithIva,
      currentStock,
      restockQty,
      currentCost: financials.currentCost,
      status,
    });

    stockSummaryRows.push({
      warehouseItemId: item.id,
      sku: item.sku,
      description: item.expense.concept,
      purchasedQty: item.quantity,
      inventoryStock: currentStock,
      entriesQty: mov.entriesQty,
      exitsQty: mov.exitsQty,
      bajasQty: mov.bajasQty,
      currentStock,
      minStock: item.minStock,
      status,
    });
  }

  const movements: WarehouseMovementRow[] = rawMovements.map((m) => {
    const live = itemLiveState.get(m.warehouseItemId);
    const unitPriceWithIva = live?.unitPriceWithIva ?? roundCurrency(Number(m.warehouseItem.expense.amount));
    const skuCurrentStock = live?.currentStock ?? 0;
    const skuStatus = live?.status ?? "AGOTADO";

    return {
      id: m.id,
      folio: m.folio,
      type: m.type,
      date: m.date.toISOString(),
      warehouseItemId: m.warehouseItemId,
      sku: m.warehouseItem.sku,
      description: m.warehouseItem.expense.concept,
      areaOrProject: m.areaOrProject ?? null,
      responsible: m.responsible ?? null,
      goodQty: m.goodQty,
      regularQty: m.regularQty,
      lostQty: m.lostQty,
      damagedQty: m.damagedQty,
      totalQty: m.totalQty,
      notes: m.notes ?? null,
      unitPriceWithIva,
      skuCurrentStock,
      skuStatus,
    };
  });

  const respMap = new Map<string, WarehouseResponsibleSummaryRow>();
  for (const m of movements) {
    const label = m.responsible?.trim() || "(Sin responsable)";
    const current = respMap.get(label) ?? {
      responsible: label,
      movementsCount: 0,
      entriesUnits: 0,
      entriesCost: 0,
      exitsUnits: 0,
      exitsCost: 0,
      bajasUnits: 0,
      bajasCost: 0,
      debtAmount: 0,
      status: "SIN ADEUDO",
    };

    const moveCost = roundCurrency(m.totalQty * m.unitPriceWithIva);
    current.movementsCount += 1;
    if (m.type === "ENTRADA") {
      current.entriesUnits += m.totalQty;
      current.entriesCost = roundCurrency(current.entriesCost + moveCost);
    } else if (m.type === "SALIDA") {
      current.exitsUnits += m.totalQty;
      current.exitsCost = roundCurrency(current.exitsCost + moveCost);
    } else if (m.type === "BAJA") {
      current.bajasUnits += m.totalQty;
      current.bajasCost = roundCurrency(current.bajasCost + moveCost);
    }
    respMap.set(label, current);
  }

  const responsibleSummary = Array.from(respMap.values())
    .map((row) => {
      const debtAmount = roundCurrency(row.exitsCost - row.entriesCost);
      return {
        ...row,
        debtAmount,
        status: (debtAmount > 0 ? "CON ADEUDO" : "SIN ADEUDO") as "CON ADEUDO" | "SIN ADEUDO",
      };
    })
    .sort((a, b) => a.responsible.localeCompare(b.responsible, "es", { sensitivity: "base" }));

  const totalInvestment = roundCurrency(
    inventoryRows.reduce((sum, r) => sum + r.totalCostWithIva, 0),
  );
  const purchasedUnits = inventoryRows.reduce((sum, r) => sum + r.quantity, 0);
  const skusWithStock = inventoryRows.filter((r) => r.currentStock > 0).length;
  const toRestockCount = inventoryRows.filter((r) => r.status === "REORDENAR").length;
  const outOfStockCount = inventoryRows.filter((r) => r.status === "AGOTADO").length;
  const availableUnits = inventoryRows.reduce((sum, r) => sum + Math.max(0, r.currentStock), 0);
  const totalCurrentCost = roundCurrency(
    inventoryRows.reduce((sum, r) => sum + r.currentCost, 0),
  );

  return {
    condominiumId,
    condominiumName,
    indicators: {
      totalInvestment,
      purchasedUnits,
      skusWithStock,
      toRestockCount,
      totalCurrentCost,
      availableUnits,
      outOfStockCount,
    },
    inventoryRows,
    stockSummaryRows,
    movements,
    responsibleSummary,
  };
}

export async function updateWarehouseItemOperationalFields(
  id: string,
  input: UpdateWarehouseItemInput,
  condominiumId?: string,
): Promise<void> {
  if (!Number.isInteger(input.quantity) || input.quantity < 0) {
    throw new WarehouseError("La cantidad debe ser un número entero mayor o igual a 0.");
  }
  if (!Number.isInteger(input.minStock) || input.minStock < 0) {
    throw new WarehouseError("El stock mínimo debe ser un número entero mayor o igual a 0.");
  }
  if (!Number.isFinite(input.depreciation) || input.depreciation < 0 || input.depreciation > 1) {
    throw new WarehouseError("La depreciación debe estar entre 0% y 100%.");
  }
  const unit = input.unit.trim() || "Pieza";

  await prisma.$transaction(async (tx) => {
    // Bloqueo a nivel de fila para serializar cambios de existencias y evitar condiciones de carrera
    await tx.$executeRaw(Prisma.sql`SELECT id FROM "WarehouseItem" WHERE id = ${id} FOR UPDATE`);

    const existing = await tx.warehouseItem.findUnique({
      where: { id },
      select: { id: true, condominiumId: true },
    });
    if (!existing || (condominiumId && existing.condominiumId !== condominiumId)) {
      throw new WarehouseError("Registro de inventario no encontrado.");
    }

    const itemMovements = await tx.warehouseMovement.findMany({
      where: { warehouseItemId: id },
      select: { warehouseItemId: true, type: true, damagedQty: true, totalQty: true },
    });
    const mov = aggregateMovementsByItem(itemMovements).get(id) ?? {
      entriesQty: 0,
      exitsQty: 0,
      bajasQty: 0,
    };

    const nextStock = computeStockBalance({
      purchasedQty: input.quantity,
      entriesQty: mov.entriesQty,
      exitsQty: mov.exitsQty,
      bajasQty: mov.bajasQty,
    });

    if (nextStock < 0) {
      throw new WarehouseError(
        `No puedes reducir la cantidad a ${input.quantity} porque los movimientos registrados generarían stock negativo (${nextStock}).`,
      );
    }

    const parsedEntryDate = input.entryDate?.trim()
      ? new Date(`${input.entryDate.trim().slice(0, 10)}T00:00:00.000Z`)
      : null;

    if (parsedEntryDate && Number.isNaN(parsedEntryDate.getTime())) {
      throw new WarehouseError("La fecha de entrada no es válida.");
    }

    await tx.warehouseItem.update({
      where: { id },
      data: {
        supplier: input.supplier?.trim() || null,
        entryDate: parsedEntryDate,
        requestedBy: input.requestedBy?.trim() || null,
        quantity: input.quantity,
        unit,
        minStock: input.minStock,
        depreciation: input.depreciation,
      },
    });
  });
}

export async function toggleWarehouseItemFixedAsset(
  warehouseItemId: string,
  isFixedAsset: boolean,
  condominiumId?: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const item = await tx.warehouseItem.findUnique({
      where: { id: warehouseItemId },
      select: { id: true, expenseId: true, condominiumId: true },
    });
    if (!item || (condominiumId && item.condominiumId !== condominiumId)) {
      throw new WarehouseError("Registro de inventario no encontrado.");
    }

    await tx.expense.update({
      where: { id: item.expenseId },
      data: {
        isFixedAsset,
        ...(isFixedAsset ? {} : { inventoryNumber: null }),
      },
    });

    await tx.warehouseItem.update({
      where: { id: item.id },
      data: { isActive: isFixedAsset },
    });
  });
}

export async function createWarehouseMovement(
  condominiumId: string,
  input: CreateWarehouseMovementInput,
  createdByUserId: string | null,
): Promise<{ id: string; folio: string }> {
  const goodQty = Math.trunc(input.goodQty);
  const regularQty = Math.trunc(input.regularQty);
  const lostQty = Math.trunc(input.lostQty);
  const damagedQty = Math.trunc(input.damagedQty);

  if (
    !Number.isFinite(goodQty) ||
    !Number.isFinite(regularQty) ||
    !Number.isFinite(lostQty) ||
    !Number.isFinite(damagedQty) ||
    goodQty < 0 ||
    regularQty < 0 ||
    lostQty < 0 ||
    damagedQty < 0
  ) {
    throw new WarehouseError("Las cantidades por condición deben ser enteros mayores o iguales a 0.");
  }

  const totalQty = goodQty + regularQty + lostQty + damagedQty;
  if (totalQty <= 0) {
    throw new WarehouseError("Debes capturar al menos 1 unidad en alguna condición.");
  }

  const parsedDate = new Date(`${input.date.trim().slice(0, 10)}T00:00:00.000Z`);
  if (Number.isNaN(parsedDate.getTime())) {
    throw new WarehouseError("La fecha del movimiento no es válida.");
  }

  return prisma.$transaction(async (tx) => {
    // Bloqueo a nivel de fila sobre el artículo para evitar condiciones de carrera y stock negativo
    await tx.$executeRaw(
      Prisma.sql`SELECT id FROM "WarehouseItem" WHERE id = ${input.warehouseItemId} AND "condominiumId" = ${condominiumId} FOR UPDATE`,
    );

    const item = await tx.warehouseItem.findFirst({
      where: {
        id: input.warehouseItemId,
        condominiumId,
        isActive: true,
        expense: { isActive: true, isFixedAsset: true },
      },
      select: { id: true, sku: true, quantity: true },
    });

    if (!item) {
      throw new WarehouseError("El SKU seleccionado no existe o no está activo en Almacén.");
    }

    const existingMovements = await tx.warehouseMovement.findMany({
      where: { warehouseItemId: item.id },
      select: { warehouseItemId: true, type: true, damagedQty: true, totalQty: true },
    });

    const mov = aggregateMovementsByItem(existingMovements).get(item.id) ?? {
      entriesQty: 0,
      exitsQty: 0,
      bajasQty: 0,
    };

    const currentStock = computeStockBalance({
      purchasedQty: item.quantity,
      entriesQty: mov.entriesQty,
      exitsQty: mov.exitsQty,
      bajasQty: mov.bajasQty,
    });

    if (input.type === "SALIDA" || input.type === "BAJA") {
      if (currentStock - totalQty < 0) {
        throw new WarehouseError(
          `Stock insuficiente para ${item.sku}. Stock actual: ${currentStock}, solicitado: ${totalQty}. No se permiten existencias negativas.`,
        );
      }
    }

    const prefix = getMovementFolioPrefix(input.type);
    const folio = await nextWarehouseSequenceCode(tx, condominiumId, prefix);

    const created = await tx.warehouseMovement.create({
      data: {
        condominiumId,
        warehouseItemId: item.id,
        folio,
        type: input.type,
        date: parsedDate,
        areaOrProject: input.areaOrProject?.trim() || null,
        responsible: input.responsible?.trim() || null,
        goodQty,
        regularQty,
        lostQty,
        damagedQty,
        totalQty,
        notes: input.notes?.trim() || null,
        createdByUserId,
      },
      select: { id: true, folio: true },
    });

    return created;
  });
}
