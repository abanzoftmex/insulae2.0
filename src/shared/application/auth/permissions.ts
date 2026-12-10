/**
 * Permisos del usuario del panel administrativo.
 *
 * Fuente única de verdad: la base de datos (UserRole -> Role -> RolePermission -> ModuleCatalog).
 * La cookie de sesión solo identifica al usuario; nada de lo que contenga otorga permisos.
 *
 * `getUserPermissions()` se memoriza por petición con React `cache`, así el layout,
 * la página y las acciones de una misma petición comparten una sola consulta.
 */
import { cache } from "react";
import { cookies } from "next/headers";
import { prisma } from "@/shared/infrastructure/db/prisma";
import { ADMIN_SESSION_COOKIE, verifyAdminSession, type AdminSession } from "./admin-session";
import { normalizeRoleLabel } from "./condomino-access";
import {
  evaluateUserAuthorization,
  isMissingPhase1ACommercialSchemaError,
  type CatalogModuleInput,
  type PackageContext,
  type RoleInput,
  type UserAuthorizationResolution,
} from "./authorization-engine";
export * from "./permission-utils";
export {
  evaluateGeneralQrAdminAccess,
  evaluateUserAuthorization,
  hasAdministrativeRole,
  isMissingPhase1ACommercialSchemaError,
  type UserAuthorizationResolution,
} from "./authorization-engine";
import type { UserPermissions } from "./permission-utils";

const FORBIDDEN_AUTO_SYNC_ROLE_NAMES = new Set([
  "master",
  "solo minisitio",
  "condomino",
  "dominio pleno",
  "dueno legal",
  "dueno moral",
  "arrendatario",
  "ficha de contacto",
  "administrador de subcondominio",
]);

/** Lee y verifica la cookie de sesión del panel. Devuelve null si no hay sesión válida. */
export const readAdminSession = cache(async (): Promise<AdminSession | null> => {
  try {
    const cookieStore = await cookies();
    return await verifyAdminSession(cookieStore.get(ADMIN_SESSION_COOKIE)?.value);
  } catch {
    return null;
  }
});

const DEFAULT_PACKAGE_CONTEXT: PackageContext = {
  packageCode: null,
  packageName: null,
  packageRank: null,
  packageEnforcementEnabled: false,
};

/**
 * Fuente única de verdad (Fase 2A): resuelve en una sola pasada la capa comercial,
 * la capa operativa y las excepciones autorizadas para un usuario y su condominio.
 */
