import { Prisma } from "@prisma/client";
import { prisma } from "../../../shared/infrastructure/db/prisma";
import { syncExpenseToWarehouseInTx } from "../../warehouse/infrastructure/prisma-warehouse.repository";
import {
  ExpenseRepository,
  ExpenseListFilter,
  ExpenseRecord,
  SaveExpenseInput,
} from "../domain/expense.repository";

const expenseIncludes = {
  budgetConcept: {
    include: {
      group: true,
    },
  },
} satisfies Prisma.ExpenseInclude;

type PrismaExpenseWithIncludes = Prisma.ExpenseGetPayload<{
  include: typeof expenseIncludes;
}>;

function mapToRecord(row: PrismaExpenseWithIncludes): ExpenseRecord {
  return {
    id: row.id,
    date: row.date,
    concept: row.concept,
    amount: Number(row.amount),
    paymentMethod: row.paymentMethod,
    reference: row.reference ?? null,
    notes: row.notes,
    receiptUrl: row.receiptUrl ?? null,
    projectName: row.projectName ?? row.legacyProjectName, // Fallback to legacy project
    isFixedAsset: row.isFixedAsset,
    inventoryNumber: row.inventoryNumber ?? null,
    isActive: row.isActive,
    budgetConceptId: row.budgetConceptId,
    budgetConceptName: row.budgetConcept?.name ?? null,
    budgetGroupName: row.budgetConcept?.group?.name ?? null,
  };
}

export class PrismaExpenseRepository implements ExpenseRepository {
  async findAll(filter: ExpenseListFilter): Promise<ExpenseRecord[]> {
    const where: Prisma.ExpenseWhereInput = {
      condominiumId: filter.condominiumId,
      isActive: true, // Only show active expenses
    };

    if (filter.search && filter.search.trim().length > 0) {
      const term = filter.search.trim();
      const cleanNumStr = term.replace(/[\$,\s]/g, "");
      const numVal = parseFloat(cleanNumStr);
      const isNumeric = !isNaN(numVal) && cleanNumStr.length > 0;

      where.OR = [
        { concept: { contains: term, mode: "insensitive" } },
        { reference: { contains: term, mode: "insensitive" } },
        { projectName: { contains: term, mode: "insensitive" } },
        { legacyProjectName: { contains: term, mode: "insensitive" } },
        { notes: { contains: term, mode: "insensitive" } },
        { inventoryNumber: { contains: term, mode: "insensitive" } },
      ];

      if (isNumeric) {
        where.OR.push({
          amount: {
            gte: numVal - 0.009,
            lte: numVal + 0.009,
          },
        });
      }
    }

    if (filter.budgetConceptId) {
      where.budgetConceptId = filter.budgetConceptId;
    }

    if (filter.paymentMethod) {
      where.paymentMethod = filter.paymentMethod as any;
    }

    if (filter.dateFrom || filter.dateTo) {
      where.date = {};
      if (filter.dateFrom) where.date.gte = filter.dateFrom;
      if (filter.dateTo) where.date.lte = filter.dateTo;
    }

    const rows = await prisma.expense.findMany({
      where,
      include: expenseIncludes,
    });

    const records = rows as any[];

    records.sort((a, b) => {
      const dayA = new Date(a.date).toISOString().slice(0, 10);
      const dayB = new Date(b.date).toISOString().slice(0, 10);
      if (dayA !== dayB) return dayB.localeCompare(dayA); // desc
      const idA = a.legacyId ?? Number.MAX_SAFE_INTEGER;
      const idB = b.legacyId ?? Number.MAX_SAFE_INTEGER;
      return idA - idB;
    });

    return records.map(mapToRecord);
  }

  async findById(id: string): Promise<ExpenseRecord | null> {
    const row = await prisma.expense.findUnique({
      where: { id },
      include: expenseIncludes,
    });
    if (!row) return null;
    return mapToRecord(row);
  }

