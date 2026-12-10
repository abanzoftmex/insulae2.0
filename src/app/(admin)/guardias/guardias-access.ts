import { prisma } from "@/shared/infrastructure/db/prisma";
import {
  evaluateGeneralQrAdminAccess,
  hasAdministrativeRole,
} from "@/shared/application/auth/authorization-engine";
import { type UserPermissions } from "@/shared/application/auth/permission-utils";

export { hasAdministrativeRole };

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
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      isActive: true,
      userType: true,
      condominiumId: true,
      userRoles: {
        where: { role: { isActive: true, legacyIdGral: 0 } },
        select: { role: { select: { name: true, condominiumId: true } } },
      },
    },
  });

  if (!user || !user.isActive) return false;

  const activeAdminRoleNames = user.userRoles
    .filter((ur) => ur.role.condominiumId === user.condominiumId)
    .map((ur) => ur.role.name);

  return evaluateGeneralQrAdminAccess({
    isUserActive: user.isActive,
    userType: user.userType,
    adminRoleNames: activeAdminRoleNames,
    effectivePermissions: permissions,
  });
}
