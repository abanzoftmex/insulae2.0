/**
 * Motor centralizado y determinista de autorización de 3 capas (Fase 2A).
 *
 * Capas evaluadas de forma explícita y separada:
 * 1. Capa comercial: paquete acumulativo del condominio (BASIC=1, PRO=2, PREMIUM=3),
 *    módulos globales (`isGlobal=true`) e implementación (`isImplemented=true`).
 * 2. Capa operativa: permisos CRUD de `RolePermission` (`isActive=true`) sobre roles
 *    administrativos activos del MISMO condominio (`legacyIdGral === 0`).
 * 3. Excepciones autorizadas: ADMIN, Guardias (acceso administrativo al QR general)
 *    y ENTRADA QR (independiente de Guardias). Master conserva permisos CRUD completos
 *    según su configuración en `RolePermission`, sin excepciones negativas especiales.
 *
 * Mientras `packageEnforcementEnabled === false`, la capa comercial se calcula y expone
 * para diagnóstico sin bloquear el comportamiento operativo actual.
 */
import { MODULES } from "./modules";
import {
  resolveModulePackageTier,
  type IndependentPackageCode,
} from "./module-catalog-presentation";
import {
  hasEntradaQrPermission,
  hasPermission,
  type ModulePermissions,
  type UserPermissions,
} from "./permission-utils";

const RESERVED_NON_ADMIN_ROLE_NAMES = new Set([
  "solo minisitio",
  "condomino",
]);

export type PackageContext = {
  packageCode: string | null;
  packageName: string | null;
  packageRank: number | null;
  packageEnforcementEnabled: boolean;
  /** Paquetes independientes contratados (p. ej. CONTROL_ACCESOS, FORUM). No se heredan desde BASIC/PRO/PREMIUM. */
  independentPackageCodes?: readonly IndependentPackageCode[];
};

export type CatalogModuleInput = {
  id: string;
  code: string | null;
  name: string;
  minPackageRank: number | null;
  isGlobal: boolean;
  isImplemented: boolean;
  isDeprecated: boolean;
  isActive: boolean;
};

export type RolePermissionInput = {
  moduleId: string;
  canRead: boolean;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  isActive: boolean;
};

export type RoleInput = {
  id: string;
  name: string;
  condominiumId: string;
  isActive: boolean;
  legacyIdGral: number;
  permissions: RolePermissionInput[];
};

export type AuthorizationEngineInput = {
  userId: string;
  condominiumId: string;
  isUserActive: boolean;
  userType: string;
  packageContext: PackageContext;
  roles: RoleInput[];
  catalogModules: CatalogModuleInput[];
};

export type CommercialAvailabilityReason =
  | "INACTIVE_MODULE"
  | "NOT_IMPLEMENTED"
  | "GLOBAL"
  | "IN_PACKAGE"
  | "OUT_OF_PACKAGE"
  | "NO_PACKAGE";

export type CommercialModuleAvailability = {
  moduleId: string;
  code: string | null;
  name: string;
  isActive: boolean;
  isImplemented: boolean;
  isGlobal: boolean;
  minPackageRank: number | null;
  isCommerciallyAvailable: boolean;
  reason: CommercialAvailabilityReason;
};

export type AppliedAuthorizationException = {
  code:
    | "ADMIN_FULL_ACCESS"
    | "GUARDIAS_GENERAL_QR_ADMIN"
    | "ENTRADA_QR_ACCESS";
  description: string;
  affectedModules?: string[];
};

export type UserAuthorizationResolution = {
  userId: string;
  condominiumId: string;
  isUserActive: boolean;
  packageContext: PackageContext;
  operationalPermissions: UserPermissions;
  commercialAvailability: Record<string, CommercialModuleAvailability>;
  effectivePermissions: UserPermissions;
  effectivePermissionsByCode: Record<string, ModulePermissions>;
  exceptionsApplied: AppliedAuthorizationException[];
  capabilities: {
    isAdminUser: boolean;
    isMasterUser: boolean;
    canAccessGeneralQrAdmin: boolean;
    hasEntradaQr: boolean;
  };
};