export async function resolveUserAuthorization(
  userId: string,
  expectedCondominiumId?: string,
): Promise<UserAuthorizationResolution> {
  let user: {
    isActive: boolean;
    userType: string;
    condominiumId: string;
    initialRole: string | null;
    _count: { userRoles: number };
    condominium: {
      packageEnforcementEnabled?: boolean;
      package?: { code: string; name: string; rank: number; isActive: boolean } | null;
    } | null;
    userRoles: Array<{
      role: {
        id: string;
        name: string;
        condominiumId: string;
        isActive: boolean;
        legacyIdGral: number;
        permissions: Array<{
          moduleId: string;
          canRead: boolean;
          canCreate: boolean;
          canUpdate: boolean;
          canDelete: boolean;
          isActive: boolean;
        }>;
      };
    }>;
  } | null = null;
  let catalogModules: CatalogModuleInput[] = [];

  try {
    const [fetchedUser, fetchedModules] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          isActive: true,
          userType: true,
          condominiumId: true,
          initialRole: true,
          _count: { select: { userRoles: true } },
          condominium: {
            select: {
              packageEnforcementEnabled: true,
              package: {
                select: { code: true, name: true, rank: true, isActive: true },
              },
            },
          },
          userRoles: {
            where: { role: { isActive: true } },
            select: {
              role: {
                select: {
                  id: true,
                  name: true,
                  condominiumId: true,
                  isActive: true,
                  legacyIdGral: true,
                  permissions: {
                    where: { isActive: true },
                    select: {
                      moduleId: true,
                      canRead: true,
                      canCreate: true,
                      canUpdate: true,
                      canDelete: true,
                      isActive: true,
                    },
                  },
                },
              },
            },
          },
        },
      }),
      prisma.moduleCatalog.findMany({
        select: {
          id: true,
          code: true,
          name: true,
          minPackageRank: true,
          isGlobal: true,
          isImplemented: true,
          isDeprecated: true,
          isActive: true,
        },
      }),
    ]);
    user = fetchedUser;
    catalogModules = fetchedModules;
  } catch (error) {
    // Compatibilidad acotada: solo ante ausencia de tablas/columnas comerciales de Fase 1A (P2021/P2022).
    if (!isMissingPhase1ACommercialSchemaError(error)) throw error;
    const [fallbackUser, fallbackModules] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          isActive: true,
          userType: true,
          condominiumId: true,
          initialRole: true,
          _count: { select: { userRoles: true } },
          userRoles: {
            where: { role: { isActive: true } },
            select: {
              role: {
                select: {
                  id: true,
                  name: true,
                  condominiumId: true,
                  isActive: true,
                  legacyIdGral: true,
                  permissions: {
                    where: { isActive: true },
                    select: {
                      moduleId: true,
                      canRead: true,
                      canCreate: true,
                      canUpdate: true,
                      canDelete: true,
                      isActive: true,
                    },
                  },
                },
              },
            },
          },
        },
      }),
      prisma.moduleCatalog.findMany({
        select: { id: true, name: true, isActive: true },
      }),
    ]);
    user = fallbackUser ? { ...fallbackUser, condominium: null } : null;
    catalogModules = fallbackModules.map((m) => ({
      id: m.id,
      code: null,
      name: m.name,
      minPackageRank: null,
      isGlobal: false,
      isImplemented: true,
      isDeprecated: false,
      isActive: m.isActive,
    }));
  }

  if (!user || !user.isActive) {
    return evaluateUserAuthorization({
      userId,
      condominiumId: expectedCondominiumId ?? user?.condominiumId ?? "",
      isUserActive: false,
      userType: user?.userType ?? "INDIVIDUAL",
      packageContext: DEFAULT_PACKAGE_CONTEXT,
      roles: [],
      catalogModules,
    });
  }

  const effectiveCondominiumId = expectedCondominiumId ?? user.condominiumId;
  if (expectedCondominiumId && user.condominiumId !== expectedCondominiumId) {
    return evaluateUserAuthorization({
      userId,
      condominiumId: expectedCondominiumId,
      isUserActive: false,
      userType: user.userType,
      packageContext: DEFAULT_PACKAGE_CONTEXT,
      roles: [],
      catalogModules,
    });
  }

  let roles: RoleInput[] = user.userRoles.map((ur) => ur.role);

  // Auto-sanación acotada: únicamente cuando el usuario no tiene ningún vínculo en UserRole
  // y su initialRole apunta a un rol administrativo ordinario explícito (nunca Master ni roles reservados/patrimoniales).
  const initialRoleTrimmed = user.initialRole?.trim() ?? "";
  const normalizedInitialRole = normalizeRoleLabel(initialRoleTrimmed);
  if (
    user.userType !== "ADMIN" &&
    user._count.userRoles === 0 &&
    initialRoleTrimmed !== "" &&
    !FORBIDDEN_AUTO_SYNC_ROLE_NAMES.has(normalizedInitialRole)
  ) {
    const fallbackRole = await prisma.role.findFirst({
      where: {
        condominiumId: user.condominiumId,
        name: { equals: initialRoleTrimmed, mode: "insensitive" },
        isActive: true,
        legacyIdGral: 0,
        NOT: [
          { name: { equals: "Master", mode: "insensitive" } },
          { name: { equals: "Solo Minisitio", mode: "insensitive" } },
        ],
        permissions: {
          some: {
            isActive: true,
            canRead: true,
            module: { isActive: true },
          },
        },
      },
      select: {
        id: true,
        name: true,
        condominiumId: true,
        isActive: true,
        legacyIdGral: true,
        permissions: {
          where: { isActive: true },
          select: {
            moduleId: true,
            canRead: true,
            canCreate: true,
            canUpdate: true,
            canDelete: true,
            isActive: true,
          },
        },
      },
    });

    if (fallbackRole) {
      roles = [fallbackRole];
      prisma.userRole
        .upsert({
          where: { userId_roleId: { userId, roleId: fallbackRole.id } },
          create: { userId, roleId: fallbackRole.id },
          update: {},
        })
        .catch((err) => console.error("[resolveUserAuthorization] Error auto-linking role:", err));
    }
  }

  const activePackage = user.condominium?.package?.isActive ? user.condominium.package : null;
  const packageContext: PackageContext = {
    packageCode: activePackage?.code ?? null,
    packageName: activePackage?.name ?? null,
    packageRank: activePackage?.rank ?? null,
    packageEnforcementEnabled: Boolean(user.condominium?.packageEnforcementEnabled ?? false),
  };

  return evaluateUserAuthorization({
    userId,
    condominiumId: effectiveCondominiumId,
    isUserActive: true,
    userType: user.userType,
    packageContext,
    roles,
    catalogModules,
  });
}

/**
 * Calcula los permisos efectivos de un usuario combinando capa comercial, capa operativa
 * y excepciones autorizadas mediante el motor centralizado (`resolveUserAuthorization`).
 */
export async function getPermissionsForUser(
  userId: string,
  condominiumId?: string,
): Promise<UserPermissions> {
  const resolution = await resolveUserAuthorization(userId, condominiumId);
  return resolution.effectivePermissions;
}

/** Resolución completa memorizada por petición para el usuario con sesión activa. */
export const getUserAuthorization = cache(
  async (): Promise<UserAuthorizationResolution | null> => {
    try {
      const session = await readAdminSession();
      if (!session) return null;
      return await resolveUserAuthorization(session.userId);
    } catch (error) {
      console.error("[getUserAuthorization] Error resolviendo autorización:", error);
      return null;
    }
  },
);

/** Permisos del usuario con sesión activa en esta petición (vacío si no hay sesión). */
export const getUserPermissions = cache(async (): Promise<UserPermissions> => {
  try {
    const resolution = await getUserAuthorization();
    return resolution?.effectivePermissions ?? {};
  } catch (error) {
    console.error("[getUserPermissions] Error leyendo permisos:", error);
    return {};
  }
});
