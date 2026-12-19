import type { ModuleCatalog } from "@/modules/role/domain/role.types";
import {
  OFFICIAL_PACKAGE_SECTIONS,
  getModuleDisplayName,
  resolveModulePackageTier,
  type CumulativePackageCode,
  type IndependentPackageCode,
  type PackageTierCode,
  type PackageTierLabel,
} from "./module-catalog-presentation";

export { OFFICIAL_PACKAGE_SECTIONS };

export type CommercialPackageCode = PackageTierCode;
export type { CumulativePackageCode, IndependentPackageCode };
export type CommercialCatalogTab = "ALL" | CommercialPackageCode | "COMPARE";

export interface CommercialPackageDefinition {
  code: CommercialPackageCode;
  name: PackageTierLabel;
  kind: "CUMULATIVE" | "INDEPENDENT";
  rank: 1 | 2 | 3 | null;
  tagline: string;
  cumulativeLabel: string;
}

export const COMMERCIAL_PACKAGE_DEFINITIONS: readonly CommercialPackageDefinition[] = [
  {
    code: "BASIC",
    name: "Básico",
    kind: "CUMULATIVE",
    rank: 1,
    tagline: "Operación condominal esencial, gestión diaria y administración financiera base.",
    cumulativeLabel: "Incluye módulos Básicos",
  },
  {
    code: "PRO",
    name: "Pro",
    kind: "CUMULATIVE",
    rank: 2,
    tagline: "Suma Control de almacén (entradas, salidas y vales de almacén).",
    cumulativeLabel: "Incluye Básico + Pro",
  },
  {
    code: "PREMIUM",
    name: "Premium",
    kind: "CUMULATIVE",
    rank: 3,
    tagline: "Suma la integración de Sincronización LUCA sobre el paquete Pro.",
    cumulativeLabel: "Incluye Básico + Pro + Premium",
  },
  {
    code: "CONTROL_ACCESOS",
    name: "Control de accesos",
    kind: "INDEPENDENT",
    rank: null,
    tagline: "Paquete independiente con control de accesos QR, guardias y control de asistencia (LFT).",
    cumulativeLabel: "Paquete independiente",
  },
  {
    code: "FORUM",
    name: "Forum",
    kind: "INDEPENDENT",
    rank: null,
    tagline: "Paquete independiente de gobernanza con convocatorias, asambleas y reuniones de trabajo.",
    cumulativeLabel: "Paquete independiente",
  },
] as const;

export const CUMULATIVE_PACKAGE_DEFINITIONS = COMMERCIAL_PACKAGE_DEFINITIONS.filter(
  (def) => def.kind === "CUMULATIVE",
);

export const INDEPENDENT_PACKAGE_DEFINITIONS = COMMERCIAL_PACKAGE_DEFINITIONS.filter(
  (def) => def.kind === "INDEPENDENT",
);

export interface CommercialModuleItem {
  id: string;
  code: string;
  name: string;
  displayName: string;
  section: string;
  groupName: string | null;
  sortOrder: number;
  minPackageRank: number | null;
  tierCode: CommercialPackageCode;
  tierLabel: PackageTierLabel;
  packageKind: "CUMULATIVE" | "INDEPENDENT";
  cumulativeRank: 1 | 2 | 3 | null;
  isGlobal: boolean;
  isImplemented: boolean;
}

export interface PackageModuleEntry {
  module: CommercialModuleItem;
  origin: "exclusive" | "inherited";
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
  allCommercialSections: PackageSectionBlock[];
}

function toCommercialModuleItem(mod: ModuleCatalog): CommercialModuleItem {
  const resolved = resolveModulePackageTier(mod);
  return {
    id: mod.id,
    code: mod.code ?? mod.name,
    name: mod.name,
    displayName: getModuleDisplayName(mod),
    section: mod.section ?? "OTROS MÓDULOS",
    groupName: mod.groupName ?? null,
    sortOrder: mod.sortOrder ?? 0,
    minPackageRank: mod.minPackageRank ?? null,
    tierCode: resolved.tierCode,
    tierLabel: resolved.tierLabel,
    packageKind: resolved.kind,
    cumulativeRank: resolved.cumulativeRank,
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
 * Construye la vista estructurada de los 5 paquetes comerciales de INSULAE:
 * - Acumulativos: Básico (1) -> Pro (2) -> Premium (3).
 * - Independientes: Control de accesos y Forum (no heredados por Básico/Pro/Premium).
 */
export function buildCommercialPackagesCatalogView(
  modules: ModuleCatalog[],
): CommercialPackagesCatalogView {
  const activeModules = modules
    .filter((m) => m.isActive !== false && !m.isDeprecated)
    .map(toCommercialModuleItem);

  const buildForPackage = (def: CommercialPackageDefinition): PackageTierSummary => {
    const included =
      def.kind === "INDEPENDENT"
        ? activeModules.filter((m) => m.tierCode === def.code)
        : activeModules.filter(
            (m) =>
              m.packageKind === "CUMULATIVE" &&
              m.cumulativeRank !== null &&
              def.rank !== null &&
              m.cumulativeRank <= def.rank,
          );

    const entries: PackageModuleEntry[] = included.map((m) => {
      if (def.kind === "INDEPENDENT") {
        return {
          module: m,
          origin: "exclusive",
          originLabel: `Paquete ${def.name}`,
        };
      }
      if (def.rank === 1) {
        return { module: m, origin: "exclusive", originLabel: "Incluido en Básico" };
      }
      if (m.cumulativeRank === def.rank) {
        return { module: m, origin: "exclusive", originLabel: `Exclusivo ${def.name}` };
      }
      return {
        module: m,
        origin: "inherited",
        originLabel: m.cumulativeRank === 1 ? "Heredado de Básico" : "Heredado de Pro",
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
  const controlAccesosSummary = buildForPackage(COMMERCIAL_PACKAGE_DEFINITIONS[3]);
  const forumSummary = buildForPackage(COMMERCIAL_PACKAGE_DEFINITIONS[4]);

  const compareEntries: PackageModuleEntry[] = activeModules.map((m) => ({
    module: m,
    origin: "exclusive",
    originLabel: m.tierLabel,
  }));

  const operationalCatalogModules = activeModules.filter((m) => m.isImplemented).length;

  return {
    totalCatalogModules: activeModules.length,
    operationalCatalogModules,
    futureCatalogModules: activeModules.length - operationalCatalogModules,
    packages: {
      BASIC: basicSummary,
      PRO: proSummary,
      PREMIUM: premiumSummary,
      CONTROL_ACCESOS: controlAccesosSummary,
      FORUM: forumSummary,
    },
    allCommercialSections: groupEntriesBySection(compareEntries),
  };
}
