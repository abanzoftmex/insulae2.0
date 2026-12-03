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
} from "@/modules/access-control";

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
    const canUpdate = hasPermission(permissions, MODULES.GUARDIAS, "canUpdate");
    if (!canUpdate) {
      return {
        ok: false,
        message: "No tienes permiso para regenerar el QR general de acceso.",
      };
    }

    const qr = await accessControlRepository.getOrCreateGeneralAccessQr({
      actorUserId: session.userId,
      forceRegenerate: true,
    });

    revalidatePath("/guardias");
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
