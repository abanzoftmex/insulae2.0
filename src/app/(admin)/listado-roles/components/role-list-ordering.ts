import {
  getRoleVisualCategory,
  normalizeRoleIdentityName,
} from "@/modules/role/domain/role-protection";

export interface PinnedMasterCandidate {
  id: string;
  name: string;
  legacyIdGral?: number | null;
}

/**
 * Identifica inequívocamente el rol administrativo `Master`:
 * categoría visual `ADMINISTRATIVO` (`legacyIdGral === 0` y no reservado de minisitio)
 * y nombre normalizado igual a `"master"`.
 */
export function isPinnedMasterRole(role: {
  name?: string | null;
  legacyIdGral?: number | null;
}): boolean {
  return (
    getRoleVisualCategory(role) === "ADMINISTRATIVO" &&
    normalizeRoleIdentityName(role.name) === "master"
  );
}

/**
 * Fija el rol administrativo `Master` en la primera posición (orden exclusivamente de presentación).
 * - Conserva exactamente el orden relativo del resto de los roles.
 * - No muta el arreglo original ni duplica elementos.
 * - Si `Master` no está presente en los resultados, devuelve el orden intacto.
 */
export function pinMasterRoleFirst<T extends PinnedMasterCandidate>(
  roles: readonly T[],
): T[] {
  const pinned: T[] = [];
  const rest: T[] = [];
  const seen = new Set<string>();

  for (const role of roles) {
    if (seen.has(role.id)) continue;
    seen.add(role.id);
    if (isPinnedMasterRole(role)) {
      pinned.push(role);
    } else {
      rest.push(role);
    }
  }

  return [...pinned, ...rest];
}
