"use client";

import { Fragment, useMemo } from "react";
import type { ModuleCatalog } from "@/modules/role/domain/role.types";
import { useAuthorizationContext } from "@/components/providers/permissions-provider";
import {
  MASTER_RESTRICTED_CONVOCATORIA_CODES,
  MASTER_RESTRICTED_CONVOCATORIA_NAMES,
  normalizeAuthRoleName,
} from "@/shared/application/auth/authorization-engine";
import {
  NO_PERMISSION_ROWS,
  OFFICIAL_PACKAGE_SECTIONS,
  getModuleDisplayName,
  getModuleLegacyLabel,
  getPackageTierBadgeClass,
  partitionCatalogModules,
  resolveModulePackageTier,
} from "@/shared/application/auth/module-catalog-presentation";

export type RolePermissionStateMap = Record<
  string,
  {
    canRead: boolean;
    canCreate: boolean;
    canUpdate: boolean;
    canDelete: boolean;
  }
>;

interface RolePermissionsMatrixProps {
  roleName: string;
  modules: ModuleCatalog[];
  permissions: RolePermissionStateMap;
  canUpdate: boolean;
  summary: {
    totalGranted: number;
    maxPermissions: number;
    modulesWithAccess: number;
    totalModules: number;
    readCount: number;
    createCount: number;
    updateCount: number;
    deleteCount: number;
  };
  onPermissionChange: (moduleId: string, field: "canRead" | "canCreate" | "canUpdate" | "canDelete", value: boolean) => void;
}

