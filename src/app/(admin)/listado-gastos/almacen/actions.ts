"use server";

import { revalidatePath } from "next/cache";
import { assertPermission, PermissionDeniedError } from "@/shared/application/auth/guards";
import { MODULES } from "@/shared/application/auth/modules";
import { readAdminSession } from "@/shared/application/auth/permissions";
import { prisma } from "@/shared/infrastructure/db/prisma";
import {
  createWarehouseMovement,
  toggleWarehouseItemFixedAsset,
  updateWarehouseItemOperationalFields,
  WarehouseError,
  type CreateWarehouseMovementInput,
  type UpdateWarehouseItemInput,
} from "@/modules/warehouse";

async function getActiveCondominiumId(): Promise<string> {
  const condo = await prisma.condominium.findFirst({
    where: { isActive: true },
    select: { id: true },
  });
  if (!condo) throw new WarehouseError("No hay condominio activo configurado.");
  return condo.id;
}

export async function updateWarehouseItemAction(
  warehouseItemId: string,
  input: UpdateWarehouseItemInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await assertPermission(MODULES.ALMACEN_MOVIMIENTOS, "canUpdate");
    const condoId = await getActiveCondominiumId();
    await updateWarehouseItemOperationalFields(warehouseItemId, input, condoId);
    revalidatePath("/listado-gastos/almacen");
    revalidatePath("/listado-gastos");
    return { ok: true };
  } catch (error) {
    if (error instanceof PermissionDeniedError || error instanceof WarehouseError) {
      return { ok: false, error: error.message };
    }
    console.error("[updateWarehouseItemAction] failed", error);
    return { ok: false, error: "No se pudo actualizar el registro de inventario." };
  }
}

export async function toggleWarehouseFixedAssetAction(
  warehouseItemId: string,
  isFixedAsset: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await assertPermission(MODULES.ALMACEN_MOVIMIENTOS, "canUpdate");
    const condoId = await getActiveCondominiumId();
    await toggleWarehouseItemFixedAsset(warehouseItemId, isFixedAsset, condoId);
    revalidatePath("/listado-gastos/almacen");
    revalidatePath("/listado-gastos");
    return { ok: true };
  } catch (error) {
    if (error instanceof PermissionDeniedError || error instanceof WarehouseError) {
      return { ok: false, error: error.message };
    }
    console.error("[toggleWarehouseFixedAssetAction] failed", error);
    return { ok: false, error: "No se pudo actualizar la clasificación de activo fijo." };
  }
}

export async function createWarehouseMovementAction(
  input: CreateWarehouseMovementInput,
): Promise<{ ok: true; folio: string } | { ok: false; error: string }> {
  try {
    await assertPermission(MODULES.ALMACEN_MOVIMIENTOS, "canCreate");
    const [condoId, session] = await Promise.all([
      getActiveCondominiumId(),
      readAdminSession(),
    ]);
    const created = await createWarehouseMovement(
      condoId,
      input,
      session?.userId ?? null,
    );
    revalidatePath("/listado-gastos/almacen");
    return { ok: true, folio: created.folio };
  } catch (error) {
    if (error instanceof PermissionDeniedError || error instanceof WarehouseError) {
      return { ok: false, error: error.message };
    }
    console.error("[createWarehouseMovementAction] failed", error);
    return { ok: false, error: "No se pudo registrar el movimiento de almacén." };
  }
}
