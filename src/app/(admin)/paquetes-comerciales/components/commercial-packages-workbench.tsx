"use client";

import { Fragment, useMemo, useState } from "react";
import { CheckCircle2, Clock, Layers, Search } from "lucide-react";
import {
  type CommercialPackagesCatalogView,
  type PackageModuleEntry,
  type PackageSectionBlock,
} from "@/shared/application/auth/commercial-packages-catalog";
import {
  NO_PERMISSION_ROWS,
  getPackageTierBadgeClass,
  type NoPermissionRow,
} from "@/shared/application/auth/module-catalog-presentation";

interface CommercialPackagesWorkbenchProps {
  catalog: CommercialPackagesCatalogView;
  condominiumName: string;
  assignedPackageName: string | null;
  packageEnforcementEnabled: boolean;
}

type WorkbenchTab = "ALL" | "COMPARE";

function getMatchingNoPermissionRows(
  section: string,
  position: "start" | "end",
  query: string,
): NoPermissionRow[] {
  const rows = (NO_PERMISSION_ROWS[section] ?? []).filter((r) => r.position === position);
  const q = query.trim().toLowerCase();
  if (!q) return [...rows];
  return rows.filter(
    (r) =>
      r.label.toLowerCase().includes(q) ||
      r.note.toLowerCase().includes(q) ||
      section.toLowerCase().includes(q),
  );
}

function filterSections(
  sections: PackageSectionBlock[],
  query: string,
): PackageSectionBlock[] {
  const q = query.trim().toLowerCase();
  const filtered: PackageSectionBlock[] = [];

  for (const sec of sections) {
    const groups = sec.groups
      .map((grp) => {
        const items = grp.items.filter((entry) => {
          if (!q) return true;
          return (
            entry.module.displayName.toLowerCase().includes(q) ||
            sec.section.toLowerCase().includes(q) ||
            (grp.groupName?.toLowerCase().includes(q) ?? false)
          );
        });
        return { ...grp, items };
      })
      .filter((grp) => grp.items.length > 0);

    if (groups.length > 0) {
      const flat = groups.flatMap((g) => g.items);
      const operationalCount = flat.filter((i) => i.module.isImplemented).length;
      filtered.push({
        section: sec.section,
        groups,
        totalCount: flat.length,
        operationalCount,
        futureCount: flat.length - operationalCount,
      });
    }
  }

  return filtered;
}

function renderStatusPill(entry: PackageModuleEntry) {
  if (!entry.module.isImplemented) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600">
        <Clock className="h-3 w-3 text-slate-500" />
        Próximamente
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700">
      <CheckCircle2 className="h-3 w-3 text-emerald-600" />
      Operativo
    </span>
  );
}

