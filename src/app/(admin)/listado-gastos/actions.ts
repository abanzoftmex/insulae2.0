"use server";
import { assertPermission } from "@/shared/application/auth/guards";
import { MODULES } from "@/shared/application/auth/modules";

import { revalidatePath } from "next/cache";
import {
  createExpenseUseCase,
  updateExpenseUseCase,
  deleteExpenseUseCase,
  type SaveExpenseInput,
} from "@/modules/expense";
import { prisma } from "@/shared/infrastructure/db/prisma";

async function getCondominiumId(): Promise<string> {
  const condo = await prisma.condominium.findFirst({
    where: { isActive: true },
    select: { id: true },
  });
  if (!condo) throw new Error("No hay condominio activo configurado");
  return condo.id;
}

export async function createExpenseAction(input: {
  date: string;
  concept: string;
  amount: number;
  paymentMethod: string;
  reference?: string;
  notes?: string;
  receiptUrl?: string;
  projectName?: string;
  budgetConceptId?: string;
  isFixedAsset?: boolean;
  inventoryNumber?: string | null;
}) {
  try {
    await assertPermission(MODULES.GASTOS, "canCreate");
    const condoId = await getCondominiumId();
    const isFixedAsset = Boolean(input.isFixedAsset);
    const saveInput: SaveExpenseInput = {
      date: new Date(input.date),
      concept: input.concept,
      amount: input.amount,
      paymentMethod: input.paymentMethod,
      reference: input.reference?.trim() || null,
      notes: input.notes,
      receiptUrl: input.receiptUrl || null,
      projectName: input.projectName || null,
      budgetConceptId: input.budgetConceptId || null,
      isFixedAsset,
      inventoryNumber: isFixedAsset ? (input.inventoryNumber?.trim() || null) : null,
    };
    const result = await createExpenseUseCase.execute(condoId, saveInput);
    revalidatePath("/listado-gastos");
    revalidatePath("/listado-gastos/almacen");
    revalidatePath("/resumen-financiero");
    return { success: true, data: result };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function updateExpenseAction(
  id: string,
  input: {
    date: string;
    concept: string;
    amount: number;
    paymentMethod: string;
    reference?: string;
    notes?: string;
    receiptUrl?: string;
    projectName?: string;
    budgetConceptId?: string;
    isFixedAsset?: boolean;
    inventoryNumber?: string | null;
  },
) {
  try {
    await assertPermission(MODULES.GASTOS, "canUpdate");
    const current = await prisma.expense.findUnique({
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
            "Este gasto viene de Luca: el monto y la fecha no se pueden modificar aquí. Cualquier corrección debe hacerse en Luca.",
        };
      }
    }

    const isFixedAsset = Boolean(input.isFixedAsset);
    const saveInput: SaveExpenseInput = {
      date: new Date(input.date),
      concept: input.concept,
      amount: input.amount,
      paymentMethod: input.paymentMethod,
      reference: input.reference?.trim() || null,
      notes: input.notes,
      receiptUrl: input.receiptUrl || null,
      projectName: input.projectName || null,
      budgetConceptId: input.budgetConceptId || null,
      isFixedAsset,
      inventoryNumber: isFixedAsset ? (input.inventoryNumber?.trim() || null) : null,
    };
    const result = await updateExpenseUseCase.execute(id, saveInput);
    revalidatePath("/listado-gastos");
    revalidatePath("/listado-gastos/almacen");
    revalidatePath("/resumen-financiero");
    return { success: true, data: result };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

export async function deleteExpenseAction(id: string) {
  try {
    await assertPermission(MODULES.GASTOS, "canDelete");
    await deleteExpenseUseCase.execute(id);
    revalidatePath("/listado-gastos");
    revalidatePath("/listado-gastos/almacen");
    revalidatePath("/resumen-financiero");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}