const PHASE1A_COMMERCIAL_SCHEMA_TOKENS = [
  "package",
  "packageid",
  "packageenforcementenabled",
  "minpackagerank",
  "isglobal",
  "isimplemented",
  "isdeprecated",
  "modulecatalog.code",
  "\"code\"",
  "`code`",
];

/**
 * Detecta exclusivamente errores Prisma P2021/P2022 causados por ausencia de tablas o columnas
 * comerciales introducidas en Fase 1A (`Package`, `Condominium.package*`, `ModuleCatalog.*`).
 * Nunca captura errores de conexión, timeouts, consultas inválidas ni columnas ajenas.
 */
export function isMissingPhase1ACommercialSchemaError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as {
    code?: unknown;
    message?: unknown;
    meta?: { table?: unknown; column?: unknown; modelName?: unknown };
  };
  if (err.code !== "P2021" && err.code !== "P2022") return false;

  const haystack = [
    typeof err.meta?.table === "string" ? err.meta.table : "",
    typeof err.meta?.column === "string" ? err.meta.column : "",
    typeof err.meta?.modelName === "string" ? err.meta.modelName : "",
    typeof err.message === "string" ? err.message : "",
  ]
    .join(" ")
    .toLowerCase();

  if (!haystack.trim()) return false;
  return PHASE1A_COMMERCIAL_SCHEMA_TOKENS.some((token) => haystack.includes(token));
}