export function RolePermissionsMatrix({
  roleName,
  modules,
  permissions,
  canUpdate,
  summary,
  onPermissionChange,
}: RolePermissionsMatrixProps) {
  const authorization = useAuthorizationContext();
  const isMasterRole = normalizeAuthRoleName(roleName) === "master";

  const catalogPartition = useMemo(() => partitionCatalogModules(modules), [modules]);

  const sections = useMemo(() => {
    const bySection = new Map<string, ModuleCatalog[]>();
    const ungrouped: ModuleCatalog[] = [];

    for (const mod of catalogPartition.activeCatalog) {
      if (mod.section && (OFFICIAL_PACKAGE_SECTIONS as readonly string[]).includes(mod.section)) {
        const list = bySection.get(mod.section) ?? [];
        list.push(mod);
        bySection.set(mod.section, list);
      } else {
        ungrouped.push(mod);
      }
    }

    const ordered: Array<{ title: string; items: ModuleCatalog[] }> = [];
    for (const sec of OFFICIAL_PACKAGE_SECTIONS) {
      const items = (bySection.get(sec) ?? []).sort(
        (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name, "es"),
      );
      if (items.length > 0 || NO_PERMISSION_ROWS[sec]?.length) {
        ordered.push({ title: sec, items });
      }
    }
    if (ungrouped.length > 0) {
      ordered.push({
        title: "OTROS MÓDULOS",
        items: ungrouped.sort((a, b) => a.name.localeCompare(b.name, "es")),
      });
    }
    return ordered;
  }, [catalogPartition.activeCatalog]);

  const packageSummaryLabel = authorization?.packageContext?.packageName
    ? `Paquete actual: ${authorization.packageContext.packageName}`
    : "Paquete comercial: Sin restricción activa";

  return (
    <div className="overflow-hidden rounded-card border border-line/40 bg-white shadow-sm">
      <div className="px-4 py-3 border-b border-brand/40 bg-brand rounded-t-card flex flex-wrap items-center justify-between gap-2">
        <p className="text-[10px] font-bold uppercase tracking-widest text-white">
          Permisos por Módulo
        </p>
        <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold text-white/90">
          <span className="rounded-full bg-white/15 px-2.5 py-1">
            {summary.totalGranted} / {summary.maxPermissions} permisos CRUD
          </span>
          <span className="rounded-full bg-white/10 px-2.5 py-1">
            {summary.modulesWithAccess} / {summary.totalModules} módulos operativos · Leer {summary.readCount} · Crear {summary.createCount} · Editar {summary.updateCount} · Eliminar {summary.deleteCount}
          </span>
          {catalogPartition.futureModules.length > 0 && (
            <span className="rounded-full bg-amber-400/20 text-amber-100 px-2.5 py-1">
              {catalogPartition.activeCatalog.length} en catálogo ({catalogPartition.futureModules.length} próximos)
            </span>
          )}
        </div>
      </div>

      {/* Leyenda comercial y de estado */}
      <div className="px-4 py-2 bg-canvas/60 border-b border-line/40 flex flex-wrap items-center justify-between gap-2 text-[10px]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold uppercase tracking-wider text-ink-soft">Paquetes:</span>
          <span className={`inline-flex items-center rounded-full border px-2 py-0.5 font-bold ${getPackageTierBadgeClass("BASIC")}`}>
            Básico
          </span>
          <span className={`inline-flex items-center rounded-full border px-2 py-0.5 font-bold ${getPackageTierBadgeClass("PRO")}`}>
            Pro
          </span>
          <span className={`inline-flex items-center rounded-full border px-2 py-0.5 font-bold ${getPackageTierBadgeClass("PREMIUM")}`}>
            Premium
          </span>
          <span className={`inline-flex items-center rounded-full border px-2 py-0.5 font-bold ${getPackageTierBadgeClass("GLOBAL")}`}>
            Global
          </span>
        </div>
        <div className="flex items-center gap-2 text-ink-soft font-semibold">
          <span>{packageSummaryLabel}</span>
          {authorization?.packageContext && !authorization.packageContext.packageEnforcementEnabled && (
            <span className="rounded-full border border-line bg-white px-2 py-0.5 text-[9px] uppercase tracking-wider">
              Modo diagnóstico
            </span>
          )}
        </div>
      </div>

      <div className="max-h-[540px] overflow-auto">
        <table className="w-full text-left border-separate border-spacing-0">
          <thead className="sticky top-0 z-30">
            <tr className="bg-canvas/95 backdrop-blur-sm border-b border-line">
              <th className="px-4 py-3 text-[10px] font-bold uppercase tracking-widest text-brand">
                Módulo
              </th>
              <th className="px-3 py-3 text-[10px] font-bold uppercase tracking-widest text-ink-soft/70 text-center">
                Paquete
              </th>
              <th className="px-3 py-3 text-[10px] font-bold uppercase tracking-widest text-ink-soft/60 text-center">
                Leer
              </th>
              <th className="px-3 py-3 text-[10px] font-bold uppercase tracking-widest text-ink-soft/60 text-center">
                Crear
              </th>
              <th className="px-3 py-3 text-[10px] font-bold uppercase tracking-widest text-ink-soft/60 text-center">
                Editar
              </th>
              <th className="px-3 py-3 text-[10px] font-bold uppercase tracking-widest text-ink-soft/60 text-center">
                Eliminar
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line/30">
            {sections.map((section) => {
              const infoStart = (NO_PERMISSION_ROWS[section.title] ?? []).filter(
                (r) => r.position === "start",
              );
              const infoEnd = (NO_PERMISSION_ROWS[section.title] ?? []).filter(
                (r) => r.position === "end",
              );

              let lastGroup: string | null = null;

              return (
                <Fragment key={section.title}>
                  <tr className="bg-[#243741] text-white">
                    <td
                      colSpan={6}
                      className="px-4 py-2 text-[10px] font-extrabold uppercase tracking-[0.14em]"
                    >
                      {section.title}
                    </td>
                  </tr>

                  {infoStart.map((row) => (
                    <tr key={row.key} className="bg-canvas/20">
                      <td className="px-4 py-2.5">
                        <div className="text-[11px] font-semibold text-ink-soft">{row.label}</div>
                        <div className="text-[10px] text-ink-soft/70">{row.note}</div>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        {row.packageLabel ? (
                          <span className="inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold bg-emerald-50 text-emerald-700 border-emerald-200">
                            {row.packageLabel}
                          </span>
                        ) : (
                          <span className="text-ink-soft/40">—</span>
                        )}
                      </td>
                      <td colSpan={4} className="px-3 py-2.5 text-center text-[11px] text-ink-soft/40">
                        —
                      </td>
                    </tr>
                  ))}

                  {section.items.map((mod) => {
                    const showGroupHeader = Boolean(mod.groupName && mod.groupName !== lastGroup);
                    lastGroup = mod.groupName ?? null;

                    const isFuture = mod.isImplemented === false;
                    const pkgBadge = resolveModulePackageTier(mod);
                    const comm = authorization?.commercialAvailability?.[mod.name];
                    const isOutOfPackage = Boolean(
                      authorization?.packageContext?.packageEnforcementEnabled &&
                        comm &&
                        !comm.isCommerciallyAvailable &&
                        comm.reason === "OUT_OF_PACKAGE",
                    );

                    const isMasterRestrictedUpdate =
                      isMasterRole &&
                      (MASTER_RESTRICTED_CONVOCATORIA_NAMES.has(mod.name) ||
                        (mod.code ? MASTER_RESTRICTED_CONVOCATORIA_CODES.has(mod.code) : false));

                    const baseDisabled = !canUpdate || isFuture || isOutOfPackage;
                    const label = getModuleDisplayName(mod);
                    const legacyLabel = getModuleLegacyLabel(mod);
                    const perm = permissions[mod.id];

                    return (
                      <Fragment key={mod.id}>
                        {showGroupHeader && (
                          <tr className="bg-canvas/50">
                            <td
                              colSpan={6}
                              className="px-4 py-1.5 text-[10.5px] font-extrabold text-brand tracking-wide"
                            >
                              {mod.groupName}
                            </td>
                          </tr>
                        )}
                        <tr
                          className={
                            isFuture
                              ? "bg-canvas/15 opacity-75"
                              : "hover:bg-canvas/30 transition-colors"
                          }
                        >
                          <td className={`py-2.5 pr-4 ${mod.groupName ? "pl-8" : "pl-4"}`}>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[11px] font-bold text-ink">{label}</span>
                              {isFuture && (
                                <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-amber-700">
                                  Próximamente
                                </span>
                              )}
                              {isOutOfPackage && (
                                <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-slate-600">
                                  Fuera de paquete
                                </span>
                              )}
                            </div>
                            {legacyLabel && (
                              <div className="text-[10px] text-ink-soft/70">
                                {legacyLabel}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${pkgBadge.badgeClassName}`}
                            >
                              {pkgBadge.tierLabel}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <input
                              type="checkbox"
                              disabled={baseDisabled}
                              checked={isFuture ? false : Boolean(perm?.canRead)}
                              onChange={(e) => onPermissionChange(mod.id, "canRead", e.target.checked)}
                              className="w-4 h-4 rounded border-line text-brand focus:ring-brand disabled:opacity-40 disabled:cursor-not-allowed"
                            />
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <input
                              type="checkbox"
                              disabled={baseDisabled}
                              checked={isFuture ? false : Boolean(perm?.canCreate)}
                              onChange={(e) => onPermissionChange(mod.id, "canCreate", e.target.checked)}
                              className="w-4 h-4 rounded border-line text-brand focus:ring-brand disabled:opacity-40 disabled:cursor-not-allowed"
                            />
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <input
                              type="checkbox"
                              disabled={baseDisabled || isMasterRestrictedUpdate}
                              title={
                                isMasterRestrictedUpdate
                                  ? "El rol Master no puede editar Convocatorias, Asambleas ni Reuniones de trabajo."
                                  : undefined
                              }
                              checked={
                                isFuture || isMasterRestrictedUpdate ? false : Boolean(perm?.canUpdate)
                              }
                              onChange={(e) => onPermissionChange(mod.id, "canUpdate", e.target.checked)}
                              className="w-4 h-4 rounded border-line text-brand focus:ring-brand disabled:opacity-40 disabled:cursor-not-allowed"
                            />
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <input
                              type="checkbox"
                              disabled={baseDisabled}
                              checked={isFuture ? false : Boolean(perm?.canDelete)}
                              onChange={(e) => onPermissionChange(mod.id, "canDelete", e.target.checked)}
                              className="w-4 h-4 rounded border-line text-brand focus:ring-brand disabled:opacity-40 disabled:cursor-not-allowed"
                            />
                          </td>
                        </tr>
                      </Fragment>
                    );
                  })}

                  {infoEnd.map((row) => (
                    <tr key={row.key} className="bg-canvas/20">
                      <td className="px-4 py-2.5">
                        <div className="text-[11px] font-semibold text-ink-soft">{row.label}</div>
                        <div className="text-[10px] text-ink-soft/70">{row.note}</div>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        {row.packageLabel ? (
                          <span className="inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold bg-emerald-50 text-emerald-700 border-emerald-200">
                            {row.packageLabel}
                          </span>
                        ) : (
                          <span className="text-ink-soft/40">—</span>
                        )}
                      </td>
                      <td colSpan={4} className="px-3 py-2.5 text-center text-[11px] text-ink-soft/40">
                        —
                      </td>
                    </tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
