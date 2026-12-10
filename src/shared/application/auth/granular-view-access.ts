/**
 * Resolución determinista de permisos granulares por vista (Fase 4).
 *
 * Consume exclusivamente `UserAuthorizationResolution` del motor centralizado (Fase 2A/2B).
 * Nunca sustituye automáticamente un permiso granular con el permiso de un módulo padre.
 */
import { GRANULAR_MODULE_CODES, MODULES, type ModuleName } from "./modules";
import type { UserAuthorizationResolution } from "./authorization-engine";
import type { PermissionAction } from "./permission-utils";

export type WarehouseSubTab = "inventario" | "movimientos" | "vale";

export function hasGranularPermission(
  resolution: UserAuthorizationResolution | null | undefined,
  code: string,
  moduleName: ModuleName,
  action: PermissionAction = "canRead",
): boolean {
  if (!resolution || !resolution.isUserActive) return false;
  if (resolution.effectivePermissionsByCode[code]?.[action] === true) return true;
  if (resolution.effectivePermissions[moduleName]?.[action] === true) return true;
  return false;
}

export type WarehouseViewAccess = {
  allowed: boolean;
  initialTab: WarehouseSubTab;
  allowedTabs: WarehouseSubTab[];
  canReadMovements: boolean;
  canCreateMovements: boolean;
  canUpdateMovements: boolean;
  canReadVales: boolean;
  deniedModuleLabel?: string;
};

export function resolveWarehouseViewAccess(
  resolution: UserAuthorizationResolution | null | undefined,
  rawTab?: string | string[],
): WarehouseViewAccess {
  const canReadMovements = hasGranularPermission(
    resolution,
    GRANULAR_MODULE_CODES.ALMACEN_MOVIMIENTOS,
    MODULES.ALMACEN_MOVIMIENTOS,
    "canRead",
  );
  const canCreateMovements = hasGranularPermission(
    resolution,
    GRANULAR_MODULE_CODES.ALMACEN_MOVIMIENTOS,
    MODULES.ALMACEN_MOVIMIENTOS,
    "canCreate",
  );
  const canUpdateMovements = hasGranularPermission(
    resolution,
    GRANULAR_MODULE_CODES.ALMACEN_MOVIMIENTOS,
    MODULES.ALMACEN_MOVIMIENTOS,
    "canUpdate",
  );
  const canReadVales = hasGranularPermission(
    resolution,
    GRANULAR_MODULE_CODES.ALMACEN_VALES,
    MODULES.ALMACEN_VALES,
    "canRead",
  );

  const allowedTabs: WarehouseSubTab[] = [];
  if (canReadMovements) {
    allowedTabs.push("inventario", "movimientos");
  }
  if (canReadVales) {
    allowedTabs.push("vale");
  }

  if (allowedTabs.length === 0) {
    return {
      allowed: false,
      initialTab: "inventario",
      allowedTabs: [],
      canReadMovements,
      canCreateMovements,
      canUpdateMovements,
      canReadVales,
      deniedModuleLabel: MODULES.ALMACEN_MOVIMIENTOS,
    };
  }

  const normalized = (Array.isArray(rawTab) ? rawTab[0] : rawTab)?.trim().toLowerCase() ?? "";

  if (normalized === "movimientos") {
    if (!canReadMovements) {
      return {
        allowed: false,
        initialTab: allowedTabs[0],
        allowedTabs,
        canReadMovements,
        canCreateMovements,
        canUpdateMovements,
        canReadVales,
        deniedModuleLabel: MODULES.ALMACEN_MOVIMIENTOS,
      };
    }
    return {
      allowed: true,
      initialTab: "movimientos",
      allowedTabs,
      canReadMovements,
      canCreateMovements,
      canUpdateMovements,
      canReadVales,
    };
  }

  if (normalized === "vale" || normalized === "vales") {
    if (!canReadVales) {
      return {
        allowed: false,
        initialTab: allowedTabs[0],
        allowedTabs,
        canReadMovements,
        canCreateMovements,
        canUpdateMovements,
        canReadVales,
        deniedModuleLabel: MODULES.ALMACEN_VALES,
      };
    }
    return {
      allowed: true,
      initialTab: "vale",
      allowedTabs,
      canReadMovements,
      canCreateMovements,
      canUpdateMovements,
      canReadVales,
    };
  }

  if (normalized === "inventario") {
    if (!canReadMovements) {
      return {
        allowed: false,
        initialTab: allowedTabs[0],
        allowedTabs,
        canReadMovements,
        canCreateMovements,
        canUpdateMovements,
        canReadVales,
        deniedModuleLabel: MODULES.ALMACEN_MOVIMIENTOS,
      };
    }
    return {
      allowed: true,
      initialTab: "inventario",
      allowedTabs,
      canReadMovements,
      canCreateMovements,
      canUpdateMovements,
      canReadVales,
    };
  }

  // Parámetro ausente o inválido: cae de forma segura únicamente a la primera vista autorizada
  return {
    allowed: true,
    initialTab: allowedTabs[0],
    allowedTabs,
    canReadMovements,
    canCreateMovements,
    canUpdateMovements,
    canReadVales,
  };
}

