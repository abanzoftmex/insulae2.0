import type { ModuleCatalog } from "@/modules/role/domain/role.types";
import {
  OFFICIAL_PACKAGE_SECTIONS,
  getModuleDisplayName,
  resolveModulePackageTier,
} from "./module-catalog-presentation";

export { OFFICIAL_PACKAGE_SECTIONS };

export type CommercialPackageCode = "BASIC" | "PRO" | "PREMIUM";
export type CommercialCatalogTab = CommercialPackageCode | "GLOBAL" | "COMPARE";

export interface CommercialPackageDefinition {
  code: CommercialPackageCode;
  name: string;
  rank: 1 | 2 | 3;
  tagline: string;
  cumulativeLabel: string;
}

export const COMMERCIAL_PACKAGE_DEFINITIONS: readonly CommercialPackageDefinition[] = [
  {
    code: "BASIC",
    name: "Básico",
    rank: 1,
    tagline: "Operación condominal esencial, gestión diaria, finanzas base y gobernanza.",
    cumulativeLabel: "Incluye módulos Básicos",
  },
  {
    code: "PRO",
    name: "Pro",
    rank: 2,
    tagline: "Suma el control operativo de activos, compras, inventario y vales de almacén.",
    cumulativeLabel: "Incluye Básico + Pro",
  },
  {
    code: "PREMIUM",
    name: "Premium",
    rank: 3,
    tagline: "Cobertura completa con control de accesos QR, guardias y módulos de asistencia.",
    cumulativeLabel: "Incluye Básico + Pro + Premium",
  },
] as const;

export interface CommercialModuleItem {
  id: string;
  code: string;
  name: string;
  displayName: string;
  section: string;
  groupName: string | null;
  sortOrder: number;
  minPackageRank: number | null;
  tierCode: CommercialPackageCode | "GLOBAL";
  tierLabel: "Básico" | "Pro" | "Premium" | "Global";
  isGlobal: boolean;
  isImplemented: boolean;
}

export interface PackageModuleEntry {
  module: CommercialModuleItem;
  origin: "exclusive" | "inherited" | "global";
  originLabel: string;
}

export interface PackageSectionGroup {
  groupName: string | null;
  items: PackageModuleEntry[];
}

export interface PackageSectionBlock {
  section: string;
  groups: PackageSectionGroup[];
  totalCount: number;
  operationalCount: number;
  futureCount: number;
}

export interface PackageTierSummary {
  definition: CommercialPackageDefinition;
  totalIncluded: number;
  operationalIncluded: number;
  futureIncluded: number;
  exclusiveTotal: number;
  exclusiveOperational: number;
  exclusiveFuture: number;
  inheritedTotal: number;
  sections: PackageSectionBlock[];
}

export interface CommercialPackagesCatalogView {
  totalCatalogModules: number;
  operationalCatalogModules: number;
  futureCatalogModules: number;
  packages: Record<CommercialPackageCode, PackageTierSummary>;
  globalModules: {
    total: number;
    operational: number;
    future: number;
    sections: PackageSectionBlock[];
  };
  allCommercialSections: PackageSectionBlock[];
}

function toCommercialModuleItem(mod: ModuleCatalog): CommercialModuleItem {
  const { tierCode, tierLabel } = resolveModulePackageTier(mod);
  return {
    id: mod.id,
    code: mod.code ?? mod.name,
    name: mod.name,
    displayName: getModuleDisplayName(mod),
    section: mod.section ?? "OTROS MÓDULOS",
    groupName: mod.groupName ?? null,
    sortOrder: mod.sortOrder ?? 0,
    minPackageRank: mod.minPackageRank ?? null,
    tierCode,
    tierLabel,
    isGlobal: Boolean(mod.isGlobal),
    isImplemented: mod.isImplemented !== false,
  };
}