export function normalizeAuthRoleName(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

/**
 * Determina si un conjunto de nombres de rol corresponde a un perfil administrativo
 * autorizado para operar herramientas administrativas del QR general.
 */
export function hasAdministrativeRole(roleNames: string[]): boolean {
  return roleNames.some((name) => {
    const normalized = normalizeAuthRoleName(name);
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
 * Regla centralizada de acceso administrativo a /guardias (QR general).
 * Exige `GUARDIAS:canUpdate` Y (ADMIN | rol administrativo válido | `ROLES:canRead`).
 */
export function evaluateGeneralQrAdminAccess(params: {
  isUserActive: boolean;
  userType: string;
  adminRoleNames: string[];
  effectivePermissions: UserPermissions;
}): boolean {
  if (!params.isUserActive) return false;
  if (!hasPermission(params.effectivePermissions, MODULES.GUARDIAS, "canUpdate")) {
    return false;
  }
  if (params.userType === "ADMIN") return true;
  if (hasAdministrativeRole(params.adminRoleNames)) return true;
  if (hasPermission(params.effectivePermissions, MODULES.ROLES, "canRead")) return true;
  return false;
}

export function evaluateCommercialModule(
  mod: CatalogModuleInput,
  packageRank: number | null,
  independentPackageCodes: readonly IndependentPackageCode[] = [],
): CommercialModuleAvailability {
  if (!mod.isActive) {
    return {
      moduleId: mod.id,
      code: mod.code,
      name: mod.name,
      isActive: mod.isActive,
      isImplemented: mod.isImplemented,
      isGlobal: mod.isGlobal,
      minPackageRank: mod.minPackageRank,
      isCommerciallyAvailable: false,
      reason: "INACTIVE_MODULE",
    };
  }
  if (!mod.isImplemented) {
    return {
      moduleId: mod.id,
      code: mod.code,
      name: mod.name,
      isActive: mod.isActive,
      isImplemented: mod.isImplemented,
      isGlobal: mod.isGlobal,
      minPackageRank: mod.minPackageRank,
      isCommerciallyAvailable: false,
      reason: "NOT_IMPLEMENTED",
    };
  }

  const resolvedTier = resolveModulePackageTier(mod);

  // Paquetes independientes (Control de accesos, Forum): nunca se heredan por Básico/Pro/Premium.
  if (resolvedTier.kind === "INDEPENDENT") {
    const hasIndependent = independentPackageCodes.includes(
      resolvedTier.tierCode as IndependentPackageCode,
    );
    const hasAnyCommercialPlan =
      packageRank !== null || independentPackageCodes.length > 0;
    return {
      moduleId: mod.id,
      code: mod.code,
      name: mod.name,
      isActive: mod.isActive,
      isImplemented: mod.isImplemented,
      isGlobal: mod.isGlobal,
      minPackageRank: mod.minPackageRank,
      isCommerciallyAvailable: hasIndependent,
      reason: hasIndependent
        ? "IN_PACKAGE"
        : hasAnyCommercialPlan
          ? "OUT_OF_PACKAGE"
          : "NO_PACKAGE",
    };
  }

  // Módulos legacy globales sin asignación a Pro/Premium/independientes siguen siendo globalmente disponibles.
  if (mod.isGlobal && resolvedTier.tierCode === "BASIC") {
    return {
      moduleId: mod.id,
      code: mod.code,
      name: mod.name,
      isActive: mod.isActive,
      isImplemented: mod.isImplemented,
      isGlobal: mod.isGlobal,
      minPackageRank: mod.minPackageRank,
      isCommerciallyAvailable: true,
      reason: "GLOBAL",
    };
  }

  if (packageRank === null) {
    return {
      moduleId: mod.id,
      code: mod.code,
      name: mod.name,
      isActive: mod.isActive,
      isImplemented: mod.isImplemented,
      isGlobal: mod.isGlobal,
      minPackageRank: mod.minPackageRank,
      isCommerciallyAvailable: false,
      reason: "NO_PACKAGE",
    };
  }

  const requiredRank = resolvedTier.cumulativeRank ?? mod.minPackageRank ?? 1;
  const inPackage = requiredRank <= packageRank;
  return {
    moduleId: mod.id,
    code: mod.code,
    name: mod.name,
    isActive: mod.isActive,
    isImplemented: mod.isImplemented,
    isGlobal: mod.isGlobal,
    minPackageRank: mod.minPackageRank,
    isCommerciallyAvailable: inPackage,
    reason: inPackage ? "IN_PACKAGE" : "OUT_OF_PACKAGE",
  };
}

function cloneModulePermissions(p: ModulePermissions): ModulePermissions {
  return {
    canRead: p.canRead,
    canCreate: p.canCreate,
    canUpdate: p.canUpdate,
    canDelete: p.canDelete,
  };
}

/**
 * Función pura que resuelve la autorización completa de un usuario combinando
 * Capa Comercial, Capa Operativa y Excepciones autorizadas.
 */
export function evaluateUserAuthorization(
  input: AuthorizationEngineInput,
): UserAuthorizationResolution {
  const commercialAvailability: Record<string, CommercialModuleAvailability> = {};
  const moduleById = new Map<string, CatalogModuleInput>();
  const moduleByName = new Map<string, CatalogModuleInput>();

  for (const mod of input.catalogModules) {
    moduleById.set(mod.id, mod);
    moduleByName.set(mod.name, mod);
    commercialAvailability[mod.name] = evaluateCommercialModule(
      mod,
      input.packageContext.packageRank,
      input.packageContext.independentPackageCodes ?? [],
    );
  }

  if (!input.isUserActive) {
    return {
      userId: input.userId,
      condominiumId: input.condominiumId,
      isUserActive: false,
      packageContext: input.packageContext,
      operationalPermissions: {},
      commercialAvailability,
      effectivePermissions: {},
      effectivePermissionsByCode: {},
      exceptionsApplied: [],
      capabilities: {
        isAdminUser: false,
        isMasterUser: false,
        canAccessGeneralQrAdmin: false,
        hasEntradaQr: false,
      },
    };
  }

  // Aislamiento estricto por condominio + roles administrativos activos reales (legacyIdGral === 0)
  const eligibleRoles = input.roles.filter((role) => {
    if (!role.isActive) return false;
    if (role.legacyIdGral !== 0) return false;
    if (role.condominiumId !== input.condominiumId) return false;
    if (RESERVED_NON_ADMIN_ROLE_NAMES.has(normalizeAuthRoleName(role.name))) return false;
    return true;
  });

  const isAdminUser = input.userType === "ADMIN";
  const isMasterUser =
    !isAdminUser &&
    eligibleRoles.some((role) => normalizeAuthRoleName(role.name) === "master");

  const exceptionsApplied: AppliedAuthorizationException[] = [];

  // Capa 2: Permisos operativos (solo módulos activos e implementados)
  const operationalPermissions: UserPermissions = {};
  if (isAdminUser) {
    for (const mod of input.catalogModules) {
      if (!mod.isActive || !mod.isImplemented) continue;
      operationalPermissions[mod.name] = {
        canRead: true,
        canCreate: true,
        canUpdate: true,
        canDelete: true,
      };
    }
    exceptionsApplied.push({
      code: "ADMIN_FULL_ACCESS",
      description:
        "Cuenta ADMIN recibe CRUD completo en módulos activos e implementados (acotado por paquete cuando packageEnforcementEnabled=true).",
    });
  } else {
    for (const role of eligibleRoles) {
      for (const perm of role.permissions) {
        if (!perm.isActive) continue;
        const mod = moduleById.get(perm.moduleId);
        if (!mod || !mod.isActive || !mod.isImplemented) continue;
        const current = (operationalPermissions[mod.name] ??= {
          canRead: false,
          canCreate: false,
          canUpdate: false,
          canDelete: false,
        });
        if (perm.canRead) current.canRead = true;
        if (perm.canCreate) current.canCreate = true;
        if (perm.canUpdate) current.canUpdate = true;
        if (perm.canDelete) current.canDelete = true;
      }
    }
  }

  // Intersección Capa 1 (Comercial) ∩ Capa 2 (Operativa) según packageEnforcementEnabled
  const effectivePermissions: UserPermissions = {};
  for (const [modName, opPerms] of Object.entries(operationalPermissions)) {
    const comm = commercialAvailability[modName];
    if (!comm || !comm.isActive || !comm.isImplemented) continue;
    if (input.packageContext.packageEnforcementEnabled && !comm.isCommerciallyAvailable) {
      continue;
    }
    effectivePermissions[modName] = cloneModulePermissions(opPerms);
  }

  const effectivePermissionsByCode: Record<string, ModulePermissions> = {};
  for (const [modName, perms] of Object.entries(effectivePermissions)) {
    const mod = moduleByName.get(modName);
    if (mod?.code) {
      effectivePermissionsByCode[mod.code] = cloneModulePermissions(perms);
    }
  }

  const adminRoleNames = eligibleRoles.map((r) => r.name);
  const canAccessGeneralQrAdmin = evaluateGeneralQrAdminAccess({
    isUserActive: input.isUserActive,
    userType: input.userType,
    adminRoleNames,
    effectivePermissions,
  });

  if (canAccessGeneralQrAdmin) {
    exceptionsApplied.push({
      code: "GUARDIAS_GENERAL_QR_ADMIN",
      description:
        "Usuario autorizado para herramientas administrativas de QR general en /guardias.",
    });
  }

  const hasEntradaQr = hasEntradaQrPermission(effectivePermissions);
  if (hasEntradaQr) {
    exceptionsApplied.push({
      code: "ENTRADA_QR_ACCESS",
      description:
        "Permiso ENTRADA QR activo (independiente de Guardias; habilita acceso al panel y autorregistro QR).",
    });
  }

  return {
    userId: input.userId,
    condominiumId: input.condominiumId,
    isUserActive: true,
    packageContext: input.packageContext,
    operationalPermissions,
    commercialAvailability,
    effectivePermissions,
    effectivePermissionsByCode,
    exceptionsApplied,
    capabilities: {
      isAdminUser,
      isMasterUser,
      canAccessGeneralQrAdmin,
      hasEntradaQr,
    },
  };
}
