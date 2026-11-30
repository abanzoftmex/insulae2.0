import { Prisma } from "@prisma/client";

import { toCanonicalAreaDisplayName } from "@/modules/private-areas";
import { PROJECT_SCOPE } from "@/config/project-scope";
import {
  MINISITIO_ROLE,
  activeRentalWhere,
  isAdminPanelMinisitioRole,
  minisitioOnlyRoleWhere,
  normalizeRoleLabel,
} from "@/shared/application/auth/condomino-access";
import { prisma } from "@/shared/infrastructure/db/prisma";
import {
  normalizeComparableRoleName,
  resolveRoleColor,
} from "@/modules/role/domain/role-colors";

import type {
  DirectoryContactParticipation,
  DirectoryContactRental,
  DirectoryContactUpdatePayload,
  DirectoryFilters,
  DirectoryOverview,
  DirectoryPerson,
  DirectoryRoleBadgeItem,
  DirectoryRoleOption,
  MinisitioAccessSummary,
  ParticipationBlock,
  ParticipationRow,
  RentalContactRole,
} from "../domain/directory";
import type { DirectoryRepository } from "../domain/directory.repository";

const PG_ACCENTED_CHARS = "áéíóúüñàèìòùâêîôûäëïöüç";
const PG_PLAIN_CHARS = "aeiouunaeiouaeiouaeiouc";

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function sqlNormalizeExpr(columnSql: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`translate(lower(coalesce(${columnSql}, '')), ${PG_ACCENTED_CHARS}, ${PG_PLAIN_CHARS})`;
}