export type ConvocatoriasViewAccess = {
  allowed: boolean;
  initialTypeTab: string;
  canReadGeneral: boolean;
  canReadAsambleas: boolean;
  canReadReuniones: boolean;
  canCreateAny: boolean;
  canUpdateAny: boolean;
  deniedModuleLabel?: string;
};

export function resolveConvocatoriasViewAccess(
  resolution: UserAuthorizationResolution | null | undefined,
  rawTipo?: string | string[],
): ConvocatoriasViewAccess {
  const canReadGeneral = hasGranularPermission(
    resolution,
    GRANULAR_MODULE_CODES.CONVOCATORIAS,
    MODULES.CONVOCATORIAS,
    "canRead",
  );
  const canReadAsambleas = hasGranularPermission(
    resolution,
    GRANULAR_MODULE_CODES.ASAMBLEAS,
    MODULES.ASAMBLEAS,
    "canRead",
  );
  const canReadReuniones = hasGranularPermission(
    resolution,
    GRANULAR_MODULE_CODES.REUNIONES_TRABAJO,
    MODULES.REUNIONES_TRABAJO,
    "canRead",
  );

  const canCreateAny =
    hasGranularPermission(resolution, GRANULAR_MODULE_CODES.CONVOCATORIAS, MODULES.CONVOCATORIAS, "canCreate") ||
    hasGranularPermission(resolution, GRANULAR_MODULE_CODES.ASAMBLEAS, MODULES.ASAMBLEAS, "canCreate") ||
    hasGranularPermission(resolution, GRANULAR_MODULE_CODES.REUNIONES_TRABAJO, MODULES.REUNIONES_TRABAJO, "canCreate");

  const canUpdateAny =
    hasGranularPermission(resolution, GRANULAR_MODULE_CODES.CONVOCATORIAS, MODULES.CONVOCATORIAS, "canUpdate") ||
    hasGranularPermission(resolution, GRANULAR_MODULE_CODES.ASAMBLEAS, MODULES.ASAMBLEAS, "canUpdate") ||
    hasGranularPermission(resolution, GRANULAR_MODULE_CODES.REUNIONES_TRABAJO, MODULES.REUNIONES_TRABAJO, "canUpdate");

  const normalized = (Array.isArray(rawTipo) ? rawTipo[0] : rawTipo)?.trim().toLowerCase() ?? "";

  if (normalized === "asamblea" || normalized === "asambleas") {
    if (!canReadAsambleas) {
      return {
        allowed: false,
        initialTypeTab: "Asambleas",
        canReadGeneral,
        canReadAsambleas,
        canReadReuniones,
        canCreateAny,
        canUpdateAny,
        deniedModuleLabel: MODULES.ASAMBLEAS,
      };
    }
    return {
      allowed: true,
      initialTypeTab: "Asambleas",
      canReadGeneral,
      canReadAsambleas,
      canReadReuniones,
      canCreateAny,
      canUpdateAny,
    };
  }

  if (
    normalized === "reunion-trabajo" ||
    normalized === "reuniones-trabajo" ||
    normalized === "reuniones-de-trabajo" ||
    normalized === "reuniones de trabajo"
  ) {
    if (!canReadReuniones) {
      return {
        allowed: false,
        initialTypeTab: "Reuniones de trabajo",
        canReadGeneral,
        canReadAsambleas,
        canReadReuniones,
        canCreateAny,
        canUpdateAny,
        deniedModuleLabel: MODULES.REUNIONES_TRABAJO,
      };
    }
    return {
      allowed: true,
      initialTypeTab: "Reuniones de trabajo",
      canReadGeneral,
      canReadAsambleas,
      canReadReuniones,
      canCreateAny,
      canUpdateAny,
    };
  }

  // Parámetro ausente, "consejo", "comisiones" o inválido
  if (!canReadGeneral && !canReadAsambleas && !canReadReuniones) {
    return {
      allowed: false,
      initialTypeTab: "Todas",
      canReadGeneral,
      canReadAsambleas,
      canReadReuniones,
      canCreateAny,
      canUpdateAny,
      deniedModuleLabel: MODULES.CONVOCATORIAS,
    };
  }

  if (canReadGeneral) {
    const requestedTab =
      normalized === "consejo" || normalized === "reuniones-de-consejo"
        ? "Reuniones de consejo"
        : normalized === "comisiones" || normalized === "sesiones-de-comisiones"
          ? "Sesiones de comisiones"
          : "Todas";
    return {
      allowed: true,
      initialTypeTab: requestedTab,
      canReadGeneral,
      canReadAsambleas,
      canReadReuniones,
      canCreateAny,
      canUpdateAny,
    };
  }

  if (canReadAsambleas && canReadReuniones) {
    return {
      allowed: true,
      initialTypeTab: "Todas",
      canReadGeneral,
      canReadAsambleas,
      canReadReuniones,
      canCreateAny,
      canUpdateAny,
    };
  }

  return {
    allowed: true,
    initialTypeTab: canReadAsambleas ? "Asambleas" : "Reuniones de trabajo",
    canReadGeneral,
    canReadAsambleas,
    canReadReuniones,
    canCreateAny,
    canUpdateAny,
  };
}