  async create(condominiumId: string, input: SaveExpenseInput): Promise<ExpenseRecord> {
    const isFixedAsset = Boolean(input.isFixedAsset);
    const providedInventory = input.inventoryNumber?.trim() || null;

    const row = await prisma.$transaction(async (tx) => {
      let inventoryNumber: string | null = null;
      if (isFixedAsset) {
        inventoryNumber = providedInventory ?? (await this.computeNextInventoryNumber(tx, condominiumId));
      }

      const created = await tx.expense.create({
        data: {
          condominiumId,
          date: input.date,
          concept: input.concept,
          amount: input.amount,
          paymentMethod: input.paymentMethod as any,
          reference: input.reference ?? null,
          notes: input.notes ?? null,
          receiptUrl: input.receiptUrl ?? null,
          projectName: input.projectName ?? null,
          budgetConceptId: input.budgetConceptId ?? null,
          isFixedAsset,
          inventoryNumber,
        },
        include: expenseIncludes,
      });

      await syncExpenseToWarehouseInTx(tx, {
        condominiumId,
        expenseId: created.id,
        isFixedAsset,
        entryDate: created.date,
      });

      return created;
    });

    return mapToRecord(row);
  }

  async update(id: string, input: SaveExpenseInput): Promise<ExpenseRecord> {
    const isFixedAsset = Boolean(input.isFixedAsset);
    const providedInventory = input.inventoryNumber?.trim() || null;

    const row = await prisma.$transaction(async (tx) => {
      const current = await tx.expense.findUnique({
        where: { id },
        select: { condominiumId: true, inventoryNumber: true },
      });

      let inventoryNumber: string | null = null;
      if (isFixedAsset) {
        inventoryNumber =
          providedInventory ??
          current?.inventoryNumber?.trim() ??
          (current ? await this.computeNextInventoryNumber(tx, current.condominiumId) : "1");
      }

      const updated = await tx.expense.update({
        where: { id },
        data: {
          date: input.date,
          concept: input.concept,
          amount: input.amount,
          paymentMethod: input.paymentMethod as any,
          reference: input.reference ?? null,
          notes: input.notes ?? null,
          receiptUrl: input.receiptUrl ?? null,
          projectName: input.projectName ?? null,
          budgetConceptId: input.budgetConceptId ?? null,
          isFixedAsset,
          inventoryNumber,
        },
        include: expenseIncludes,
      });

      await syncExpenseToWarehouseInTx(tx, {
        condominiumId: updated.condominiumId,
        expenseId: updated.id,
        isFixedAsset,
        entryDate: updated.date,
      });

      return updated;
    });

    return mapToRecord(row);
  }

  private async computeNextInventoryNumber(
    tx: Prisma.TransactionClient,
    condominiumId: string,
  ): Promise<string> {
    const rows = await tx.expense.findMany({
      where: {
        condominiumId,
        isFixedAsset: true,
        inventoryNumber: { not: null },
      },
      select: { inventoryNumber: true },
    });

    let maxNum = 0;
    for (const r of rows) {
      const val = r.inventoryNumber?.trim();
      if (val && /^\d+$/.test(val)) {
        const parsed = Number.parseInt(val, 10);
        if (parsed > maxNum) {
          maxNum = parsed;
        }
      }
    }

    return String(maxNum + 1);
  }

  async hardDelete(id: string): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const warehouseItem = await tx.warehouseItem.findUnique({
        where: { expenseId: id },
        select: {
          id: true,
          sku: true,
          _count: { select: { movements: true } },
        },
      });

      if (warehouseItem) {
        if (warehouseItem._count.movements > 0) {
          throw new Error(
            `No se puede eliminar este egreso porque el artículo ${warehouseItem.sku} tiene ${warehouseItem._count.movements} movimiento(s) registrado(s) en Almacén.`,
          );
        }
        await tx.warehouseItem.delete({ where: { id: warehouseItem.id } });
      }

      await tx.expense.delete({ where: { id } });
    });
  }
}
