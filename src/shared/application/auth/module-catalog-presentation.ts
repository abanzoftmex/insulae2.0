import type { ModuleCatalog } from "@/modules/role/domain/role.types";

export const OFFICIAL_PACKAGE_SECTIONS = [
  "DESARROLLO INMOBILIARIO",
  "GESTIÓN",
  "FINANCIERO",
  "CONTROL DE ASISTENCIA (LFT ART. 132)",
  "CONVOCATORIAS (GOBERNANZA)",
  "CONTROL DE ACCESOS",
  "CONFIGURACIÓN DEL USUARIO",
] as const;

export interface NoPermissionRow {
  key: string;
  label: string;
  packageLabel: "Básico" | null;
  position: "start" | "end";
  note: string;
}

/**
 * Filas informativas de navegación/acceso base que no requieren permisos CRUD
 * ni registros en ModuleCatalog (referencia oficial del cliente).
 */
export const NO_PERMISSION_ROWS: Record<string, readonly NoPermissionRow[]> = {
  "DESARROLLO INMOBILIARIO": [
    {
      key: "sys-inicio",
      label: "Inicio",
      packageLabel: null,
      position: "start",
      note: "No requiere permiso",
    },
  ],
  "CONFIGURACIÓN DEL USUARIO": [
    {
      key: "sys-password",
      label: "Cambiar contraseña",
      packageLabel: "Básico",
      position: "start",
      note: "No requiere permiso",
    },
    {
      key: "sys-logout",
      label: "Cerrar sesión",
      packageLabel: "Básico",
      position: "end",
      note: "No requiere permiso",
    },
  ],
};

export type CumulativePackageCode = "BASIC" | "PRO" | "PREMIUM";
export type IndependentPackageCode = "CONTROL_ACCESOS" | "FORUM";
export type PackageTierCode = CumulativePackageCode | IndependentPackageCode;

export type PackageTierLabel =
  | "Básico"
  | "Pro"
  | "Premium"
  | "Control de accesos"
  | "Forum";

export const PRO_WAREHOUSE_MODULE_CODES = new Set([
  "financiero.almacen_movimientos",
  "financiero.almacen_vales",
]);

export const PRO_WAREHOUSE_MODULE_NAMES = new Set([
  "Almacén - Entradas y salidas",
  "Almacén - Vale de entradas y salidas",
]);

export const PREMIUM_EXCLUSIVE_MODULE_CODES = new Set([
  "financiero.sincronizacion_luca",
]);

export const PREMIUM_EXCLUSIVE_MODULE_NAMES = new Set([
  "Sincronización Luca",
]);

export const CONTROL_ACCESOS_MODULE_CODES = new Set([
  "accesos.configuracion_qr",
  "accesos.reporte_accesos",
  "accesos.guardias",
  "asistencia.entradas",
  "asistencia.salidas",
  "asistencia.reportes",
]);

export const CONTROL_ACCESOS_MODULE_NAMES = new Set([
  "ENTRADA QR",
  "Entradas y salidas",
  "Guardias",
  "Asistencia - Entradas",
  "Asistencia - Salidas",
  "Asistencia - Reportes",
]);

export const FORUM_MODULE_CODES = new Set([
  "gobernanza.convocatorias",
  "gobernanza.asambleas",
  "gobernanza.reuniones_trabajo",
  "gobernanza.mis_convocatorias",
]);

export const FORUM_MODULE_NAMES = new Set([
  "Convocatorias",
  "Asambleas",
  "Reuniones de trabajo",
  "Convocatorias condómino",
]);

export function isIndependentPackageCode(
  code: PackageTierCode,
): code is IndependentPackageCode {
  return code === "CONTROL_ACCESOS" || code === "FORUM";
}

export function getPackageTierBadgeClass(tierCode: PackageTierCode): string {
  switch (tierCode) {
    case "BASIC":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "PRO":
      return "bg-sky-50 text-sky-700 border-sky-200";
    case "PREMIUM":
      return "bg-violet-50 text-violet-700 border-violet-200";
    case "CONTROL_ACCESOS":
      return "bg-amber-50 text-amber-900 border-amber-300";
    case "FORUM":
      return "bg-pink-50 text-pink-800 border-pink-300";
  }
}

export interface ResolvedModulePackageTier {
  tierCode: PackageTierCode;
  tierLabel: PackageTierLabel;
  kind: "CUMULATIVE" | "INDEPENDENT";
  cumulativeRank: 1 | 2 | 3 | null;
  badgeClassName: string;
}