function groupEntriesBySection(entries: PackageModuleEntry[]): PackageSectionBlock[] {
  const bySection = new Map<string, PackageModuleEntry[]>();
  for (const entry of entries) {
    const list = bySection.get(entry.module.section) ?? [];
    list.push(entry);
    bySection.set(entry.module.section, list);
  }

  const orderedSectionNames: string[] = [...OFFICIAL_PACKAGE_SECTIONS];
  for (const sec of bySection.keys()) {
    if (!orderedSectionNames.includes(sec)) {
      orderedSectionNames.push(sec);
    }
  }

  const blocks: PackageSectionBlock[] = [];
  for (const section of orderedSectionNames) {
    const rawItems = bySection.get(section);
    if (!rawItems || rawItems.length === 0) continue;

    const sorted = [...rawItems].sort(
      (a, b) =>
        a.module.sortOrder - b.module.sortOrder ||
        a.module.displayName.localeCompare(b.module.displayName, "es"),
    );

    const groups: PackageSectionGroup[] = [];
    for (const item of sorted) {
      const prev = groups[groups.length - 1];
      if (prev && prev.groupName === item.module.groupName) {
        prev.items.push(item);
      } else {
        groups.push({ groupName: item.module.groupName, items: [item] });
      }
    }

    const operationalCount = sorted.filter((i) => i.module.isImplemented).length;
    blocks.push({
      section,
      groups,
      totalCount: sorted.length,
      operationalCount,
      futureCount: sorted.length - operationalCount,
    });
  }

  return blocks;
}

/**
 * Construye la vista estructurada de Paquetes Comerciales (acumulativos) + Globales
 * directamente a partir del catálogo técnico centralizado `ModuleCatalog`.
 */
export function buildCommercialPackagesCatalogView(
  modules: ModuleCatalog[],
): CommercialPackagesCatalogView {
  const activeModules = modules
    .filter((m) => m.isActive !== false && !m.isDeprecated)
    .map(toCommercialModuleItem);

  const tieredModules = activeModules.filter((m) => !m.isGlobal);
  const globalItems = activeModules.filter((m) => m.isGlobal);

  const buildForPackage = (def: CommercialPackageDefinition): PackageTierSummary => {
    const included = tieredModules.filter((m) => (m.minPackageRank ?? 1) <= def.rank);
    const entries: PackageModuleEntry[] = included.map((m) => {
      const itemRank = m.minPackageRank ?? 1;
      if (def.rank === 1) {
        return { module: m, origin: "exclusive", originLabel: "Incluido en Básico" };
      }
      if (itemRank === def.rank) {
        return { module: m, origin: "exclusive", originLabel: `Exclusivo ${def.name}` };
      }
      return {
        module: m,
        origin: "inherited",
        originLabel: itemRank === 1 ? "Heredado de Básico" : "Heredado de Pro",
      };
    });

    const operationalIncluded = included.filter((m) => m.isImplemented).length;
    const exclusiveItems = entries.filter((e) => e.origin === "exclusive");
    const exclusiveOperational = exclusiveItems.filter((e) => e.module.isImplemented).length;

    return {
      definition: def,
      totalIncluded: included.length,
      operationalIncluded,
      futureIncluded: included.length - operationalIncluded,
      exclusiveTotal: exclusiveItems.length,
      exclusiveOperational,
      exclusiveFuture: exclusiveItems.length - exclusiveOperational,
      inheritedTotal: entries.length - exclusiveItems.length,
      sections: groupEntriesBySection(entries),
    };
  };

  const basicSummary = buildForPackage(COMMERCIAL_PACKAGE_DEFINITIONS[0]);
  const proSummary = buildForPackage(COMMERCIAL_PACKAGE_DEFINITIONS[1]);
  const premiumSummary = buildForPackage(COMMERCIAL_PACKAGE_DEFINITIONS[2]);

  const globalEntries: PackageModuleEntry[] = globalItems.map((m) => ({
    module: m,
    origin: "global",
    originLabel: "Disponible globalmente",
  }));

  const compareEntries: PackageModuleEntry[] = activeModules.map((m) => ({
    module: m,
    origin: m.isGlobal ? "global" : "exclusive",
    originLabel: m.isGlobal ? "Global" : m.tierLabel,
  }));

  const operationalCatalogModules = activeModules.filter((m) => m.isImplemented).length;
  const globalOperational = globalItems.filter((m) => m.isImplemented).length;

  return {
    totalCatalogModules: activeModules.length,
    operationalCatalogModules,
    futureCatalogModules: activeModules.length - operationalCatalogModules,
    packages: {
      BASIC: basicSummary,
      PRO: proSummary,
      PREMIUM: premiumSummary,
    },
    globalModules: {
      total: globalItems.length,
      operational: globalOperational,
      future: globalItems.length - globalOperational,
      sections: groupEntriesBySection(globalEntries),
    },
    allCommercialSections: groupEntriesBySection(compareEntries),
  };
}
