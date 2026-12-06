import { prisma } from "@/shared/infrastructure/db/prisma";
import { MODULES } from "@/shared/application/auth/modules";
import { normalizeRoleLabel } from "@/shared/application/auth/condomino-access";
import {
  hasPermission,
  type UserPermissions,
} from "@/shared/application/auth/permission-utils";

/**
 * Determina si un conjunto de nombres de rol corresponde a un perfil administrativo
 * autorizado para operar herramientas de administración del QR general.
 */
export function hasAdministrativeRole(roleNames: string[]): boolean {
  return roleNames.some((name) => {
    const normalized = normalizeRoleLabel(name);
    return (
      normalized === "master" ||
      normalized.includes("admin") ||
      normalized.includes("supervis") ||
      normalized.includes("geren") ||
      normalized.includes("direc")
    );
  });
}

/**
 * Determina si el usuario autenticado puede acceder a las herramientas administrativas
 * del QR general (visualización administrativa, descarga de cartel PNG, pantalla para
 * tablet y regeneración).
 *
 * Regla estricta (lista blanca):
 * 1. Debe contar con `canUpdate` en el módulo `Guardias`.
 * 2. Debe ser administrador (`userType === "ADMIN"`, contar con un rol administrativo
 *    explícito como Master/Administrador, o tener acceso al módulo administrativo `Roles`).
 *
 * Cualquier cuenta de Guardia / Seguridad / Vigilancia (aunque tenga `canUpdate` activo
 * en `Guardias`) queda restringida exclusivamente al escáner de QR personales.
 */
export async function canAccessGeneralQrAdmin(
  userId: string,
  permissions: UserPermissions,
): Promise<boolean> {
  if (!hasPermission(permissions, MODULES.GUARDIAS, "canUpdate")) {
    return false;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      isActive: true,
      userType: true,
      userRoles: {
        where: { role: { isActive: true, legacyIdGral: 0 } },
        select: { role: { select: { name: true } } },
      },
    },
  });

  if (!user || !user.isActive) return false;
  if (user.userType === "ADMIN") return true;

  const activeAdminRoleNames = user.userRoles.map((ur) => ur.role.name);
  if (hasAdministrativeRole(activeAdminRoleNames)) {
    return true;
  }

  if (hasPermission(permissions, MODULES.ROLES, "canRead")) {
    return true;
  }

  return false;
}
