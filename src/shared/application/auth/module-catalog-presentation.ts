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

export type PackageTierCode = "BASIC" | "PRO" | "PREMIUM";
export type PackageTierLabel = "Básico" | "Pro" | "Premium";

export function getPackageTierBadgeClass(tierCode: PackageTierCode): string {
  switch (tierCode) {
    case "BASIC":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "PRO":
      return "bg-sky-50 text-sky-700 border-sky-200";
    case "PREMIUM":
      return "bg-violet-50 text-violet-700 border-violet-200";
  }
}

/**
 * Clasificación visual de paquete comercial (solo presentación: Básico, Pro, Premium).
 * Los módulos marcados técnicamente como `isGlobal` se muestran dentro de `Básico`
 * sin alterar su bandera `isGlobal` en `ModuleCatalog` ni en el motor de autorización.
 */
export function resolveModulePackageTier(
  mod: Pick<ModuleCatalog, "isGlobal" | "minPackageRank">,
): {
  tierCode: PackageTierCode;
  tierLabel: PackageTierLabel;
  badgeClassName: string;
} {
  if (mod.isGlobal) {
    return {
      tierCode: "BASIC",
      tierLabel: "Básico",
      badgeClassName: getPackageTierBadgeClass("BASIC"),
    };
  }
  const rank = mod.minPackageRank ?? 1;
  if (rank >= 3) {
    return {
      tierCode: "PREMIUM",
      tierLabel: "Premium",
      badgeClassName: getPackageTierBadgeClass("PREMIUM"),
    };
  }
  if (rank === 2) {
    return {
      tierCode: "PRO",
      tierLabel: "Pro",
      badgeClassName: getPackageTierBadgeClass("PRO"),
    };
  }
  return {
    tierCode: "BASIC",
    tierLabel: "Básico",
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

export function getModuleLegacyLabel(
  mod: Pick<ModuleCatalog, "name" | "displayName">,
): string | null {
  const visible = mod.displayName?.trim();
  if (!visible || visible === mod.name) return null;
  return `Antes: ${mod.name}`;
}