export type AnnouncementRecordKind = "asamblea" | "reunion_trabajo" | "convocatoria" | "unknown";

export type AnnouncementTargetModule = {
  kind: AnnouncementRecordKind;
  code: string | null;
  moduleName: ModuleName | null;
};

export type AnnouncementTypeDescriptor = {
  typeName?: string | null;
  subtypeName?: string | null;
};

const VALID_GENERAL_REUNION_SUBTYPES = new Set([
  "reunion de comision",
  "reunion de comites",
  "reunion de comercios",
  "reunion de consejo",
  "porcentajes",
]);

function normalizeGovernanceLabel(raw?: string | null): string {
  if (!raw) return "";
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Clasifica de forma estricta (fail-closed) un registro de convocatoria a partir de su
 * tipo y subtipo persistidos en base de datos:
 * - `Asamblea` (y subtipos válidos de Asamblea) -> `gobernanza.asambleas`
 * - `Reunion` + `Reunión de trabajo`            -> `gobernanza.reuniones_trabajo`
 * - `Reunion` + subtipo general reconocido      -> `gobernanza.convocatorias`
 *   (Reunión de Comisión, Reunión de Comités, Reunión de comercios, Reunión de consejo, Porcentajes)
 * - Cualquier otro tipo/subtipo desconocido, vacío, ambiguo o inconsistente -> `unknown` (denegado)
 */
export function resolveAnnouncementTargetModule(
  descriptor: AnnouncementTypeDescriptor | null | undefined,
): AnnouncementTargetModule {
  const normalizedType = normalizeGovernanceLabel(descriptor?.typeName);
  const normalizedSubtype = normalizeGovernanceLabel(descriptor?.subtypeName);

  if (!normalizedType) {
    return { kind: "unknown", code: null, moduleName: null };
  }

  // Rechazar cualquier etiqueta ambigua que mezcle asamblea y trabajo
  const hasAsambleaInType = normalizedType.includes("asamblea");
  const hasTrabajoInType = normalizedType.includes("trabajo");
  const hasAsambleaInSubtype = normalizedSubtype.includes("asamblea");
  const hasTrabajoInSubtype = normalizedSubtype.includes("trabajo");

  if (
    (hasAsambleaInType && hasTrabajoInType) ||
    (hasAsambleaInSubtype && hasTrabajoInSubtype) ||
    (hasAsambleaInType && hasTrabajoInSubtype) ||
    (hasTrabajoInType && hasAsambleaInSubtype)
  ) {
    return { kind: "unknown", code: null, moduleName: null };
  }

  if (normalizedType === "asamblea") {
    if (normalizedSubtype) {
      if (normalizedSubtype.includes("reunion") || !normalizedSubtype.includes("asamblea")) {
        return { kind: "unknown", code: null, moduleName: null };
      }
    }
    return {
      kind: "asamblea",
      code: GRANULAR_MODULE_CODES.ASAMBLEAS,
      moduleName: MODULES.ASAMBLEAS,
    };
  }

  if (normalizedType === "reunion") {
    if (!normalizedSubtype) {
      return { kind: "unknown", code: null, moduleName: null };
    }
    if (hasAsambleaInSubtype) {
      return { kind: "unknown", code: null, moduleName: null };
    }
    if (normalizedSubtype === "reunion de trabajo") {
      return {
        kind: "reunion_trabajo",
        code: GRANULAR_MODULE_CODES.REUNIONES_TRABAJO,
        moduleName: MODULES.REUNIONES_TRABAJO,
      };
    }
    if (VALID_GENERAL_REUNION_SUBTYPES.has(normalizedSubtype)) {
      return {
        kind: "convocatoria",
        code: GRANULAR_MODULE_CODES.CONVOCATORIAS,
        moduleName: MODULES.CONVOCATORIAS,
      };
    }
    return { kind: "unknown", code: null, moduleName: null };
  }

  return { kind: "unknown", code: null, moduleName: null };
}

export type AnnouncementRecordAccessResult = {
  allowed: boolean;
  target: AnnouncementTargetModule;
  deniedReason?: string;
};

/**
 * Valida en servidor si `resolution` tiene permiso para ejecutar `action` sobre un registro
 * concreto de Convocatorias según su tipo real persistido.
 *
 * Reglas:
 * - Fail-closed ante tipos desconocidos, ambiguos o inconsistentes (`kind === "unknown"`).
 * - Nunca concede acceso cruzado entre `gobernanza.asambleas` y `gobernanza.reuniones_trabajo`.
 * - Respeta la excepción de Master (`canUpdate=false` en los 3 códigos).
 * - Si `options.allowCondominoRead` está activo y `action === "canRead"`, permite lectura/participación
 *   al flujo `CONVOCATORIAS_CONDOMINO` sin otorgarle facultades de creación ni edición.
 */
export function canAccessAnnouncementRecord(
  resolution: UserAuthorizationResolution | null | undefined,
  descriptor: AnnouncementTypeDescriptor | null | undefined,
  action: PermissionAction,
  options?: { allowCondominoRead?: boolean },
): AnnouncementRecordAccessResult {
  const target = resolveAnnouncementTargetModule(descriptor);

  if (target.kind === "unknown" || !target.code || !target.moduleName) {
    return {
      allowed: false,
      target,
      deniedReason: "Tipo o subtipo de convocatoria desconocido, ambiguo o inconsistente.",
    };
  }

  if (!resolution || !resolution.isUserActive) {
    return {
      allowed: false,
      target,
      deniedReason: "Sesión no válida o usuario inactivo.",
    };
  }

  if (action === "canUpdate" && resolution.capabilities.isMasterUser && !resolution.capabilities.isAdminUser) {
    return {
      allowed: false,
      target,
      deniedReason: "El usuario con rol Master no tiene autorización para modificar convocatorias.",
    };
  }

  const hasTargetPermission = hasGranularPermission(
    resolution,
    target.code,
    target.moduleName,
    action,
  );
  if (hasTargetPermission) {
    return { allowed: true, target };
  }

  if (options?.allowCondominoRead && action === "canRead") {
    const hasCondominoRead =
      resolution.effectivePermissionsByCode["gobernanza.mis_convocatorias"]?.canRead === true ||
      resolution.effectivePermissions[MODULES.CONVOCATORIAS_CONDOMINO]?.canRead === true;
    if (hasCondominoRead) {
      return { allowed: true, target };
    }
  }

  return {
    allowed: false,
    target,
    deniedReason: `No tienes permiso para ${
      action === "canCreate"
        ? "crear registros en"
        : action === "canUpdate"
          ? "modificar"
          : action === "canDelete"
            ? "eliminar registros de"
            : "consultar"
    } ${target.moduleName}.`,
  };
}

export interface SanitizableWarehouseDashboard {
  inventoryRows: unknown[];
  stockSummaryRows: unknown[];
  responsibleSummary: unknown[];
  indicators: {
    totalInvestment: number;
    purchasedUnits: number;
    skusWithStock: number;
    toRestockCount: number;
    totalCurrentCost: number;
    availableUnits: number;
    outOfStockCount: number;
  };
}

/**
 * Sanitiza el payload RSC de Almacén antes de serializarlo al Client Component.
 * Cuando el usuario no tiene `financiero.almacen_movimientos:canRead` (por ejemplo,
 * acceso exclusivo a `financiero.almacen_vales`), elimina los arreglos e indicadores
 * propios de inventario/movimientos y conserva intactos los datos necesarios para Vales.
 */
export function sanitizeWarehouseDashboardForAccess<T extends SanitizableWarehouseDashboard>(
  dashboard: T,
  access: WarehouseViewAccess,
): T {
  if (access.canReadMovements) {
    return dashboard;
  }

  return {
    ...dashboard,
    inventoryRows: [],
    stockSummaryRows: [],
    responsibleSummary: [],
    indicators: {
      totalInvestment: 0,
      purchasedUnits: 0,
      skusWithStock: 0,
      toRestockCount: 0,
      totalCurrentCost: 0,
      availableUnits: 0,
      outOfStockCount: 0,
    },
  };
}