export function CommercialPackagesWorkbench({
  catalog,
}: CommercialPackagesWorkbenchProps) {
  const [activeTab, setActiveTab] = useState<WorkbenchTab>("ALL");
  const [search, setSearch] = useState("");

  const activeSections = useMemo(
    () => filterSections(catalog.allCommercialSections, search),
    [catalog.allCommercialSections, search],
  );

  const headerTitle =
    activeTab === "COMPARE"
      ? "Comparativa Integral de Paquetes Comerciales"
      : "Todos los Módulos del Catálogo Comercial";

  const colSpan = activeTab === "COMPARE" ? 8 : 3;

  return (
    <div className="space-y-4">
      {/* Barra compacta de vistas + buscador */}
      <div className="rounded-card border border-line/50 bg-white p-3.5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-line/60 bg-canvas/70 p-1"
          role="tablist"
          aria-label="Seleccionar vista de paquetes comerciales"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "ALL"}
            onClick={() => setActiveTab("ALL")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === "ALL"
                ? "bg-brand text-white shadow-2xs"
                : "text-ink-soft hover:text-brand"
            }`}
          >
            Todos
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "COMPARE"}
            onClick={() => setActiveTab("COMPARE")}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === "COMPARE"
                ? "bg-brand text-white shadow-2xs"
                : "text-ink-soft hover:text-brand"
            }`}
          >
            Comparativa
          </button>
        </div>

        <div className="relative flex-1 lg:max-w-xs">
          <Search className="w-4 h-4 text-ink-soft absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar módulo, sección o grupo..."
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-line bg-canvas/40 text-xs text-ink placeholder:text-ink-soft/70 focus:outline-none focus:border-brand"
          />
        </div>
      </div>

      {/* Tabla principal agrupada por secciones oficiales */}
      <div className="overflow-hidden rounded-card border border-line/50 bg-white shadow-sm">
        <div className="px-4 py-3 border-b border-brand/40 bg-brand text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#d0b685]" />
            <p className="text-[11px] font-extrabold uppercase tracking-widest">
              {headerTitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold">
            <span className="rounded-full bg-white/15 px-2.5 py-1">
              {catalog.operationalCatalogModules} operativos
              {catalog.futureCatalogModules > 0
                ? ` · ${catalog.futureCatalogModules} próximos`
                : ""}
            </span>
          </div>
        </div>

        {activeSections.length === 0 ? (
          <div className="p-10 text-center text-xs text-ink-soft">
            No se encontraron módulos que coincidan con la búsqueda.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-canvas/80 border-b border-line/60 text-[10px] font-extrabold uppercase tracking-widest text-ink-soft">
                  <th className="px-4 py-2.5">Módulo</th>
                  {activeTab === "COMPARE" ? (
                    <>
                      <th className="px-2.5 py-2.5 text-center w-20">Básico</th>
                      <th className="px-2.5 py-2.5 text-center w-20">Pro</th>
                      <th className="px-2.5 py-2.5 text-center w-24">Premium</th>
                      <th className="px-2.5 py-2.5 text-center w-28">Control de accesos</th>
                      <th className="px-2.5 py-2.5 text-center w-20">Forum</th>
                      <th className="px-3 py-2.5 text-center w-36">Paquete</th>
                      <th className="px-4 py-2.5 text-right w-40">Disponibilidad</th>
                    </>
                  ) : (
                    <>
                      <th className="px-3 py-2.5 text-center w-36">Paquete</th>
                      <th className="px-4 py-2.5 text-right w-40">Disponibilidad</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-line/40">
                {activeSections.map((sec) => {
                  const infoStart = getMatchingNoPermissionRows(
                    sec.section,
                    "start",
                    search,
                  );
                  const infoEnd = getMatchingNoPermissionRows(
                    sec.section,
                    "end",
                    search,
                  );

                  const renderNoPermissionRow = (row: NoPermissionRow) => (
                    <tr key={row.key} className="bg-canvas/25">
                      <td className="py-2.5 pr-4 pl-5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-ink-soft">{row.label}</span>
                          <span className="inline-flex items-center rounded-full border border-line bg-white px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-ink-soft">
                            Sin permiso
                          </span>
                        </div>
                      </td>
                      {activeTab === "COMPARE" ? (
                        <>
                          <td className="px-2.5 py-2.5 text-center text-ink-soft/50 text-[10px] font-semibold">
                            {row.packageLabel ? "Base" : "—"}
                          </td>
                          <td className="px-2.5 py-2.5 text-center text-ink-soft/50 text-[10px] font-semibold">
                            {row.packageLabel ? "Base" : "—"}
                          </td>
                          <td className="px-2.5 py-2.5 text-center text-ink-soft/50 text-[10px] font-semibold">
                            {row.packageLabel ? "Base" : "—"}
                          </td>
                          <td className="px-2.5 py-2.5 text-center text-slate-300">—</td>
                          <td className="px-2.5 py-2.5 text-center text-slate-300">—</td>
                          <td className="px-3 py-2.5 text-center">
                            {row.packageLabel ? (
                              <span
                                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${getPackageTierBadgeClass("BASIC")}`}
                              >
                                {row.packageLabel}
                              </span>
                            ) : (
                              <span className="text-ink-soft/40">—</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <span className="inline-flex items-center rounded-full border border-line bg-canvas px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-ink-soft">
                              {row.note}
                            </span>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-3 py-2.5 text-center">
                            {row.packageLabel ? (
                              <span
                                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${getPackageTierBadgeClass("BASIC")}`}
                              >
                                {row.packageLabel}
                              </span>
                            ) : (
                              <span className="text-ink-soft/40">—</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <span className="inline-flex items-center rounded-full border border-line bg-canvas px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-ink-soft">
                              {row.note}
                            </span>
                          </td>
                        </>
                      )}
                    </tr>
                  );

                  return (
                    <Fragment key={sec.section}>
                      <tr className="bg-[#304854]/95 text-white">
                        <td
                          colSpan={colSpan}
                          className="px-4 py-2 text-[10px] font-extrabold uppercase tracking-widest"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span>● {sec.section}</span>
                            <span className="text-white/75 font-semibold">
                              {sec.operationalCount} operativos
                              {sec.futureCount > 0 ? ` · ${sec.futureCount} próximos` : ""}
                            </span>
                          </div>
                        </td>
                      </tr>

                      {infoStart.map(renderNoPermissionRow)}

                      {sec.groups.map((grp, gIdx) => (
                        <Fragment key={`${sec.section}-${grp.groupName ?? "root"}-${gIdx}`}>
                          {grp.groupName && (
                            <tr className="bg-canvas/50 border-t border-line/40">
                              <td
                                colSpan={colSpan}
                                className="px-5 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-brand/90"
                              >
                                {grp.groupName}
                              </td>
                            </tr>
                          )}

                          {grp.items.map((entry) => {
                            const mod = entry.module;
                            const isFuture = !mod.isImplemented;
                            const isCumulative = mod.packageKind === "CUMULATIVE";
                            const inBasic =
                              isCumulative && mod.cumulativeRank !== null && mod.cumulativeRank <= 1;
                            const inPro =
                              isCumulative && mod.cumulativeRank !== null && mod.cumulativeRank <= 2;
                            const inPremium =
                              isCumulative && mod.cumulativeRank !== null && mod.cumulativeRank <= 3;
                            const inControlAccesos = mod.tierCode === "CONTROL_ACCESOS";
                            const inForum = mod.tierCode === "FORUM";

                            return (
                              <tr
                                key={mod.id}
                                className={
                                  isFuture
                                    ? "bg-slate-50/70 text-ink-soft"
                                    : "hover:bg-canvas/30 transition-colors"
                                }
                              >
                                <td className={`py-2.5 pr-4 ${grp.groupName ? "pl-8" : "pl-5"}`}>
                                  <span
                                    className={`font-bold ${isFuture ? "text-slate-600" : "text-ink"}`}
                                  >
                                    {mod.displayName}
                                  </span>
                                </td>

                                {activeTab === "COMPARE" ? (
                                  <>
                                    <td className="px-2.5 py-2.5 text-center">
                                      {inBasic ? (
                                        <CheckCircle2
                                          className={`w-4 h-4 mx-auto ${isFuture ? "text-slate-400" : "text-emerald-600"}`}
                                        />
                                      ) : (
                                        <span className="text-slate-300">—</span>
                                      )}
                                    </td>
                                    <td className="px-2.5 py-2.5 text-center">
                                      {inPro ? (
                                        <CheckCircle2
                                          className={`w-4 h-4 mx-auto ${isFuture ? "text-slate-400" : "text-sky-600"}`}
                                        />
                                      ) : (
                                        <span className="text-slate-300">—</span>
                                      )}
                                    </td>
                                    <td className="px-2.5 py-2.5 text-center">
                                      {inPremium ? (
                                        <CheckCircle2
                                          className={`w-4 h-4 mx-auto ${isFuture ? "text-slate-400" : "text-violet-600"}`}
                                        />
                                      ) : (
                                        <span className="text-slate-300">—</span>
                                      )}
                                    </td>
                                    <td className="px-2.5 py-2.5 text-center">
                                      {inControlAccesos ? (
                                        <CheckCircle2
                                          className={`w-4 h-4 mx-auto ${isFuture ? "text-slate-400" : "text-amber-800"}`}
                                        />
                                      ) : (
                                        <span className="text-slate-300">—</span>
                                      )}
                                    </td>
                                    <td className="px-2.5 py-2.5 text-center">
                                      {inForum ? (
                                        <CheckCircle2
                                          className={`w-4 h-4 mx-auto ${isFuture ? "text-slate-400" : "text-pink-700"}`}
                                        />
                                      ) : (
                                        <span className="text-slate-300">—</span>
                                      )}
                                    </td>
                                    <td className="px-3 py-2.5 text-center">
                                      <span
                                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold whitespace-nowrap ${getPackageTierBadgeClass(mod.tierCode)}`}
                                      >
                                        {mod.tierLabel}
                                      </span>
                                    </td>
                                    <td className="px-4 py-2.5 text-right">{renderStatusPill(entry)}</td>
                                  </>
                                ) : (
                                  <>
                                    <td className="px-3 py-2.5 text-center">
                                      <span
                                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold whitespace-nowrap ${getPackageTierBadgeClass(mod.tierCode)}`}
                                      >
                                        {mod.tierLabel}
                                      </span>
                                    </td>
                                    <td className="px-4 py-2.5 text-right">{renderStatusPill(entry)}</td>
                                  </>
                                )}
                              </tr>
                            );
                          })}
                        </Fragment>
                      ))}

                      {infoEnd.map(renderNoPermissionRow)}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
