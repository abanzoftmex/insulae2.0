"use server";

import { revalidatePath } from "next/cache";
import { MODULES } from "@/shared/application/auth/modules";
import {
  getUserPermissions,
  hasPermission,
  readAdminSession,
} from "@/shared/application/auth/permissions";
import {
  accessControlRepository,
  type GeneralAccessQrView,
  type RegisteredEntryConfirmation,
  type ScannedPersonSnapshot,
} from "@/modules/access-control";
import { canAccessGeneralQrAdmin } from "./guardias-access";

async function assertGuardAccess(requireCreate = false) {
  const session = await readAdminSession();
  if (!session) {
    throw new Error("Sesión no válida. Inicia sesión nuevamente.");
  }

  const permissions = await getUserPermissions();
  const canRead = hasPermission(permissions, MODULES.GUARDIAS, "canRead");
  const canCreate = hasPermission(permissions, MODULES.GUARDIAS, "canCreate");

  if (!canRead && !canCreate) {
    throw new Error("No tienes permiso para operar el módulo de Guardias.");
  }

  if (requireCreate && !canCreate) {
    throw new Error(
      "No tienes permiso para registrar entradas en el módulo de Guardias.",
    );
  }

  return session;
}

export async function verifyQrForGuardAction(rawQrToken: string): Promise<{
  ok: boolean;
  message?: string;
  person?: ScannedPersonSnapshot;
}> {
  try {
    const session = await assertGuardAccess(false);
    const person = await accessControlRepository.verifyQrTokenForGuard({
      rawQrToken,
      guardUserId: session.userId,
    });

    return {
      ok: true,
      person,
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "No fue posible validar el código QR.",
    };
  }
}

export async function registerQrEntryAction(scanSessionToken: string): Promise<{
  ok: boolean;
  message?: string;
  entry?: RegisteredEntryConfirmation;
}> {
  try {
    const session = await assertGuardAccess(true);
    const entry = await accessControlRepository.registerEntryFromVerifiedScan({
      scanSessionToken,
      guardUserId: session.userId,
      guardSessionName: session.name,
    });

    revalidatePath("/entradas-y-salidas");
    return {
      ok: true,
      entry,
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "No fue posible registrar la entrada.",
    };
  }
}

export async function regenerateGeneralAccessQrAction(): Promise<{
  ok: boolean;
  message: string;
  qr?: GeneralAccessQrView;
}> {
  try {
    const session = await readAdminSession();
    if (!session) {
      return { ok: false, message: "Sesión no válida. Inicia sesión nuevamente." };
    }

    const permissions = await getUserPermissions();
    const canManageGeneralQr = await canAccessGeneralQrAdmin(
      session.userId,
      permissions,
    );
    if (!canManageGeneralQr) {
      return {
        ok: false,
        message: "No tienes permiso para administrar o regenerar el QR general de acceso.",
      };
    }

    const qr = await accessControlRepository.getOrCreateGeneralAccessQr({
      actorUserId: session.userId,
      forceRegenerate: true,
    });

    revalidatePath("/guardias");
    revalidatePath("/pantalla-qr");
    return {
      ok: true,
      message:
        "QR general de acceso regenerado correctamente. Reemplaza el cartel físico en la entrada.",
      qr,
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "No fue posible regenerar el QR general de acceso.",
    };
  }
}
