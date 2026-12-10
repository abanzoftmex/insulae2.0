"use server";

import { revalidatePath } from "next/cache";
import { assertPermission, PermissionDeniedError } from "@/shared/application/auth/guards";
import { MODULES } from "@/shared/application/auth/modules";
import { readAdminSession } from "@/shared/application/auth/permissions";
import { prisma } from "@/shared/infrastructure/db/prisma";
import {
  CommonAreaError,
  createAdminCommonAreaRequest,
  createCommonAreaAuthRole,
  createCommonAreaUsageType,
  saveCommonAreaCatalog,
  toggleCommonAreaAuthRole,
  toggleCommonAreaCatalogActive,
  toggleCommonAreaUsageType,
  updateAdminCommonAreaRequest,
  type SaveAdminCommonAreaRequestInput,
  type SaveCommonAreaCatalogInput,
} from "@/modules/common-areas";

async function getActiveCondominiumId(): Promise<string> {
  const condo = await prisma.condominium.findFirst({
    where: { isActive: true },
    select: { id: true },
  });
  if (!condo) throw new CommonAreaError("No hay condominio activo configurado.");
  return condo.id;
}

function revalidateAll() {
  revalidatePath("/areas-comunes");
  revalidatePath("/minisitio/areas-comunes");
}

export async function saveCommonAreaCatalogAction(
  input: SaveCommonAreaCatalogInput,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  try {
    await assertPermission(MODULES.AREAS_COMUNES, input.id ? "canUpdate" : "canCreate");
    const condoId = await getActiveCondominiumId();
    const res = await saveCommonAreaCatalog(condoId, input);
    revalidateAll();
    return { ok: true, id: res.id };
  } catch (error) {
    if (error instanceof PermissionDeniedError || error instanceof CommonAreaError) {
      return { ok: false, error: error.message };
    }
    console.error("[saveCommonAreaCatalogAction] failed", error);
    return { ok: false, error: "No se pudo guardar el área común." };
  }
}

export async function toggleCommonAreaCatalogAction(
  id: string,
  isActive: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await assertPermission(MODULES.AREAS_COMUNES, "canUpdate");
    const condoId = await getActiveCondominiumId();
    await toggleCommonAreaCatalogActive(condoId, id, isActive);
    revalidateAll();
    return { ok: true };
  } catch (error) {
    if (error instanceof PermissionDeniedError || error instanceof CommonAreaError) {
      return { ok: false, error: error.message };
    }
    console.error("[toggleCommonAreaCatalogAction] failed", error);
    return { ok: false, error: "No se pudo cambiar el estado del área común." };
  }
}

export async function createCommonAreaAuthRoleAction(
  name: string,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  try {
    await assertPermission(MODULES.AREAS_COMUNES, "canCreate");
    const condoId = await getActiveCondominiumId();
    const res = await createCommonAreaAuthRole(condoId, name);
    revalidateAll();
    return { ok: true, id: res.id };
  } catch (error) {
    if (error instanceof PermissionDeniedError || error instanceof CommonAreaError) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: "No se pudo agregar el rol de autorización." };
  }
}

export async function toggleCommonAreaAuthRoleAction(
  id: string,
  isActive: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await assertPermission(MODULES.AREAS_COMUNES, "canUpdate");
    const condoId = await getActiveCondominiumId();
    await toggleCommonAreaAuthRole(condoId, id, isActive);
    revalidateAll();
    return { ok: true };
  } catch (error) {
    if (error instanceof PermissionDeniedError || error instanceof CommonAreaError) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: "No se pudo actualizar el rol de autorización." };
  }
}

export async function createCommonAreaUsageTypeAction(
  name: string,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  try {
    await assertPermission(MODULES.AREAS_COMUNES, "canCreate");
    const condoId = await getActiveCondominiumId();
    const res = await createCommonAreaUsageType(condoId, name);
    revalidateAll();
    return { ok: true, id: res.id };
  } catch (error) {
    if (error instanceof PermissionDeniedError || error instanceof CommonAreaError) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: "No se pudo agregar el tipo de uso." };
  }
}

export async function toggleCommonAreaUsageTypeAction(
  id: string,
  isActive: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await assertPermission(MODULES.AREAS_COMUNES, "canUpdate");
    const condoId = await getActiveCondominiumId();
    await toggleCommonAreaUsageType(condoId, id, isActive);
    revalidateAll();
    return { ok: true };
  } catch (error) {
    if (error instanceof PermissionDeniedError || error instanceof CommonAreaError) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: "No se pudo actualizar el tipo de uso." };
  }
}

export async function createAdminCommonAreaRequestAction(
  input: SaveAdminCommonAreaRequestInput,
): Promise<
  | { ok: true; id: string; folio: string; pendingConflictWarning: string | null }
  | { ok: false; error: string }
> {
  try {
    await assertPermission(MODULES.AREAS_COMUNES, "canCreate");
    const [condoId, session] = await Promise.all([
      getActiveCondominiumId(),
      readAdminSession(),
    ]);
    const created = await createAdminCommonAreaRequest(condoId, input, {
      userId: session?.userId ?? null,
      name: session?.name?.trim() || "Administrador",
    });
    revalidateAll();
    return { ok: true, ...created };
  } catch (error) {
    if (error instanceof PermissionDeniedError || error instanceof CommonAreaError) {
      return { ok: false, error: error.message };
    }
    console.error("[createAdminCommonAreaRequestAction] failed", error);
    return { ok: false, error: "No se pudo crear la solicitud de área común." };
  }
}

export async function updateAdminCommonAreaRequestAction(
  requestId: string,
  input: SaveAdminCommonAreaRequestInput,
): Promise<
  | { ok: true; id: string; folio: string; pendingConflictWarning: string | null }
  | { ok: false; error: string }
> {
  try {
    await assertPermission(MODULES.AREAS_COMUNES, "canUpdate");
    const [condoId, session] = await Promise.all([
      getActiveCondominiumId(),
      readAdminSession(),
    ]);
    const updated = await updateAdminCommonAreaRequest(condoId, requestId, input, {
      userId: session?.userId ?? null,
      name: session?.name?.trim() || "Administrador",
    });
    revalidateAll();
    return { ok: true, ...updated };
  } catch (error) {
    if (error instanceof PermissionDeniedError || error instanceof CommonAreaError) {
      return { ok: false, error: error.message };
    }
    console.error("[updateAdminCommonAreaRequestAction] failed", error);
    return { ok: false, error: "No se pudo actualizar la solicitud de área común." };
  }
}