/**
 * Fuente única de verdad de la clasificación comercial (INSULAE):
 * - Paquetes acumulativos: Básico (1) -> Pro (2) -> Premium (3).
 *   - Pro incluye Control de almacén (Entradas y salidas, Vale de entradas y salidas).
 *   - Premium incluye Sincronización LUCA.
 * - Paquetes independientes (NO heredados por Básico, Pro ni Premium):
 *   - Control de accesos: Control de accesos QR + Control de asistencia (LFT).
 *   - Forum: Convocatorias, Asambleas, Reuniones de trabajo y Mis convocatorias.
 * - Los módulos legacy marcados con `isGlobal = true` sin otra asignación aparecen bajo Básico.
 */
export function resolveModulePackageTier(
  mod: Pick<ModuleCatalog, "isGlobal" | "minPackageRank"> & {
    code?: string | null;
    name?: string | null;
  },
): ResolvedModulePackageTier {
  const code = mod.code?.trim() ?? "";
  const name = mod.name?.trim() ?? "";

  if (
    (code && CONTROL_ACCESOS_MODULE_CODES.has(code)) ||
    (name && CONTROL_ACCESOS_MODULE_NAMES.has(name))
  ) {
    return {
      tierCode: "CONTROL_ACCESOS",
      tierLabel: "Control de accesos",
      kind: "INDEPENDENT",
      cumulativeRank: null,
      badgeClassName: getPackageTierBadgeClass("CONTROL_ACCESOS"),
    };
  }

  if (
    (code && FORUM_MODULE_CODES.has(code)) ||
    (name && FORUM_MODULE_NAMES.has(name))
  ) {
    return {
      tierCode: "FORUM",
      tierLabel: "Forum",
      kind: "INDEPENDENT",
      cumulativeRank: null,
      badgeClassName: getPackageTierBadgeClass("FORUM"),
    };
  }

  if (
    (code && PREMIUM_EXCLUSIVE_MODULE_CODES.has(code)) ||
    (name && PREMIUM_EXCLUSIVE_MODULE_NAMES.has(name))
  ) {
    return {
      tierCode: "PREMIUM",
      tierLabel: "Premium",
      kind: "CUMULATIVE",
      cumulativeRank: 3,
      badgeClassName: getPackageTierBadgeClass("PREMIUM"),
    };
  }

  if (
    (code && PRO_WAREHOUSE_MODULE_CODES.has(code)) ||
    (name && PRO_WAREHOUSE_MODULE_NAMES.has(name))
  ) {
    return {
      tierCode: "PRO",
      tierLabel: "Pro",
      kind: "CUMULATIVE",
      cumulativeRank: 2,
      badgeClassName: getPackageTierBadgeClass("PRO"),
    };
  }

  if (mod.isGlobal) {
    return {
      tierCode: "BASIC",
      tierLabel: "Básico",
      kind: "CUMULATIVE",
      cumulativeRank: 1,
      badgeClassName: getPackageTierBadgeClass("BASIC"),
    };
  }

  const rank = mod.minPackageRank ?? 1;
  if (rank >= 3) {
    return {
      tierCode: "PREMIUM",
      tierLabel: "Premium",
      kind: "CUMULATIVE",
      cumulativeRank: 3,
      badgeClassName: getPackageTierBadgeClass("PREMIUM"),
    };
  }
  if (rank === 2) {
    return {
      tierCode: "PRO",
      tierLabel: "Pro",
      kind: "CUMULATIVE",
      cumulativeRank: 2,
      badgeClassName: getPackageTierBadgeClass("PRO"),
    };
  }
  return {
    tierCode: "BASIC",
    tierLabel: "Básico",
    kind: "CUMULATIVE",
    cumulativeRank: 1,
    badgeClassName: getPackageTierBadgeClass("BASIC"),
  };
}

/**
 * Separa los registros activos del catálogo (48) en operativos implementados (43)
 * y módulos futuros no disponibles (5), sin ocultar ni mutar el catálogo.
 */
export function partitionCatalogModules(modules: ModuleCatalog[]): {
  activeCatalog: ModuleCatalog[];
  operationalModules: ModuleCatalog[];
  futureModules: ModuleCatalog[];
} {
  const activeCatalog = modules.filter(
    (mod) => mod.isActive !== false && !mod.isDeprecated,
  );
  const operationalModules = activeCatalog.filter(
    (mod) => mod.isImplemented !== false,
  );
  const futureModules = activeCatalog.filter(
    (mod) => mod.isImplemented === false,
  );
  return { activeCatalog, operationalModules, futureModules };
}

export function getModuleDisplayName(
  mod: Pick<ModuleCatalog, "name" | "displayName">,
): string {
  return mod.displayName?.trim() || mod.name;
}

/**
 * Conservado únicamente por compatibilidad con helpers existentes;
 * las interfaces cliente ya no muestran etiquetas históricas «Antes: ...».
 */
export function getModuleLegacyLabel(
  mod: Pick<ModuleCatalog, "name" | "displayName">,
): string | null {
  const visible = mod.displayName?.trim();
  if (!visible || visible === mod.name) return null;
  return `Antes: ${mod.name}`;
}
