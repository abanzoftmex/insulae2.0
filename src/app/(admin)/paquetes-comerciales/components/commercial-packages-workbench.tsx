"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  Globe2,
  Layers,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  TableProperties,
} from "lucide-react";
import type {
  CommercialCatalogTab,
  CommercialPackagesCatalogView,
  PackageModuleEntry,
  PackageSectionBlock,
} from "@/shared/application/auth/commercial-packages-catalog";
import { COMMERCIAL_PACKAGE_DEFINITIONS } from "@/shared/application/auth/commercial-packages-catalog";
import {
  NO_PERMISSION_ROWS,
  getModuleLegacyLabel,
  getPackageTierBadgeClass,
  type NoPermissionRow,
} from "@/shared/application/auth/module-catalog-presentation";

interface CommercialPackagesWorkbenchProps {
  catalog: CommercialPackagesCatalogView;
  condominiumName: string;
  assignedPackageName: string | null;
  packageEnforcementEnabled: boolean;
}

type OriginFilter = "ALL" | "EXCLUSIVE" | "INHERITED" | "FUTURE";

function getMatchingNoPermissionRows(
  section: string,
  position: "start" | "end",
  activeTab: CommercialCatalogTab,
  originFilter: OriginFilter,
  query: string,
): NoPermissionRow[] {
  if (activeTab === "GLOBAL" || originFilter !== "ALL") return [];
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
  originFilter: OriginFilter,
): PackageSectionBlock[] {
  const q = query.trim().toLowerCase();
  const filtered: PackageSectionBlock[] = [];

  for (const sec of sections) {
    const groups = sec.groups
      .map((grp) => {
        const items = grp.items.filter((entry) => {
          if (originFilter === "EXCLUSIVE" && entry.origin !== "exclusive") return false;
          if (originFilter === "INHERITED" && entry.origin !== "inherited") return false;
          if (originFilter === "FUTURE" && entry.module.isImplemented) return false;
          if (!q) return true;
          return (
            entry.module.displayName.toLowerCase().includes(q) ||
            entry.module.name.toLowerCase().includes(q) ||
            entry.module.code.toLowerCase().includes(q) ||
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
        No disponible · Próximamente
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
  condominiumName,
  assignedPackageName,
  packageEnforcementEnabled,
}: CommercialPackagesWorkbenchProps) {
  const [activeTab, setActiveTab] = useState<CommercialCatalogTab>("BASIC");
  const [search, setSearch] = useState("");
  const [originFilter, setOriginFilter] = useState<OriginFilter>("ALL");

  const activeSections = useMemo(() => {
    if (activeTab === "COMPARE") {
      return filterSections(catalog.allCommercialSections, search, originFilter === "FUTURE" ? "FUTURE" : "ALL");
    }
    if (activeTab === "GLOBAL") {
      return filterSections(catalog.globalModules.sections, search, originFilter === "FUTURE" ? "FUTURE" : "ALL");
    }
    return filterSections(catalog.packages[activeTab].sections, search, originFilter);
  }, [activeTab, catalog, search, originFilter]);

  const handleSelectTab = (next: CommercialCatalogTab) => {
    setActiveTab(next);
    setOriginFilter("ALL");
  };

  const activePackageSummary =
    activeTab === "BASIC" || activeTab === "PRO" || activeTab === "PREMIUM"
      ? catalog.packages[activeTab]
      : null;

  return (
    <div className="space-y-5">
      {/* Banner informativo de estado comercial y separación de responsabilidades */}
      <div className="rounded-card border border-line/60 bg-white p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-brand/10 text-brand flex items-center justify-center shrink-0 mt-0.5">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-extrabold uppercase tracking-wider text-brand">
              Catálogo Comercial Centralizado · {catalog.totalCatalogModules} módulos técnicos ({catalog.operationalCatalogModules} operativos · {catalog.futureCatalogModules} próximos)
            </p>
            <p className="text-xs text-ink-soft leading-relaxed">
              Los <strong>Paquetes Comerciales</strong> definen qué módulos están incluidos por nivel (acumulativo: Pro incluye Básico; Premium incluye Básico y Pro). Las acciones CRUD por rol se administran de forma independiente en{" "}
              <Link href="/listado-roles" className="font-bold text-brand underline underline-offset-2 hover:text-brand-accent">
                Permisos por Módulo
              </Link>.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-ink-soft">
            {condominiumName}: {assignedPackageName ?? "Sin paquete asignado"}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-800">
            <Lock className="w-3 h-3" />
            Enforcement: {packageEnforcementEnabled ? "Activo" : "Desactivado (Solo consulta)"}
          </span>
        </div>
      </div>

      {/* Selector principal de paquetes + Globales + Comparativa */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
        {COMMERCIAL_PACKAGE_DEFINITIONS.map((def) => {
          const summary = catalog.packages[def.code];
          const isSelected = activeTab === def.code;
          return (
            <button
              key={def.code}
              type="button"
              onClick={() => handleSelectTab(def.code)}
              className={`text-left rounded-card border p-4 transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                isSelected
                  ? "border-brand bg-brand text-white shadow-md ring-2 ring-brand/20"
                  : "border-line/70 bg-white text-ink hover:border-brand/50 hover:shadow-xs"
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
                      isSelected ? "bg-white/15 text-white border-white/30" : getPackageTierBadgeClass(def.code)
                    }`}
                  >
                    {def.name}
                  </span>
                  <span className={`text-[10px] font-bold uppercase tracking-wider ${isSelected ? "text-[#d0b685]" : "text-ink-soft"}`}>
                    Nivel {def.rank}
                  </span>
                </div>
                <p className={`text-[11px] font-bold ${isSelected ? "text-white" : "text-brand"}`}>
                  {def.cumulativeLabel}
                </p>
                <p className={`text-[11px] leading-snug ${isSelected ? "text-white/80" : "text-ink-soft"}`}>
                  {def.tagline}
                </p>
              </div>

              <div className={`pt-2 border-t flex items-center justify-between text-[10px] font-bold ${isSelected ? "border-white/15 text-white/90" : "border-line/50 text-ink-soft"}`}>
                <span>{summary.operationalIncluded} operativos</span>
                {summary.futureIncluded > 0 && (
                  <span className="opacity-80">+{summary.futureIncluded} próximos</span>
                )}
              </div>
            </button>
          );
        })}

        {/* Categoría independiente: Globales */}
        <button
          type="button"
          onClick={() => handleSelectTab("GLOBAL")}
          className={`text-left rounded-card border p-4 transition-all cursor-pointer flex flex-col justify-between gap-3 ${
            activeTab === "GLOBAL"
              ? "border-amber-600 bg-amber-950 text-white shadow-md ring-2 ring-amber-500/20"
              : "border-amber-200/80 bg-amber-50/40 text-ink hover:border-amber-400 hover:shadow-xs"
          }`}
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
                  activeTab === "GLOBAL" ? "bg-white/15 text-white border-white/30" : getPackageTierBadgeClass("GLOBAL")
                }`}
              >
                <Globe2 className="w-3 h-3" />
                Globales
              </span>
              <span className={`text-[10px] font-bold uppercase tracking-wider ${activeTab === "GLOBAL" ? "text-amber-300" : "text-amber-800"}`}>
                Sin paquete
              </span>
            </div>
            <p className={`text-[11px] font-bold ${activeTab === "GLOBAL" ? "text-white" : "text-amber-900"}`}>
              Disponibles globalmente
            </p>
            <p className={`text-[11px] leading-snug ${activeTab === "GLOBAL" ? "text-white/80" : "text-amber-900/75"}`}>
              Módulos transversales y legacy fuera de restricciones de paquete comercial.
            </p>
          </div>
          <div className={`pt-2 border-t flex items-center justify-between text-[10px] font-bold ${activeTab === "GLOBAL" ? "border-white/15 text-white/90" : "border-amber-200 text-amber-900"}`}>
            <span>{catalog.globalModules.operational} operativos</span>
            <span>Independientes</span>
          </div>
        </button>

        {/* Vista comparativa */}
        <button
          type="button"
          onClick={() => handleSelectTab("COMPARE")}
          className={`text-left rounded-card border p-4 transition-all cursor-pointer flex flex-col justify-between gap-3 ${
            activeTab === "COMPARE"
              ? "border-brand bg-brand text-white shadow-md ring-2 ring-brand/20"
              : "border-line/70 bg-white text-ink hover:border-brand/50 hover:shadow-xs"
          }`}
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${
                  activeTab === "COMPARE" ? "bg-white/15 text-white border-white/30" : "bg-slate-100 text-slate-700 border-slate-200"
                }`}
              >
                <TableProperties className="w-3 h-3" />
                Comparativa
              </span>
            </div>
            <p className={`text-[11px] font-bold ${activeTab === "COMPARE" ? "text-white" : "text-brand"}`}>
              Matriz completa de paquetes
            </p>
            <p className={`text-[11px] leading-snug ${activeTab === "COMPARE" ? "text-white/80" : "text-ink-soft"}`}>
              Compara Básico, Pro, Premium y Globales en una sola tabla por sección.
            </p>
          </div>
          <div className={`pt-2 border-t flex items-center justify-between text-[10px] font-bold ${activeTab === "COMPARE" ? "border-white/15 text-white/90" : "border-line/50 text-ink-soft"}`}>
            <span>{catalog.totalCatalogModules} módulos</span>
            <span>7 secciones</span>
          </div>
        </button>
      </div>

      {/* Barra de búsqueda y filtros de procedencia */}
      <div className="rounded-card border border-line/50 bg-white p-3.5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-ink-soft absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar módulo, sección, grupo o código técnico..."
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-line bg-canvas/40 text-xs text-ink placeholder:text-ink-soft/70 focus:outline-none focus:border-brand"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {activePackageSummary && activePackageSummary.definition.rank > 1 && (
            <>
              {(
                [
                  { id: "ALL", label: `Todos (${activePackageSummary.totalIncluded})` },
                  { id: "EXCLUSIVE", label: `Exclusivos ${activePackageSummary.definition.name} (${activePackageSummary.exclusiveTotal})` },
                  { id: "INHERITED", label: `Heredados (${activePackageSummary.inheritedTotal})` },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setOriginFilter(pill.id)}
                  className={`px-3 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                    originFilter === pill.id
                      ? "bg-brand text-white"
                      : "bg-canvas text-ink-soft hover:text-brand border border-line/60"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </>
          )}
          {activeTab !== "GLOBAL" && (
            <button
              type="button"
              onClick={() => setOriginFilter(originFilter === "FUTURE" ? "ALL" : "FUTURE")}
              className={`px-3 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                originFilter === "FUTURE"
                  ? "bg-slate-700 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200"
              }`}
            >
              Solo próximos (no disponibles)
            </button>
          )}
        </div>
      </div>

      {/* Tabla principal agrupada por secciones oficiales */}
      <div className="overflow-hidden rounded-card border border-line/50 bg-white shadow-sm">
        <div className="px-4 py-3 border-b border-brand/40 bg-brand text-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#d0b685]" />
            <p className="text-[11px] font-extrabold uppercase tracking-widest">
              {activeTab === "COMPARE"
                ? "Comparativa Integral de Paquetes Comerciales"
                : activeTab === "GLOBAL"
                  ? "Módulos Globales (Disponibles independientemente del paquete)"
                  : `Paquete ${catalog.packages[activeTab].definition.name} · ${catalog.packages[activeTab].definition.cumulativeLabel}`}
            </p>
          </div>
          {activePackageSummary && (
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold">
              <span className="rounded-full bg-white/15 px-2.5 py-1">
                {activePackageSummary.operationalIncluded} operativos
              </span>
              {activePackageSummary.definition.rank > 1 && (
                <span className="rounded-full bg-white/10 px-2.5 py-1">
                  {activePackageSummary.exclusiveTotal} exclusivos · {activePackageSummary.inheritedTotal} heredados
                </span>
              )}
              {activePackageSummary.futureIncluded > 0 && (
                <span className="rounded-full bg-amber-400/20 text-amber-100 px-2.5 py-1">
                  {activePackageSummary.futureIncluded} próximos (no disponibles)
                </span>
              )}
            </div>
          )}
        </div>

        {activeSections.length === 0 ? (
          <div className="p-10 text-center text-xs text-ink-soft">
            No se encontraron módulos que coincidan con el filtro aplicado.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-canvas/80 border-b border-line/60 text-[10px] font-extrabold uppercase tracking-widest text-ink-soft">
                  <th className="px-4 py-2.5">Módulo (Sidebar / Catálogo)</th>
                  {activeTab === "COMPARE" ? (
                    <>
                      <th className="px-3 py-2.5 text-center w-24">Básico</th>
                      <th className="px-3 py-2.5 text-center w-24">Pro</th>
                      <th className="px-3 py-2.5 text-center w-24">Premium</th>
                      <th className="px-3 py-2.5 text-center w-28">Clasificación</th>
                      <th className="px-4 py-2.5 text-right w-52">Disponibilidad</th>
                    </>
                  ) : (
                    <>
                      <th className="px-3 py-2.5 text-center w-32">Nivel / Tipo</th>
                      <th className="px-3 py-2.5 text-center w-44">Procedencia</th>
                      <th className="px-4 py-2.5 text-right w-52">Disponibilidad</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-line/40">
                {activeSections.map((sec) => {
                  const infoStart = getMatchingNoPermissionRows(sec.section, "start", activeTab, originFilter, search);
                  const infoEnd = getMatchingNoPermissionRows(sec.section, "end", activeTab, originFilter, search);

                  const renderNoPermissionRow = (row: NoPermissionRow) => (
                    <tr key={row.key} className="bg-canvas/25">
                      <td className="py-2.5 pr-4 pl-5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-ink-soft">{row.label}</span>
                          <span className="inline-flex items-center rounded-full border border-line bg-white px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-ink-soft">
                            Sin permiso
                          </span>
                        </div>
                        <span className="text-[10px] text-ink-soft/75">
                          Acceso base de navegación · {row.note}
                        </span>
                      </td>
                      {activeTab === "COMPARE" ? (
                        <>
                          <td className="px-3 py-2.5 text-center text-ink-soft/50 text-[10px] font-semibold">
                            {row.packageLabel ? "Base" : "—"}
                          </td>
                          <td className="px-3 py-2.5 text-center text-ink-soft/50 text-[10px] font-semibold">
                            {row.packageLabel ? "Base" : "—"}
                          </td>
                          <td className="px-3 py-2.5 text-center text-ink-soft/50 text-[10px] font-semibold">
                            {row.packageLabel ? "Base" : "—"}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            {row.packageLabel ? (
                              <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${getPackageTierBadgeClass("BASIC")}`}>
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
                              <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${getPackageTierBadgeClass("BASIC")}`}>
                                {row.packageLabel}
                              </span>
                            ) : (
                              <span className="text-ink-soft/40">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <span className="text-[10px] font-semibold text-ink-soft">
                              Navegación base
                            </span>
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
                    {/* Encabezado de sección oficial */}
                    <tr className="bg-[#304854]/95 text-white">
                      <td
                        colSpan={activeTab === "COMPARE" ? 6 : 4}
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
                              colSpan={activeTab === "COMPARE" ? 6 : 4}
                              className="px-5 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-brand/90"
                            >
                              {grp.groupName}
                            </td>
                          </tr>
                        )}

                        {grp.items.map((entry) => {
                          const mod = entry.module;
                          const isFuture = !mod.isImplemented;
                          const inBasic = !mod.isGlobal && (mod.minPackageRank ?? 1) <= 1;
                          const inPro = !mod.isGlobal && (mod.minPackageRank ?? 1) <= 2;
                          const inPremium = !mod.isGlobal && (mod.minPackageRank ?? 1) <= 3;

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
                                <div className="flex flex-col gap-0.5">
                                  <span className={`font-bold ${isFuture ? "text-slate-600" : "text-ink"}`}>
                                    {mod.displayName}
                                  </span>
                                  <span className="text-[10px] font-mono text-ink-soft/75">
                                    {mod.code}
                                    {getModuleLegacyLabel(mod) ? ` · ${getModuleLegacyLabel(mod)}` : ""}
                                  </span>
                                </div>
                              </td>

                              {activeTab === "COMPARE" ? (
                                <>
                                  <td className="px-3 py-2.5 text-center">
                                    {mod.isGlobal ? (
                                      <span className="text-[10px] font-bold text-amber-700">Global</span>
                                    ) : inBasic ? (
                                      <CheckCircle2 className={`w-4 h-4 mx-auto ${isFuture ? "text-slate-400" : "text-emerald-600"}`} />
                                    ) : (
                                      <span className="text-slate-300">—</span>
                                    )}
                                  </td>
                                  <td className="px-3 py-2.5 text-center">
                                    {mod.isGlobal ? (
                                      <span className="text-[10px] font-bold text-amber-700">Global</span>
                                    ) : inPro ? (
                                      <CheckCircle2 className={`w-4 h-4 mx-auto ${isFuture ? "text-slate-400" : "text-sky-600"}`} />
                                    ) : (
                                      <span className="text-slate-300">—</span>
                                    )}
                                  </td>
                                  <td className="px-3 py-2.5 text-center">
                                    {mod.isGlobal ? (
                                      <span className="text-[10px] font-bold text-amber-700">Global</span>
                                    ) : inPremium ? (
                                      <CheckCircle2 className={`w-4 h-4 mx-auto ${isFuture ? "text-slate-400" : "text-violet-600"}`} />
                                    ) : (
                                      <span className="text-slate-300">—</span>
                                    )}
                                  </td>
                                  <td className="px-3 py-2.5 text-center">
                                    <span
                                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${getPackageTierBadgeClass(mod.tierCode)}`}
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
                                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${getPackageTierBadgeClass(mod.tierCode)}`}
                                    >
                                      {mod.tierLabel}
                                    </span>
                                  </td>
                                  <td className="px-3 py-2.5 text-center">
                                    {entry.origin === "exclusive" && activeTab !== "BASIC" ? (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 text-brand px-2.5 py-0.5 text-[10px] font-extrabold">
                                        <Sparkles className="w-3 h-3" />
                                        {entry.originLabel}
                                      </span>
                                    ) : entry.origin === "inherited" ? (
                                      <span className="inline-flex items-center rounded-full bg-canvas border border-line/60 text-ink-soft px-2.5 py-0.5 text-[10px] font-semibold">
                                        {entry.originLabel}
                                      </span>
                                    ) : (
                                      <span className="text-[10px] font-semibold text-ink-soft">
                                        {entry.originLabel}
                                      </span>
                                    )}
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
