import { MODULES } from "@/shared/application/auth/modules";
import { hasPermission } from "@/shared/application/auth/permission-utils";
import type { UserAuthorizationResolution } from "@/shared/application/auth/authorization-engine";
import type { BillingOverviewSnapshot } from "../domain/billing.types";

/**
 * Durante la transición previa a marcar `usuario.facturacion.isImplemented = true`
 * en Neon, la pantalla acepta el módulo específico o `Condominio` (coherente con el Sidebar).
 */
export const BILLING_ACCESS_MODULES = [
  MODULES.ADMINISTRACION_PAGOS,
  MODULES.CONDOMINIO,
] as const;

export function canAccessBillingModule(
  authorization: UserAuthorizationResolution | null,
): boolean {
  if (!authorization || !authorization.isUserActive) return false;
  return hasPermission(authorization.effectivePermissions, BILLING_ACCESS_MODULES, "canRead");
}

/**
 * Exige autorización efectiva de actualización (`canUpdate`) sobre el módulo
 * correspondiente para editar/guardar datos fiscales.
 */
export function canEditBillingProfile(
  authorization: UserAuthorizationResolution | null,
): boolean {
  if (!authorization || !authorization.isUserActive) return false;
  return hasPermission(authorization.effectivePermissions, BILLING_ACCESS_MODULES, "canUpdate");
}

/**
 * Solo el personal interno de INSULAE (`userType === "ADMIN"` activo) puede ver
 * y modificar la sección interna «Ajustes de prueba (solo Insulae)».
 * Ningún usuario ordinario de condominio (ni siquiera el rol Master del condominio)
 * debe tener acceso a esta configuración interna.
 */
export function canManageInsulaeTrialSettings(
  authorization: UserAuthorizationResolution | null,
): boolean {
  if (!authorization || !authorization.isUserActive) return false;
  return authorization.capabilities.isAdminUser === true;
}

/**
 * Sanitiza el snapshot antes de enviarlo al cliente RSC:
 * los usuarios que no pueden administrar ajustes internos nunca reciben
 * `trialHistory`, `updatedByUserId` ni `updatedByName`.
 */
export function sanitizeBillingOverviewForViewer(
  snapshot: BillingOverviewSnapshot,
  canManageTrialSettings: boolean,
): BillingOverviewSnapshot {
  if (canManageTrialSettings) {
    return snapshot;
  }
  return {
    ...snapshot,
    trialHistory: [],
    trialConfiguration: {
      ...snapshot.trialConfiguration,
      updatedByUserId: null,
      updatedByName: null,
    },
  };
}