async function findMatchingDirectoryUserIds(
  condominiumId: string,
  normalizedQuery: string,
): Promise<string[]> {
  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return [];
  }

  const tokenConditions = tokens.map((token) => {
    const pattern = `%${escapeLikePattern(token)}%`;
    const userTextExpr = sqlNormalizeExpr(
      Prisma.sql`concat_ws(' ', u."businessName", u."commercialName", u."firstName", u."lastName", u."lastNamePaterno", u."lastNameMaterno", u."email", u."personalEmail", u."businessEmail", u."phone", u."personalPhone", u."businessPhone")`,
    );

    return Prisma.sql`(
      ${userTextExpr} LIKE ${pattern} ESCAPE '\\'
      OR EXISTS (
        SELECT 1
        FROM "UserRole" ur
        JOIN "Role" r ON r."id" = ur."roleId"
        WHERE ur."userId" = u."id"
          AND ${sqlNormalizeExpr(Prisma.sql`r."name"`)} LIKE ${pattern} ESCAPE '\\'
      )
      OR EXISTS (
        SELECT 1
        FROM "ResidentAssignment" ra
        JOIN "PrivateArea" pa ON pa."id" = ra."privateAreaId"
        WHERE ra."userId" = u."id"
          AND ra."isActive" = true
          AND pa."isActive" = true
          AND (
            ${sqlNormalizeExpr(Prisma.sql`ra."roleName"`)} LIKE ${pattern} ESCAPE '\\'
            OR ${sqlNormalizeExpr(Prisma.sql`pa."name"`)} LIKE ${pattern} ESCAPE '\\'
          )
      )
    )`;
  });

  const rows = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT u."id"
    FROM "User" u
    WHERE u."condominiumId" = ${condominiumId}
      AND u."isActive" = true
      AND u."userType" <> 'ADMIN'
      AND u."parentId" IS NULL
      AND ${Prisma.join(tokenConditions, " AND ")}
  `);

  return rows.map((row) => row.id);
}

function normalizeText(value?: string | null): string {
  if (!value) return "";
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function displayNameFrom(input: {
  businessName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
}): string {
  const businessName = input.businessName?.trim();
  if (businessName) {
    return businessName;
  }

  const fullName = `${input.firstName ?? ""} ${input.lastName ?? ""}`.trim();
  if (fullName) {
    return fullName;
  }

  if (input.email?.trim()) {
    return input.email.trim();
  }

  if (input.phone?.trim()) {
    return input.phone.trim();
  }

  return "Sin nombre";
}

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter((value) => value.length > 0))].sort((a, b) =>
    a.localeCompare(b, "es", { sensitivity: "base", numeric: true }),
  );
}

function isMinisitioOnlyRoleRecord(role: { legacyIdGral: number; name: string }): boolean {
  return (
    role.legacyIdGral === MINISITIO_ROLE.legacyIdGral ||
    normalizeRoleLabel(role.name) === normalizeRoleLabel(MINISITIO_ROLE.name)
  );
}

function classifyUserRolesAndMinisitioAccess(params: {
  userType: string;
  userRoles: Array<{
    role: {
      id: string;
      name: string;
      legacyIdGral: number;
      isActive: boolean;
      color?: string | null;
    };
  }>;
  assignments: Array<{
    roleName: string | null;
    privateArea?: { name: string } | null;
  }>;
  activeRentalsCount: number;
  condoRoles: Array<{
    id: string;
    name: string;
    legacyIdGral: number;
    color?: string | null;
    isActive: boolean;
  }>;
}): {
  roles: string[];
  adminRoles: string[];
  adminRoleItems: Array<{ id: string; name: string; color: string }>;
  patrimonialRoles: string[];
  patrimonialRoleItems: DirectoryRoleBadgeItem[];
  hasExplicitMinisitioRole: boolean;
  soloMinisitioName: string;
  soloMinisitioColor: string;
  assignmentRoles: string[];
  assignedAreas: string[];
  minisitioAccess: MinisitioAccessSummary;
} {
  const { userType, userRoles, assignments, activeRentalsCount, condoRoles } = params;

  // Mapa del catálogo oficial de roles por nombre normalizado
  const roleCatalogByNormalizedName = new Map<
    string,
    { id: string; name: string; legacyIdGral: number; color: string; isActive: boolean }
  >();
  for (const r of condoRoles) {
    roleCatalogByNormalizedName.set(normalizeComparableRoleName(r.name), {
      id: r.id,
      name: r.name,
      legacyIdGral: r.legacyIdGral,
      color: resolveRoleColor(r),
      isActive: r.isActive,
    });
  }

  // Rol Solo Minisitio desde catálogo oficial
  const soloMinisitioRole = condoRoles.find(
    (r) => r.legacyIdGral === 5 || normalizeComparableRoleName(r.name) === "solo minisitio"
  );
  const soloMinisitioName = soloMinisitioRole?.name ?? "Solo Minisitio";
  const soloMinisitioColor = soloMinisitioRole
    ? resolveRoleColor(soloMinisitioRole)
    : resolveRoleColor({ name: "Solo Minisitio" });

  const adminBadgeMap = new Map<string, { id: string; name: string; color: string }>();
  const patrimonialBadgeMap = new Map<string, DirectoryRoleBadgeItem>();
  let hasExplicitMinisitioRole = false;

  const viaAdminRoleNames: string[] = [];
  const viaLegacyRoleNames: string[] = [];

  // 1. Procesar UserRoles activos
  for (const ur of userRoles) {
    if (!ur.role.isActive) continue;

    // Resolver con el catálogo para obtener nombre y color registrados oficialmente
    const catalogRole =
      roleCatalogByNormalizedName.get(normalizeComparableRoleName(ur.role.name)) ?? {
        id: ur.role.id,
        name: ur.role.name.trim(),
        legacyIdGral: ur.role.legacyIdGral,
        color: resolveRoleColor(ur.role),
        isActive: ur.role.isActive,
      };

    if (isMinisitioOnlyRoleRecord(catalogRole)) {
      hasExplicitMinisitioRole = true;
      continue;
    }

    if (catalogRole.legacyIdGral === 0) {
      // Rol Administrativo de Panel
      const key = normalizeComparableRoleName(catalogRole.name);
      if (!adminBadgeMap.has(key)) {
        adminBadgeMap.set(key, {
          id: catalogRole.id,
          name: catalogRole.name,
          color: catalogRole.color,
        });
      }
      if (isAdminPanelMinisitioRole(catalogRole.name, catalogRole.legacyIdGral)) {
        viaAdminRoleNames.push(catalogRole.name);
      }
    } else {
      // Rol Patrimonial de UserRole
      const key = normalizeComparableRoleName(catalogRole.name);
      if (!patrimonialBadgeMap.has(key)) {
        patrimonialBadgeMap.set(key, {
          name: catalogRole.name,
          color: catalogRole.color,
        });
      }
      if (normalizeRoleLabel(catalogRole.name) === "condomino") {
        viaLegacyRoleNames.push(catalogRole.name);
      }
    }
  }

  // 2. Procesar ResidentAssignment
  const rawAssignmentRoles: string[] = [];
  const rawAssignedAreas: string[] = [];
  for (const a of assignments) {
    if (a.privateArea?.name) {
      rawAssignedAreas.push(a.privateArea.name);
    }
    if (!a.roleName) continue;
    rawAssignmentRoles.push(a.roleName);

    // Resolver contra el catálogo oficial de roles
    const catalogRole = roleCatalogByNormalizedName.get(normalizeComparableRoleName(a.roleName));
    const roleName = catalogRole?.name ?? a.roleName.trim();
    const roleColor = catalogRole ? catalogRole.color : resolveRoleColor({ name: a.roleName });
    const key = normalizeComparableRoleName(roleName);

    if (!patrimonialBadgeMap.has(key)) {
      patrimonialBadgeMap.set(key, {
        name: roleName,
        color: roleColor,
      });
    }
  }

  const adminRoleItems = Array.from(adminBadgeMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name, "es", { sensitivity: "base" })
  );
  const patrimonialRoleItems = Array.from(patrimonialBadgeMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name, "es", { sensitivity: "base" })
  );

  const adminRoles = adminRoleItems.map((r) => r.name);
  const patrimonialRoles = patrimonialRoleItems.map((r) => r.name);
  const assignmentRoles = uniqueSorted(rawAssignmentRoles);
  const assignedAreas = uniqueSorted(rawAssignedAreas);

  const allRoleNames = [
    ...adminRoles,
    ...patrimonialRoles,
    ...(hasExplicitMinisitioRole ? [soloMinisitioName] : []),
  ];

  // 3. Vías de acceso al minisitio
  const ways: string[] = [];
  if (hasExplicitMinisitioRole) {
    ways.push("Rol explícito");
  }
  if (userType === "ADMIN") {
    ways.push("Cuenta ADMIN");
  }
  if (viaAdminRoleNames.length > 0) {
    ways.push(`Rol administrativo (${uniqueSorted(viaAdminRoleNames).join(", ")})`);
  }
  if (viaLegacyRoleNames.length > 0) {
    ways.push(`Rol heredado (${uniqueSorted(viaLegacyRoleNames).join(", ")})`);
  }
  if (assignments.length > 0) {
    ways.push(`Participación en el condominio (${assignments.length})`);
  }
  if (activeRentalsCount > 0) {
    ways.push(`Arrendamiento vigente (${activeRentalsCount})`);
  }

  return {
    roles: uniqueSorted(allRoleNames),
    adminRoles,
    adminRoleItems,
    patrimonialRoles,
    patrimonialRoleItems,
    hasExplicitMinisitioRole,
    soloMinisitioName,
    soloMinisitioColor,
    assignmentRoles,
    assignedAreas,
    minisitioAccess: {
      hasAccess: ways.length > 0,
      hasExplicitRole: hasExplicitMinisitioRole,
      viaAdminRoleNames: uniqueSorted(viaAdminRoleNames),
      viaLegacyRoleNames: uniqueSorted(viaLegacyRoleNames),
      activeAssignmentsCount: assignments.length,
      activeRentalsCount,
      ways,
    },
  };
}

const legacyNameCollator = new Intl.Collator("es", {
  numeric: true,
  sensitivity: "base",
});

function toLegacySortableName(name: string): string {
  const sanitized = name.trim().toUpperCase();
  const firstGroup = sanitized.split("/")[0]?.trim() ?? sanitized;
  return firstGroup;
}

function compareAreasByLegacyOrder<T extends { sortOrder: number; name: string; id?: string }>(a: T, b: T): number {
  const orderA = a.sortOrder || 0;
  const orderB = b.sortOrder || 0;
  if (orderA !== orderB) {
    return orderA - orderB;
  }
  const byName = legacyNameCollator.compare(
    toLegacySortableName(a.name),
    toLegacySortableName(b.name)
  );
  if (byName !== 0) {
    return byName;
  }
  if (a.id && b.id) {
    return a.id.localeCompare(b.id, "es");
  }
  return 0;
}

type RepositoryAssignment = {
  roleName: string | null;
  privateArea: {
    id: string;
    name: string;
    sortOrder: number;
    isActive?: boolean;
    indiviso: Prisma.Decimal | number | null;
    m2CommonArea: Prisma.Decimal | number | null;
    m2Construction: Prisma.Decimal | number | null;
    m2Original: Prisma.Decimal | number | null;
    rentals?: Array<{
      tenantName: string | null;
      commerce: { name: string | null } | null;
    }>;
    parentPrivateArea: {
      id: string;
      name: string;
      sortOrder: number;
      indiviso: Prisma.Decimal | number | null;
      m2CommonArea: Prisma.Decimal | number | null;
      m2Original: Prisma.Decimal | number | null;
      m2ConstructionChildren: Prisma.Decimal | number | null;
    } | null;
  };
};

type SimpleArea = {
  id: string;
  name: string;
  sortOrder: number;
  parentPrivateAreaId: string | null;
};

async function getMasterAreaOrderMap(condominiumId: string): Promise<Map<string, number>> {
  const allAreas = await prisma.privateArea.findMany({
    where: { condominiumId, isActive: true },
    select: { id: true, name: true, sortOrder: true, parentPrivateAreaId: true },
  });

  const childRowsByParentId = new Map<string, SimpleArea[]>();
  for (const a of allAreas) {
    if (a.parentPrivateAreaId) {
      const list = childRowsByParentId.get(a.parentPrivateAreaId) ?? [];
      list.push(a);
      childRowsByParentId.set(a.parentPrivateAreaId, list);
    }
  }

  const orderedList: SimpleArea[] = [];
  const visited = new Set<string>();

  const pushWithDescendants = (area: SimpleArea): void => {
    if (visited.has(area.id)) return;
    visited.add(area.id);
    orderedList.push(area);

    const children = (childRowsByParentId.get(area.id) ?? []).sort(compareAreasByLegacyOrder);
    for (const child of children) {
      pushWithDescendants(child);
    }
  };

  const topLevel = allAreas.filter((a) => !a.parentPrivateAreaId).sort(compareAreasByLegacyOrder);
  for (const row of topLevel) {
    pushWithDescendants(row);
  }

  const remaining = allAreas.filter((a) => !visited.has(a.id)).sort(compareAreasByLegacyOrder);
  for (const row of remaining) {
    pushWithDescendants(row);
  }

  const masterOrderMap = new Map<string, number>();
  orderedList.forEach((area, index) => {
    masterOrderMap.set(area.id, index);
  });

  return masterOrderMap;
}

async function getActiveParentIdsWithActiveChildren(condominiumId: string): Promise<Set<string>> {
  const activeChildren = await prisma.privateArea.findMany({
    where: {
      condominiumId,
      parentPrivateAreaId: { not: null },
      isActive: true,
    },
    select: { parentPrivateAreaId: true },
  });
  return new Set(activeChildren.map((c) => c.parentPrivateAreaId).filter(Boolean) as string[]);
}

function computeParticipationBlocks(
  assignments: RepositoryAssignment[],
  totalM2Project: number,
  userCommerces: Array<{ commerceName: string }> = [],
  masterOrderMap?: Map<string, number>,
  activeParentIdsWithActiveChildren?: Set<string>,
  privateAreasM2Project?: number,
): ParticipationBlock[] {
  const blockMap: Record<string, { title: string; roles: string[] }> = {
    legal: { title: "Propietario Legal", roles: ["legal", "dueño legal", "propietario legal"] },
    pleno: { title: "Dominio actual", roles: ["pleno", "dominio actual", "dominio pleno", "dominio"] },
    arrendatario: { title: "Arrendatario", roles: ["arrendatario", "arrend", "arrendamiento"] },
    moral: { title: "Propietario inicial (BLOCKCHAIN) Historia", roles: ["moral", "dueño moral", "inicial", "propietario inicial"] },
  };

  const legalNames = new Set(
    assignments
      .filter((a) => {
        const r = (a.roleName || "").toLowerCase();
        return ["legal", "dueño legal", "propietario legal"].some((keyword) => r.includes(keyword));
      })
      .map((a) => a.privateArea.name)
  );

  const sortedAssignments = [...assignments].sort((a, b) => {
    if (masterOrderMap) {
      const idxA = masterOrderMap.get(a.privateArea.id) ?? 999999;
      const idxB = masterOrderMap.get(b.privateArea.id) ?? 999999;
      if (idxA !== idxB) {
        return idxA - idxB;
      }
    }
    return compareAreasByLegacyOrder(a.privateArea, b.privateArea);
  });

  return Object.entries(blockMap).map(([key, config]) => {
    const rows: ParticipationRow[] = [];
    const seenNames = new Set<string>();
    const seenAreaIds = new Set<string>();

    for (const assignment of sortedAssignments) {
      const roleLower = (assignment.roleName ?? "").toLowerCase();
      const matches = config.roles.some((r) => roleLower.includes(r));

      if (matches) {
        const area = assignment.privateArea;

        if (key === "pleno") {
          if (!legalNames.has(area.name)) continue;
        } else if (key === "arrendatario") {
          if (legalNames.has(area.name)) continue;
        } else if (key === "moral") {
          if (area.isActive === false) continue;
        }

        if (key === "moral") {
          if (seenAreaIds.has(area.id)) continue;
          seenAreaIds.add(area.id);
        } else {
          if (seenNames.has(area.name)) continue;
          seenNames.add(area.name);
        }

        let percentage = 0;
        const m2Total = Number(area.m2Original ?? 0);
        const m2Const = Number(area.m2Construction ?? 0);
        const denominator = key === "moral" && (privateAreasM2Project ?? 0) > 0
          ? (privateAreasM2Project as number)
          : totalM2Project;

        if (area.parentPrivateArea) {
          const parentM2Total = Number(area.parentPrivateArea.m2Original ?? 0);
          const parentIndiviso = denominator > 0 ? (parentM2Total / denominator) * 100 : 0;
          const constructionChildren = Number(area.parentPrivateArea.m2ConstructionChildren ?? 0);

          if (constructionChildren > 0 && parentIndiviso > 0) {
            percentage = parentIndiviso * (m2Const / constructionChildren);
          } else if (denominator > 0) {
            percentage = ((m2Total > 0 ? m2Total : m2Const) / denominator) * 100;
          }
        } else if (denominator > 0) {
          percentage = (m2Total / denominator) * 100;
        }

        if (percentage === 0 && area.indiviso) {
          percentage = Number(area.indiviso);
        }

        let entityType = assignment.roleName || "Sin rol";
        if (key === "legal") {
          entityType = "Propietario Legal";
        } else if (key === "pleno") {
          entityType = "Dominio actual";
        } else if (key === "arrendatario") {
          entityType = "Arrendatario";
        } else if (key === "moral") {
          entityType = "Propietario Inicial";
        }

        const rentalCommerceNames = uniqueSorted(
          (area.rentals ?? [])
            .map((r) => r.commerce?.name || r.tenantName || "")
            .filter(Boolean)
        );

        const userCommerceNames = uniqueSorted(
          userCommerces.map((c) => c.commerceName).filter(Boolean)
        );

        const commerceNames = rentalCommerceNames.length > 0
          ? rentalCommerceNames
          : userCommerceNames;

        const role = area.parentPrivateArea
          ? "CHILD"
          : (activeParentIdsWithActiveChildren?.has(area.id) ? "PARENT" : "SINGLE");
        const privateAreaName = key === "moral"
          ? toCanonicalAreaDisplayName(area.name, role)
          : area.name;

        rows.push({
          entityType,
          privateAreaName,
          percentage,
          hasCommerces: commerceNames.length > 0,
          commerceNames,
        });
      }
    }

    return {
      title: config.title,
      totalAreas: rows.length,
      totalPercentage: rows.reduce((sum, r) => sum + r.percentage, 0),
      rows,
    };
  });
}

function computeParticipationSummary(
  blocks: ParticipationBlock[]
): { totalPrivateAreas: number; indiviso: number } {
  const legalBlock = blocks.find(
    (b) => b.title.toLowerCase().includes("propietario legal") || b.title.toLowerCase().includes("legal")
  );

  if (legalBlock && legalBlock.totalAreas > 0) {
    return {
      totalPrivateAreas: legalBlock.totalAreas,
      indiviso: legalBlock.totalPercentage,
    };
  }

  return {
    totalPrivateAreas: 0,
    indiviso: 0,
  };
}

const ACTIVE_RENTAL_DETAIL_SELECT = {
  id: true,
  privateAreaId: true,
  commerceId: true,
  tenantName: true,
  startsAt: true,
  endsAt: true,
  status: true,
  businessClass: true,
  notes: true,
  privateArea: {
    select: {
      id: true,
      name: true,
      sortOrder: true,
    },
  },
  commerce: {
    select: {
      id: true,
      name: true,
    },
  },
} satisfies Prisma.RentalSelect;

type RepositoryRentalDetail = Prisma.RentalGetPayload<{
  select: typeof ACTIVE_RENTAL_DETAIL_SELECT;
}>;

/** Combina y deduplica contratos de renta vigentes donde el usuario figura como contacto administrativo y/u operativo. */
function buildContactActiveRentals(
  adminRentals: RepositoryRentalDetail[],
  operativeRentals: RepositoryRentalDetail[],
  masterOrderMap?: Map<string, number>,
): DirectoryContactRental[] {
  const byId = new Map<
    string,
    {
      rental: RepositoryRentalDetail;
      contactRoles: Set<RentalContactRole>;
    }
  >();

  const register = (rows: RepositoryRentalDetail[], role: RentalContactRole): void => {
    for (const row of rows) {
      const existing = byId.get(row.id);
      if (existing) {
        existing.contactRoles.add(role);
      } else {
        byId.set(row.id, {
          rental: row,
          contactRoles: new Set<RentalContactRole>([role]),
        });
      }
    }
  };

  register(adminRentals, "ADMIN");
  register(operativeRentals, "OPERATIVE");

  return Array.from(byId.values())
    .sort((a, b) => {
      if (masterOrderMap) {
        const idxA = masterOrderMap.get(a.rental.privateArea.id) ?? 999999;
        const idxB = masterOrderMap.get(b.rental.privateArea.id) ?? 999999;
        if (idxA !== idxB) {
          return idxA - idxB;
        }
      }
      const byArea = compareAreasByLegacyOrder(a.rental.privateArea, b.rental.privateArea);
      if (byArea !== 0) {
        return byArea;
      }
      const labelA = (a.rental.commerce?.name ?? a.rental.tenantName ?? "").trim();
      const labelB = (b.rental.commerce?.name ?? b.rental.tenantName ?? "").trim();
      const byLabel = labelA.localeCompare(labelB, "es", { sensitivity: "base" });
      if (byLabel !== 0) {
        return byLabel;
      }
      return a.rental.id.localeCompare(b.rental.id);
    })
    .map(({ rental, contactRoles }) => ({
      id: rental.id,
      privateAreaId: rental.privateAreaId,
      privateAreaName: rental.privateArea.name,
      commerceId: rental.commerceId,
      commerceName: rental.commerce?.name ?? null,
      tenantName: rental.tenantName,
      contactRoles: Array.from(contactRoles),
      startsAt: rental.startsAt ? rental.startsAt.toISOString().split("T")[0] : null,
      endsAt: rental.endsAt ? rental.endsAt.toISOString().split("T")[0] : null,
      status: rental.status,
      businessClass: rental.businessClass,
      notes: rental.notes,
    }));
}

function resolveReferenceWhere(reference: string): Prisma.UserWhereInput | null {
  let decoded = reference.trim();
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // ignore
  }

  if (!decoded) {
    return null;
  }

  const userId = decoded.includes(":commerce:") ? decoded.split(":commerce:")[0] : decoded.split(":")[0];
  return { id: userId };
}

type DirectorySchemaCapabilities = {
  hasRequiresInvoice: boolean;
  hasUserCommerce: boolean;
};

let directorySchemaCapabilitiesCache: DirectorySchemaCapabilities | null = null;

export class PrismaDirectoryRepository implements DirectoryRepository {
  private async getDirectorySchemaCapabilities(): Promise<DirectorySchemaCapabilities> {
    if (
      directorySchemaCapabilitiesCache &&
      directorySchemaCapabilitiesCache.hasRequiresInvoice &&
      directorySchemaCapabilitiesCache.hasUserCommerce
    ) {
      return directorySchemaCapabilitiesCache;
    }

    const rows = await prisma.$queryRaw<
      Array<{ hasRequiresInvoice: boolean; hasUserCommerce: boolean }>
    >(Prisma.sql`
      SELECT
        EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'User'
            AND column_name = 'requiresInvoice'
        ) AS "hasRequiresInvoice",
        EXISTS (
          SELECT 1
          FROM information_schema.tables
          WHERE table_schema = 'public'
            AND table_name = 'UserCommerce'
        ) AS "hasUserCommerce"
    `);

    const resolved = rows[0] ?? { hasRequiresInvoice: false, hasUserCommerce: false };
    directorySchemaCapabilitiesCache = resolved;
    return resolved;
  }

  private async getCommerceRowsByUserId(
    userIds: string[],
  ): Promise<Map<string, Array<{ id: string; commerceName: string }>>> {
    if (userIds.length === 0) {
      return new Map();
    }

    const capabilities = await this.getDirectorySchemaCapabilities();
    if (!capabilities.hasUserCommerce) {
      return new Map();
    }

    try {
      const rows = await prisma.$queryRaw<
        Array<{ id: string; userId: string; commerceName: string }>
      >(
        Prisma.sql`
          SELECT id, "userId", "commerceName"
          FROM "UserCommerce"
          WHERE "isActive" = true
            AND "userId" IN (${Prisma.join(userIds)})
          ORDER BY "sortOrder" ASC, "commerceName" ASC, id ASC
        `,
      );

      const byUserId = new Map<string, Array<{ id: string; commerceName: string }>>();
      for (const row of rows) {
        const current = byUserId.get(row.userId) ?? [];
        current.push({ id: row.id, commerceName: row.commerceName });
        byUserId.set(row.userId, current);
      }

      return byUserId;
    } catch {
      // DB schema still missing UserCommerce table.
      return new Map();
    }
  }

  private async getRequiresInvoiceByUserId(userIds: string[]): Promise<Map<string, boolean | null>> {
    if (userIds.length === 0) {
      return new Map();
    }

    const capabilities = await this.getDirectorySchemaCapabilities();
    if (!capabilities.hasRequiresInvoice) {
      return new Map();
    }

    try {
      const rows = await prisma.$queryRaw<Array<{ id: string; requiresInvoice: boolean | null }>>(
        Prisma.sql`
          SELECT id, "requiresInvoice"
          FROM "User"
          WHERE id IN (${Prisma.join(userIds)})
        `,
      );

      return new Map(rows.map((row) => [row.id, row.requiresInvoice]));
    } catch {
      // DB schema still missing requiresInvoice column.
      return new Map();
    }
  }

  async getDirectory(filters: DirectoryFilters): Promise<DirectoryOverview | null> {
    const condominium =
      (await prisma.condominium.findFirst({
        where: {
          isActive: true,
          slug: PROJECT_SCOPE.condominiumCode,
        },
        select: {
          id: true,
          slug: true,
          name: true,
          projects: {
            where: { isActive: true },
            take: 1,
            select: { totalM2: true, privateAreasM2: true },
          },
        },
      })) ??
      (await prisma.condominium.findFirst({
        where: { isActive: true },
        orderBy: { updatedAt: "desc" },
        select: {
          id: true,
          slug: true,
          name: true,
          projects: {
            where: { isActive: true },
            take: 1,
            select: { totalM2: true, privateAreasM2: true },
          },
        },
      }));

    if (!condominium) {
      return null;
    }

    const totalM2Project = Number(condominium.projects[0]?.totalM2 ?? 0);
    const privateAreasM2Project = Number(condominium.projects[0]?.privateAreasM2 ?? 0);
    const query = normalizeText(filters.query);

    const onlyUserId = filters.onlyUserId?.trim() || null;

    const where: Prisma.UserWhereInput = {
      condominiumId: condominium.id,
      isActive: true,
      NOT: { userType: "ADMIN" },
      ...(onlyUserId ? { id: onlyUserId } : { parentId: null }),
    };

    let hasNoSearchMatches = false;
    if (query) {
      const matchedUserIds = await findMatchingDirectoryUserIds(condominium.id, query);
      if (onlyUserId) {
        if (!matchedUserIds.includes(onlyUserId)) {
          hasNoSearchMatches = true;
        }
      } else if (matchedUserIds.length === 0) {
        hasNoSearchMatches = true;
      } else {
        where.id = { in: matchedUserIds };
      }
    }

    const users = hasNoSearchMatches
      ? []
      : await prisma.user.findMany({
      where,
      orderBy: [
        { businessName: "asc" },
        { firstName: "asc" },
        { lastName: "asc" },
        { updatedAt: "desc" },
      ],
      select: {
        id: true,
        userType: true,
        businessName: true,
        firstName: true,
        lastName: true,
        email: true,
        personalEmail: true,
        businessEmail: true,
        phone: true,
        personalPhone: true,
        businessPhone: true,
        initialRole: true,
        userRoles: {
          select: {
            role: {
              select: {
                id: true,
                name: true,
                legacyIdGral: true,
                isActive: true,
                color: true,
              },
            },
          },
        },
        rentalsAsAdministrativeContact: {
          where: activeRentalWhere(condominium.id),
          select: ACTIVE_RENTAL_DETAIL_SELECT,
        },
        rentalsAsOperativeContact: {
          where: activeRentalWhere(condominium.id),
          select: ACTIVE_RENTAL_DETAIL_SELECT,
        },
        assignments: {
          where: {
            isActive: true,
            privateArea: { isActive: true },
          },
          select: {
            roleName: true,
            privateArea: {
              select: {
                id: true,
                name: true,
                isActive: true,
                sortOrder: true,
                indiviso: true,
                m2CommonArea: true,
                m2Construction: true,
                m2Original: true,
                rentals: {
                  select: {
                    tenantName: true,
                    commerce: {
                      select: {
                        name: true,
                      },
                    },
                  },
                },
                parentPrivateArea: {
                  select: {
                    id: true,
                    name: true,
                    sortOrder: true,
                    indiviso: true,
                    m2CommonArea: true,
                    m2Original: true,
                    m2ConstructionChildren: true,
                  },
                },
              },
            },
          },
        },
        children: {
          where: { isActive: true },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            registrationTypeCode: true,
            registrationTypeDesc: true,
            idVq: true,
          },
        },
      },
    });

    const masterOrderMap = await getMasterAreaOrderMap(condominium.id);
    const activeParentIds = await getActiveParentIdsWithActiveChildren(condominium.id);
    const requiresInvoiceByUserId = await this.getRequiresInvoiceByUserId(users.map((user) => user.id));
    const commercesByUserId = await this.getCommerceRowsByUserId(users.map((user) => user.id));

    const condoRoles = await prisma.role.findMany({
      where: { condominiumId: condominium.id },
      select: { id: true, name: true, legacyIdGral: true, color: true, isActive: true },
    });

    const peopleExpanded = users
      .map<DirectoryPerson>((user) => {
        const fullName = `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim();
        const displayName = displayNameFrom(user);
        const activeRentalIds = new Set([
          ...user.rentalsAsAdministrativeContact.map((r) => r.id),
          ...user.rentalsAsOperativeContact.map((r) => r.id),
        ]);
        const classified = classifyUserRolesAndMinisitioAccess({
          userType: user.userType,
          userRoles: user.userRoles,
          assignments: user.assignments,
          activeRentalsCount: activeRentalIds.size,
          condoRoles,
        });
        const commerces = commercesByUserId.get(user.id) ?? [];
        const userCommercesForSummary = commerces.map((c) => ({ commerceName: c.commerceName }));
        const blocks = computeParticipationBlocks(
          user.assignments,
          totalM2Project,
          userCommercesForSummary,
          masterOrderMap,
          activeParentIds,
          privateAreasM2Project,
        );
        const { totalPrivateAreas, indiviso } = computeParticipationSummary(blocks);

        const basePerson: Omit<DirectoryPerson, "id" | "commerceName"> = {
          displayName,
          legalName: fullName || displayName,
          userType: user.userType,
          requiresInvoice: requiresInvoiceByUserId.get(user.id) ?? null,
          email: (user.email && user.email.includes("@")) ? user.email : (user.personalEmail || user.businessEmail || user.email),
          phone: user.phone || user.personalPhone || user.businessPhone,
          initialRole: user.initialRole,
          roles: classified.roles,
          adminRoles: classified.adminRoles,
          adminRoleItems: classified.adminRoleItems,
          patrimonialRoles: classified.patrimonialRoles,
          patrimonialRoleItems: classified.patrimonialRoleItems,
          hasExplicitMinisitioRole: classified.hasExplicitMinisitioRole,
          soloMinisitioName: classified.soloMinisitioName,
          soloMinisitioColor: classified.soloMinisitioColor,
          minisitioAccess: classified.minisitioAccess,
          assignmentRoles: classified.assignmentRoles,
          assignedAreas: classified.assignedAreas,
          assignmentCount: user.assignments.length,
          totalPrivateAreas,
          totalCommerces: commerces.length,
          indiviso,
          children: user.children.map((c) => ({
            id: c.id,
            firstName: c.firstName,
            lastName: c.lastName,
            registrationTypeCode: c.registrationTypeCode,
            registrationTypeDesc: c.registrationTypeDesc,
            idVq: c.idVq,
          })),
        };

        const commerceNames = commerces.map((c) => c.commerceName).filter(Boolean);

        return {
          id: user.id,
          commerceName: commerceNames.length > 0 ? commerceNames.join(", ") : null,
          ...basePerson,
        };
      })
      .sort((a, b) => {
        return a.displayName.localeCompare(b.displayName, "es", {
          sensitivity: "base",
          numeric: true,
        });
      });

    const totalRows = peopleExpanded.length;
    const totalPages = Math.max(1, Math.ceil(totalRows / filters.pageSize));
    const page = Math.min(filters.page, totalPages);
    const skip = (page - 1) * filters.pageSize;
    const people = peopleExpanded.slice(skip, skip + filters.pageSize);

    const totalAssignments = await prisma.residentAssignment.count({
      where: {
        condominiumId: condominium.id,
        isActive: true,
        privateArea: { isActive: true },
      },
    });

    return {
      condominiumId: condominium.id,
      condominiumSlug: condominium.slug,
      condominiumName: condominium.name,
      totalUsers: totalRows,
      totalAssignments,
      pagination: {
        page,
        pageSize: filters.pageSize,
        totalRows,
        totalPages,
        hasPrev: page > 1,
        hasNext: page < totalPages,
      },
      people,
    };
  }

  async getContactParticipation(reference: string): Promise<DirectoryContactParticipation | null> {
    const referenceWhere = resolveReferenceWhere(reference);
    if (!referenceWhere) {
      return null;
    }

    const condominium =
      (await prisma.condominium.findFirst({
        where: {
          isActive: true,
          slug: PROJECT_SCOPE.condominiumCode,
        },
        select: {
          id: true,
          projects: {
            where: { isActive: true },
            take: 1,
            select: { totalM2: true, privateAreasM2: true },
          },
        },
      })) ??
      (await prisma.condominium.findFirst({
        where: { isActive: true },
        orderBy: { updatedAt: "desc" },
        select: {
          id: true,
          projects: {
            where: { isActive: true },
            take: 1,
            select: { totalM2: true, privateAreasM2: true },
          },
        },
      }));

    if (!condominium) {
      return null;
    }

    const totalM2Project = Number(condominium.projects[0]?.totalM2 ?? 0);
    const privateAreasM2Project = Number(condominium.projects[0]?.privateAreasM2 ?? 0);

    const user = await prisma.user.findFirst({
      where: {
        condominiumId: condominium.id,
        isActive: true,
        ...referenceWhere,
      },
      select: {
        id: true,
        userType: true,
        firstName: true,
        lastName: true,
        lastNamePaterno: true,
        lastNameMaterno: true,
        businessName: true,
        commercialName: true,
        curp: true,
        rfc: true,
        address: true,
        taxAddress: true,
        email: true,
        personalEmail: true,
        businessEmail: true,
        phone: true,
        personalPhone: true,
        businessPhone: true,
        requiresInvoice: true,
        taxStatusPdfUrl: true,
        initialRole: true,
        birthDate: true,
        gender: true,
        apolfap: true,
        registrationTypeCode: true,
        registrationTypeDesc: true,
        idVq: true,
        children: {
          where: { isActive: true },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            lastNamePaterno: true,
            lastNameMaterno: true,
            curp: true,
            personalPhone: true,
            personalEmail: true,
            birthDate: true,
            gender: true,
            registrationTypeCode: true,
            registrationTypeDesc: true,
            idVq: true,
            apolfap: true,
          },
          orderBy: {
            createdAt: "asc",
          },
        },
        userRoles: {
          select: {
            role: {
              select: {
                id: true,
                name: true,
                legacyIdGral: true,
                isActive: true,
                color: true,
              },
            },
          },
        },
        rentalsAsAdministrativeContact: {
          where: activeRentalWhere(condominium.id),
          select: ACTIVE_RENTAL_DETAIL_SELECT,
        },
        rentalsAsOperativeContact: {
          where: activeRentalWhere(condominium.id),
          select: ACTIVE_RENTAL_DETAIL_SELECT,
        },
        assignments: {
          where: {
            isActive: true,
            privateArea: { isActive: true },
          },
          orderBy: [{ privateArea: { sortOrder: "asc" } }, { privateArea: { name: "asc" } }],
          select: {
            roleName: true,
            privateArea: {
              select: {
                id: true,
                name: true,
                isActive: true,
                sortOrder: true,
                indiviso: true,
                m2CommonArea: true,
                m2Construction: true,
                m2Original: true,
                rentals: {
                  select: {
                    tenantName: true,
                    commerce: {
                      select: {
                        name: true,
                      },
                    },
                  },
                },
                parentPrivateArea: {
                  select: {
                    id: true,
                    name: true,
                    sortOrder: true,
                    indiviso: true,
                    m2CommonArea: true,
                    m2Original: true,
                    m2ConstructionChildren: true,
                  },
                },
              },
            },
          },
        },
        commerces: {
          where: { isActive: true },
          orderBy: [{ sortOrder: "asc" }, { commerceName: "asc" }],
          select: {
            id: true,
            commerceId: true,
            commerceName: true,
            commerce: {
              select: {
                id: true,
                name: true,
                businessName: true,
                rfc: true,
                phone: true,
                email: true,
                administrativeContactUser: {
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    lastNamePaterno: true,
                    lastNameMaterno: true,
                    businessName: true,
                  },
                },
                operativeContactUser: {
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    lastNamePaterno: true,
                    lastNameMaterno: true,
                    businessName: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!user) {
      return null;
    }

    const masterOrderMap = await getMasterAreaOrderMap(condominium.id);
    const activeParentIds = await getActiveParentIdsWithActiveChildren(condominium.id);
    const activeRentals = buildContactActiveRentals(
      user.rentalsAsAdministrativeContact,
      user.rentalsAsOperativeContact,
      masterOrderMap,
    );
    const condoRoles = await prisma.role.findMany({
      where: { condominiumId: condominium.id },
      select: { id: true, name: true, legacyIdGral: true, color: true, isActive: true },
    });

    const classified = classifyUserRolesAndMinisitioAccess({
      userType: user.userType,
      userRoles: user.userRoles,
      assignments: user.assignments,
      activeRentalsCount: activeRentals.length,
      condoRoles,
    });
    const blocks = computeParticipationBlocks(
      user.assignments,
      totalM2Project,
      user.commerces,
      masterOrderMap,
      activeParentIds,
      privateAreasM2Project,
    );

    return {
      id: user.id,
      displayName: displayNameFrom(user),
      firstName: user.firstName,
      lastName: user.lastName,
      lastNamePaterno: user.lastNamePaterno,
      lastNameMaterno: user.lastNameMaterno,
      businessName: user.businessName,
      commercialName: user.commercialName,
      curp: user.curp,
      rfc: user.rfc,
      address: user.address,
      taxAddress: user.taxAddress,
      userType: user.userType,
      requiresInvoice: user.requiresInvoice,
      email: user.email,
      personalEmail: user.personalEmail,
      businessEmail: user.businessEmail,
      phone: user.phone,
      personalPhone: user.personalPhone,
      businessPhone: user.businessPhone,
      taxStatusPdfUrl: user.taxStatusPdfUrl,
      initialRole: user.initialRole,
      condominiumId: condominium.id,
      birthDate: user.birthDate ? user.birthDate.toISOString().split("T")[0] : null,
      gender: user.gender,
      apolfap: user.apolfap || (user.assignments.length > 0 ? user.assignments[0].privateArea.name : null),
      registrationTypeCode: user.registrationTypeCode,
      registrationTypeDesc: user.registrationTypeDesc,
      idVq: user.idVq,
      roles: classified.roles,
      adminRoles: classified.adminRoleItems,
      patrimonialRoles: classified.patrimonialRoles,
      patrimonialRoleItems: classified.patrimonialRoleItems,
      hasExplicitMinisitioRole: classified.hasExplicitMinisitioRole,
      soloMinisitioName: classified.soloMinisitioName,
      soloMinisitioColor: classified.soloMinisitioColor,
      minisitioAccess: classified.minisitioAccess,
      participationBlocks: blocks,
      linkedCommerces: user.commerces.map((c) => {
        const comm = c.commerce;
        const adminContact = comm?.administrativeContactUser;
        const operContact = comm?.operativeContactUser;

        return {
          id: c.id,
          commerceId: comm?.id ?? c.commerceId ?? null,
          name: comm?.name ?? c.commerceName,
          businessName: comm?.businessName ?? null,
          rfc: comm?.rfc ?? null,
          phone: comm?.phone ?? null,
          email: comm?.email ?? null,
          administrativeContact: adminContact
            ? {
                id: adminContact.id,
                name: displayNameFrom(adminContact),
              }
            : null,
          operativeContact: operContact
            ? {
                id: operContact.id,
                name: displayNameFrom(operContact),
              }
            : null,
        };
      }),
      activeRentals,
      assignments: user.assignments.map((assignment) => ({
        privateAreaId: assignment.privateArea.id,
        privateAreaName: assignment.privateArea.name,
        roleName: assignment.roleName?.trim() || "Sin rol",
      })),
      children: user.children.map((child) => ({
        id: child.id,
        firstName: child.firstName,
        lastName: child.lastName,
        lastNamePaterno: child.lastNamePaterno,
        lastNameMaterno: child.lastNameMaterno,
        curp: child.curp,
        personalPhone: child.personalPhone,
        personalEmail: child.personalEmail,
        birthDate: child.birthDate ? child.birthDate.toISOString().split("T")[0] : null,
        gender: child.gender,
        registrationTypeCode: child.registrationTypeCode,
        registrationTypeDesc: child.registrationTypeDesc,
        idVq: child.idVq,
        apolfap: child.apolfap,
      })),
    };
  }

  async getRoles(): Promise<DirectoryRoleOption[]> {
    const condominium =
      (await prisma.condominium.findFirst({
        where: { isActive: true, slug: PROJECT_SCOPE.condominiumCode },
        select: { id: true },
      })) ??
      (await prisma.condominium.findFirst({
        where: { isActive: true },
        orderBy: { updatedAt: "desc" },
        select: { id: true },
      }));

    if (!condominium) {
      return [];
    }

    const roles = await prisma.role.findMany({
      where: { condominiumId: condominium.id, isActive: true },
      select: { id: true, name: true, legacyIdGral: true, color: true },
      orderBy: [{ legacyIdGral: "asc" }, { name: "asc" }],
    });
    return roles.map((r) => ({
      id: r.id,
      name: r.name,
      legacyIdGral: r.legacyIdGral,
      color: resolveRoleColor(r),
    }));
  }

  async updateContact(id: string, data: DirectoryContactUpdatePayload): Promise<{ idVq: string | null }> {
    let decoded = id.trim();
    try {
      decoded = decodeURIComponent(decoded);
    } catch {
      // ignore
    }
    const targetId = decoded.includes(":commerce:") ? decoded.split(":commerce:")[0] : decoded.split(":")[0];
    let finalIdVq: string | null = null;
    await prisma.$transaction(async (tx) => {
      const currentUser = await tx.user.findUnique({
        where: { id: targetId },
        select: {
          condominiumId: true,
          apolfap: true,
          registrationTypeCode: true,
          idVq: true,
          email: true,
        },
      });

      if (!currentUser) {
        throw new Error("Contacto no encontrado.");
      }

      let calculatedIdVq: string | null = currentUser.idVq || null;

      if (!calculatedIdVq || !calculatedIdVq.startsWith("#")) {
        const siblings = await tx.user.findMany({
          where: {
            condominiumId: currentUser.condominiumId,
            isActive: true,
            id: { not: targetId },
            idVq: { startsWith: "#" },
          },
          select: { idVq: true },
        });

        const usedNumbers = new Set(
          siblings
            .map((s) => {
              if (!s.idVq) return null;
              const numStr = s.idVq.replace("#", "");
              const val = parseInt(numStr, 10);
              return isNaN(val) ? null : val;
            })
            .filter((val): val is number => val !== null)
        );

        let nextNum = 1;
        while (usedNumbers.has(nextNum)) {
          nextNum++;
        }

        calculatedIdVq = `#${String(nextNum).padStart(3, "0")}`;
      }

      finalIdVq = calculatedIdVq;

      const finalApol = (data.apolfap !== undefined ? data.apolfap : currentUser.apolfap) || "";
      const finalRegCode = (data.registrationTypeCode !== undefined ? data.registrationTypeCode : currentUser.registrationTypeCode) || "";
      const finalIdVqVal = calculatedIdVq || "";
      
      let computedEmail = currentUser.email || null;
      if (finalApol && finalIdVqVal && finalRegCode) {
        computedEmail = `ID-${finalApol.trim()}${finalIdVqVal.trim()}-${finalRegCode.trim()}`;
      }

      const updatedUser = await tx.user.update({
        where: { id: targetId },
        data: {
          firstName: data.firstName,
          lastName: data.lastName,
          lastNamePaterno: data.lastNamePaterno,
          lastNameMaterno: data.lastNameMaterno,
          businessName: data.businessName,
          commercialName: data.commercialName,
          curp: data.curp,
          rfc: data.rfc,
          address: data.address,
          taxAddress: data.taxAddress,
          userType: data.userType,
          requiresInvoice: data.requiresInvoice,
          email: computedEmail,
          personalEmail: data.personalEmail,
          businessEmail: data.businessEmail,
          phone: data.phone,
          personalPhone: data.personalPhone,
          businessPhone: data.businessPhone,
          taxStatusPdfUrl: data.taxStatusPdfUrl,
          initialRole: data.initialRole,
          birthDate: data.birthDate === undefined ? undefined : (data.birthDate ? new Date(data.birthDate) : null),
          gender: data.gender,
          apolfap: data.apolfap,
          registrationTypeCode: data.registrationTypeCode,
          registrationTypeDesc: data.registrationTypeDesc,
          idVq: calculatedIdVq,
        },
      });

      // Update nested child users' idVq and email if parent's apolfap / idVq changed
      if (data.apolfap !== undefined || calculatedIdVq !== currentUser.idVq) {
        const children = await tx.user.findMany({
          where: { parentId: targetId, isActive: true },
          select: { id: true, idVq: true, registrationTypeCode: true, email: true },
        });

        for (const child of children) {
          const childApol = finalApol;
          const childRegCode = child.registrationTypeCode || "8-99";
          
          let suffix = "1";
          if (child.idVq) {
            const parts = child.idVq.split("-");
            const lastPart = parts[parts.length - 1];
            if (!isNaN(parseInt(lastPart, 10))) {
              suffix = lastPart;
            }
          }
          const newChildIdVq = `${finalIdVqVal}-${childRegCode}-${suffix}`;
          
          let computedChildEmail = null;
          if (childApol && newChildIdVq) {
            computedChildEmail = `ID-${childApol.trim()}${newChildIdVq.trim()}`;
          }

          await tx.user.update({
            where: { id: child.id },
            data: {
              idVq: newChildIdVq,
              email: computedChildEmail,
            },
          });
        }
      }

      // Sincronización selectiva de roles: nunca borrar roles patrimoniales ni otros UserRole no solicitados.
      if (data.roleSync?.adminRoleIds !== undefined) {
        const requestedAdminIds = [...new Set(data.roleSync.adminRoleIds.map((r) => r.trim()).filter(Boolean))];

        if (requestedAdminIds.length > 0) {
          const validAdminRoles = await tx.role.findMany({
            where: {
              id: { in: requestedAdminIds },
              condominiumId: updatedUser.condominiumId,
              isActive: true,
              legacyIdGral: 0,
              NOT: { name: { equals: "Solo Minisitio", mode: "insensitive" } },
            },
            select: { id: true },
          });

          if (validAdminRoles.length !== requestedAdminIds.length) {
            throw new Error("Uno o más roles administrativos seleccionados no son válidos o corresponden a un rol reservado.");
          }
        }

        const existingAdminLinks = await tx.userRole.findMany({
          where: {
            userId: targetId,
            role: {
              condominiumId: updatedUser.condominiumId,
              legacyIdGral: 0,
              NOT: { name: { equals: "Solo Minisitio", mode: "insensitive" } },
            },
          },
          select: { roleId: true },
        });

        const requestedSet = new Set(requestedAdminIds);
        const existingSet = new Set(existingAdminLinks.map((l) => l.roleId));

        const toRemove = existingAdminLinks
          .map((l) => l.roleId)
          .filter((roleId) => !requestedSet.has(roleId));

        if (toRemove.length > 0) {
          await tx.userRole.deleteMany({
            where: {
              userId: targetId,
              roleId: { in: toRemove },
            },
          });
        }

        const toAdd = requestedAdminIds.filter((roleId) => !existingSet.has(roleId));
        if (toAdd.length > 0) {
          await tx.userRole.createMany({
            data: toAdd.map((roleId) => ({ userId: targetId, roleId })),
            skipDuplicates: true,
          });
        }
      }

      if (data.roleSync?.grantExplicitMinisitio !== undefined) {
        if (data.roleSync.grantExplicitMinisitio) {
          const soloMinisitioRole = await tx.role.findFirst({
            where: minisitioOnlyRoleWhere(updatedUser.condominiumId),
            orderBy: [{ legacyIdGral: "desc" }, { createdAt: "asc" }],
            select: { id: true },
          });

          if (!soloMinisitioRole) {
            throw new Error("No se encontró el rol reservado «Solo Minisitio» activo en el condominio.");
          }

          await tx.userRole.upsert({
            where: {
              userId_roleId: {
                userId: targetId,
                roleId: soloMinisitioRole.id,
              },
            },
            create: {
              userId: targetId,
              roleId: soloMinisitioRole.id,
            },
            update: {},
          });
        } else {
          await tx.userRole.deleteMany({
            where: {
              userId: targetId,
              role: minisitioOnlyRoleWhere(updatedUser.condominiumId),
            },
          });
        }
      }
    });

    return { idVq: finalIdVq };
  }
}
