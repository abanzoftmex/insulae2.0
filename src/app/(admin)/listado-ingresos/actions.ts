"use server";
import { assertPermission } from "@/shared/application/auth/guards";
import { MODULES } from "@/shared/application/auth/modules";

import { revalidatePath } from "next/cache";
import {
  createIncomeUseCase,
  updateIncomeUseCase,
  deleteIncomeUseCase,
  type SaveIncomeInput,
} from "@/modules/income";
import { prisma } from "@/shared/infrastructure/db/prisma";

async function getCondominiumId(): Promise<string> {
  const condo = await prisma.condominium.findFirst({
    where: { isActive: true },
    select: { id: true },
  });
  if (!condo) throw new Error("No hay condominio activo configurado");
  return condo.id;
}

export async function createIncomeAction(input: {
  date: string;
  concept: string;
  amount: number;
  paymentMethod: string;
  reference?: string;
  notes?: string;
  receiptUrl?: string;
  miscCatalogId?: string;
  chargeGroupId?: string;
  privateAreaId?: string;
}) {
  try {
    await assertPermission(MODULES.INGRESOS_LISTADO, "canCreate");
    const condoId = await getCondominiumId();
    const saveInput: SaveIncomeInput = {
      date: new Date(input.date),
      concept: input.concept,
      amount: input.amount,
      paymentMethod: input.paymentMethod,
      reference: input.reference?.trim() || null,
      notes: input.notes,
      receiptUrl: input.receiptUrl || null,
      miscCatalogId: input.miscCatalogId || null,
      chargeGroupId: input.chargeGroupId || null,
      privateAreaId: input.privateAreaId || null,
    };
    const result = await createIncomeUseCase.execute(condoId, saveInput);
    revalidateIncomePaths();
    return { success: true, data: result };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

function revalidateIncomePaths() {
  revalidatePath("/listado-ingresos");
  revalidatePath("/areas-privativas");
  revalidatePath("/areas-privativas/listado-pagos");
  revalidatePath("/resumen-financiero");
}

export async function updateIncomeAction(
  id: string,
  input: {
    date: string;
    concept: string;
    amount: number;
    paymentMethod: string;
    reference?: string;
    notes?: string;
    receiptUrl?: string;
    miscCatalogId?: string;
    chargeGroupId?: string;
    privateAreaId?: string;
  },
) {
  try {
    await assertPermission(MODULES.INGRESOS_LISTADO, "canUpdate");
    const current = await prisma.income.findUnique({
      where: { id },
      select: { externalSource: true, amount: true, date: true },
    });

    if (current?.externalSource === "LUCA") {
      const sameAmount = Math.abs(Number(current.amount) - input.amount) < 0.005;
      const sameDate = current.date.toISOString().slice(0, 10) === input.date.slice(0, 10);
      if (!sameAmount || !sameDate) {
        return {
          success: false,
          error:
            "Este ingreso viene de Luca: el monto y la fecha no se pueden modificar aquí. Cualquier corrección debe hacerse en Luca.",
        };
      }
    }

    const saveInput: SaveIncomeInput = {
      date: new Date(input.date),
      concept: input.concept,
      amount: input.amount,
      paymentMethod: input.paymentMethod,
      reference: input.reference?.trim() || null,
      notes: input.notes,
      receiptUrl: input.receiptUrl || null,
      miscCatalogId: input.miscCatalogId || null,
      chargeGroupId: input.chargeGroupId || null,
      privateAreaId: input.privateAreaId || null,
    };
    const result = await updateIncomeUseCase.execute(id, saveInput);
    revalidateIncomePaths();
    return { success: true, data: result };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function deleteIncomeAction(id: string) {
  try {
    await assertPermission(MODULES.INGRESOS_LISTADO, "canDelete");
    await deleteIncomeUseCase.execute(id);
    revalidateIncomePaths();
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function searchPrivateAreasAction(query?: string) {
  try {
    const condoId = await getCondominiumId();
    const q = query?.trim();

    const where: any = {
      condominiumId: condoId,
      isActive: true,
    };

    if (q) {
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { code: { contains: q, mode: "insensitive" } },
        { zone: { contains: q, mode: "insensitive" } },
        { street: { contains: q, mode: "insensitive" } },
      ];
    }

    const areas = await prisma.privateArea.findMany({
      where,
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true, zone: true },
    });

    areas.sort((a, b) => {
      const keyA = a.code || a.name;
      const keyB = b.code || b.name;
      return keyA.localeCompare(keyB, "es-MX", { numeric: true, sensitivity: "base" });
    });

    return { success: true, data: areas };
  } catch (err: any) {
    return { success: false, error: err.message, data: [] };
  }
}
