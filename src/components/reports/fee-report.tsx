import React from "react";
import Link from "next/link";
import { Layers, MapPin, Filter, X } from "lucide-react";
import {
  getFeeReportUseCase,
  toExtraordinaryFeeReportListingVM,
  toFeeReportListingVM,
  type FeeReportCellVM,
  type FeeReportExtraordinaryRowVM,
  type FeeReportRowVM,
} from "@/modules/fee-report";
import { PageBackBadge } from "@/components/ui/page-back-badge";
import { Button } from "@/components/ui/button";
import { Paginator } from "@/components/ui/paginator";
import { cn } from "@/shared/utils/cn";

/**
 * Reportes de Cuotas Ordinarias y Extraordinarias ("Estado de Cartera").
 *
 * Una sola implementación para el panel administrativo y el minisitio de condóminos, que es
 * su espejo: mismos datos (getFeeReportUseCase), tarjetas, filtros, paginador y tabla. Lo que
 * solo existe en el panel entra por props: `headerActions` (botones del encabezado) y
 * `renderRowActions` (columna ACCIONES con los accesos a edición de cada área). Sin
 * `renderRowActions` la columna no se pinta. Cada página valida su propio acceso.
 */

export interface FeeReportSearchParams {
  page?: string;
  q?: string;
  pageSize?: string;
}

interface FeeReportCommonProps {
  searchParams: FeeReportSearchParams;
  /** Ruta de la pantalla (paginación y "eliminar filtros"). */
  basePath: string;
  headerActions?: React.ReactNode;
  renderRowActions?: (areaId: string, isChild: boolean) => React.ReactNode;
  /** Márgenes negativos para que la tabla vaya a sangre según el padding del layout. */
  tableBleedClassName: string;
}

type ReportVariant = "ordinary" | "extraordinary";

interface FeeRowBase {
  id: string;
  areaLabel: string;
  zone: string;
  statusLabel: string;
  statusCss: string;
  isChild: boolean;
  monthlyCells: FeeReportCellVM[];
}

// ─── celdas ─────────────────────────────────────────────────────────────────

export function FinancialCells({ cell }: { cell: FeeReportCellVM }) {
  return (
    <div className="space-y-0.5">
      {/* Propietario: equivalente a .bubbleA.buBB1 del legacy */}
      <div
        title="Propietario"
        className="flex items-center justify-between gap-1.5 px-1.5 py-0.5 rounded border transition-colors bg-[#e0ecff] border-[#c7dbff]"
      >
        <span className="text-[8px] font-bold text-[#1e3a8a]/70 shrink-0">P</span>
        <span className="text-[11px] font-bold text-[#1e293b] tabular-nums truncate">{cell.ownerLabel}</span>
      </div>

      {/* Comercio: equivalente a .bubbleA.buBB2 del legacy */}
      {cell.hasCommerce && (
        <div
          title="Comercio"
          className="flex items-center justify-between gap-1.5 px-1.5 py-0.5 rounded border transition-colors bg-[#fff5c7] border-[#ffde6b]"
        >
          <span className="text-[8px] font-bold text-[#78350f]/80 shrink-0">C</span>
          <span className="text-[11px] font-bold text-[#1e293b] tabular-nums truncate">{cell.commerceLabel}</span>
        </div>
      )}
    </div>
  );
}

function StatusBadge({ label, css }: { label: string; css: string }) {
  const isInactive = label.toUpperCase().includes("INACTIVO") || css.includes("unassigned") || css.includes("delinquent");
  return (
    <span
      className={cn(
        "px-2 py-0.5 rounded-full text-[8px] font-bold tracking-widest uppercase border inline-block mt-0.5",
        isInactive ? "bg-[#fef2f2] text-[#b91c1c] border-[#fecaca]" : "bg-[#ecfdf5] text-[#047857] border-[#a7f3d0]",
      )}
    >
      {label}
    </span>
  );
}

// ─── piezas de la pantalla ────────────────────────────────────────────────────

function ReportHeader({ title, subtitle, actions }: { title: string; subtitle: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[#4c4a24]/20">
      <div className="flex items-start gap-3">
        <PageBackBadge className="mt-1.5 shrink-0" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#4c4a24] tracking-tighter uppercase">{title}</h1>
          <p className="text-[#7a5e44] text-[11px] font-bold uppercase tracking-tight">{subtitle}</p>
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

function ReportKpis({
  totalAreas,
  primaryYear,
  secondaryYear,
  legendTitle,
}: {
  totalAreas: number;
  primaryYear: number;
  secondaryYear: number;
  legendTitle: string;
}) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
      <div className="p-4 rounded-xl bg-white border border-[#c8b8a0]/40 shadow-xs flex items-center justify-between">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-widest text-[#7a5e44]">Total Unidades</p>
          <p className="text-2xl font-bold text-[#2b1e12] tabular-nums mt-0.5">{totalAreas}</p>
        </div>
        <div className="h-9 w-9 rounded-lg bg-[#4c4a24] text-white flex items-center justify-center">
          <Layers className="h-4 w-4" />
        </div>
      </div>

      <div className="p-4 rounded-xl bg-white border border-[#c8b8a0]/40 shadow-xs flex items-center justify-between">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-widest text-[#7a5e44]">Ciclo Fiscal</p>
          <p className="text-2xl font-bold text-[#2b1e12] tabular-nums mt-0.5">
            {primaryYear} – {secondaryYear}
          </p>
        </div>
        <div className="h-9 w-9 rounded-lg bg-[#0e7490] text-white flex items-center justify-center">
          <MapPin className="h-4 w-4" />
        </div>
      </div>

      <div className="p-4 rounded-xl bg-white border border-[#c8b8a0]/40 shadow-xs flex items-center justify-between col-span-1 md:col-span-2">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-widest text-[#7a5e44]">{legendTitle}</p>
          <div className="flex items-center gap-2 mt-1.5">
            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-[#faf6f0] border border-[#c8b8a0]/40 text-[#7a5e44]">
              P: Propietario
            </span>
            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-[#fdf6fa] border border-[#f5e0eb] text-[#8f1a3d]">
              C: Comercio
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function ReportFilters({ basePath, query, pageSize }: { basePath: string; query: string; pageSize: number }) {
  return (
    <div className="overflow-hidden rounded-card border border-[#c8b8a0]/40 bg-white shadow-sm">
      <div className="px-4 py-2.5 bg-[#4c4a24] text-white flex items-center gap-2 rounded-t-card">
        <Filter className="h-3.5 w-3.5 text-white/80" />
        <p className="text-[10px] font-bold uppercase tracking-widest text-white">Filtros de búsqueda</p>
      </div>
      <form className="p-4 flex flex-wrap items-end gap-3" method="get" action={basePath}>
        <div className="w-full sm:flex-1 sm:min-w-[200px]">
          <label htmlFor="fee-report-q" className="text-[10px] font-bold uppercase tracking-widest text-[#7a5e44] leading-none mb-1.5 block">
            Buscar
          </label>
          <input
            id="fee-report-q"
            type="text"
            name="q"
            defaultValue={query}
            placeholder="Código, nombre de área..."
            className="h-8 w-full rounded-md border border-[#c8b8a0]/50 bg-white px-3 text-xs outline-none focus:border-[#4c4a24]"
          />
        </div>

        <div className="w-full min-[380px]:w-32">
          <label htmlFor="fee-report-page-size" className="text-[10px] font-bold uppercase tracking-widest text-[#7a5e44] leading-none mb-1.5 block">
            Registros
          </label>
          <select
            id="fee-report-page-size"
            name="pageSize"
            defaultValue={pageSize}
            className="h-8 w-full rounded-md border border-[#c8b8a0]/50 bg-white px-2 text-xs font-medium outline-none"
          >
            <option value="30">30 por pág</option>
            <option value="50">50 por pág</option>
            <option value="100">100 por pág</option>
          </select>
        </div>

        <div className="flex gap-2">
          <Button type="submit" className="h-8 text-[10px] font-bold uppercase gap-1.5 bg-[#4c4a24] hover:bg-[#3b3a1c] text-white">
            <Filter className="h-3 w-3" /> Filtrar
          </Button>
          <Button variant="outline" size="sm" asChild className="h-8 text-[10px] font-bold uppercase px-3 border border-[#c8b8a0]">
            <Link href={basePath} title="Eliminar filtros">
              <X className="h-3.5 w-3.5 text-[#7a5e44]" />
            </Link>
          </Button>
        </div>
      </form>
    </div>
  );
}

/** Posición de las columnas fijas, con o sin la columna ACCIONES. */
const STICKY = {
  withActions: { actions: "lg:left-0", zone: "lg:left-[100px]", area: "lg:left-[210px]" },
  withoutActions: { actions: "", zone: "lg:left-0", area: "lg:left-[110px]" },
} as const;

const BLOCK_STYLES: Record<ReportVariant, string> = {
  ordinary: `
    .fap-inventory-table td { border-top: 1px solid #e2e8f0 !important; }
    .fap-block-start td { border-top: 2px solid #99d7df !important; }
    .fap-block-end td { border-bottom: 2px solid #cbd5e1 !important; }
  `,
  extraordinary: `
    .fap-inventory-table td { border-top: 1px solid #e2e8f0 !important; }
    .fap-block-start td { border-top: 2.5px solid #99d7df !important; }
    .fap-block-end td { border-bottom: 2.5px solid #99d7df !important; }
  `,
};

function FeeReportTable<R extends FeeRowBase>({
  variant,
  rows,
  totalsRow,
  primaryYear,
  secondaryYear,
  financialHeaders,
  renderFinancialCells,
  renderRowActions,
  bleedClassName,
}: {
  variant: ReportVariant;
  rows: R[];
  totalsRow: R;
  primaryYear: number;
  secondaryYear: number;
  /** Encabezados de las columnas financieras (entre el área y los meses). */
  financialHeaders: React.ReactNode;
  /** Celdas financieras de una fila (mismas columnas que `financialHeaders`). */
  renderFinancialCells: (row: R, opts: { isTotals: boolean }) => React.ReactNode;
  renderRowActions?: (areaId: string, isChild: boolean) => React.ReactNode;
  bleedClassName: string;
}) {
  const hasActions = Boolean(renderRowActions);
  const sticky = hasActions ? STICKY.withActions : STICKY.withoutActions;

  return (
    <section className={cn("overflow-hidden border border-slate-200 bg-white shadow-xs rounded-none", bleedClassName)}>
      <style dangerouslySetInnerHTML={{ __html: BLOCK_STYLES[variant] }} />
      <div className="overflow-auto max-h-[75vh]">
        <table className="fap-inventory-table min-w-max border-separate border-spacing-0 text-sm">
          <thead className="sticky top-0 z-30 shadow-xs">
            <tr className="text-left text-[10px] font-bold uppercase tracking-widest">
              {hasActions && (
                <th className={cn("lg:sticky top-0 z-50 px-2 py-3 border-b border-r border-[#cbd5e1] bg-[#dfdfdf] text-slate-800 font-bold min-w-[100px]", sticky.actions)}>
                  ACCIONES
                </th>
              )}
              <th className={cn("lg:sticky top-0 z-50 px-3 py-3 border-b border-r border-[#cbd5e1] bg-[#dfdfdf] text-slate-800 font-bold min-w-[110px]", sticky.zone)}>
                UBICACIÓN
              </th>
              <th className={cn("lg:sticky top-0 z-50 px-3 py-3 border-b border-r-2 border-[#cbd5e1] bg-[#dfdfdf] text-slate-800 font-bold min-w-[200px] sm:min-w-[290px]", sticky.area)}>
                ÁREA PRIVATIVA/ FRACCIÓN DE ÁREA PRIVATIVA
              </th>

              {financialHeaders}

              {/* Meses (legacy: var(--color-primary-lighter) -> #e0ecff) */}
              {[primaryYear, secondaryYear].map((year) =>
                Array.from({ length: 12 }, (_, i) => (
                  <th
                    key={`m-${year}-${i}`}
                    className="px-3 py-3 border-b border-r border-[#c7dbff] bg-[#e0ecff] text-[#1e3a8a] text-[9px] font-bold text-center min-w-[110px]"
                  >
                    {String(i + 1).padStart(2, "0")}/{year}
                  </th>
                )),
              )}
            </tr>
          </thead>

          <tbody className="divide-y divide-[#e2e8f0] text-slate-800">
            {rows.length === 0 && (
              <tr>
                <td colSpan={99} className="px-6 py-12 text-left text-[11px] font-bold uppercase tracking-widest text-slate-400">
                  Sin áreas que coincidan con la búsqueda
                </td>
              </tr>
            )}
            {rows.map((row, rowIdx) => {
              const isChild = row.isChild;
              const nextRow = rows[rowIdx + 1];
              const isParent = !isChild && (nextRow?.isChild ?? false);
              const isBlockStart = isParent;
              const isBlockEnd = (isChild || isParent) && (!nextRow || !nextRow.isChild);

              // Acciones en legacy: .colAP1 (#c0f8ff) padre, .colAP2 (#e8ffdb) AP individual, neutral FAP
              const actionsBg = isParent ? "bg-[#c0f8ff]" : isChild ? "bg-[#f8fafc]" : "bg-[#e8ffdb]";
              // Columnas fijas del legacy (.stickyL1 / .stickyL2): gris claro
              const stickyInfoBg = "bg-[#f1f1f1]";

              return (
                <tr
                  key={row.id}
                  className={cn(
                    "h-12 border-t border-[#e2e8f0] transition-colors group bg-white hover:bg-slate-50/70",
                    isBlockStart && "fap-block-start",
                    isBlockEnd && "fap-block-end",
                  )}
                >
                  {renderRowActions && (
                    <td className={cn("lg:sticky z-20 px-2 py-1.5 border-r border-[#cbd5e1] shadow-xs transition-colors", sticky.actions, actionsBg)}>
                      {renderRowActions(row.id, isChild)}
                    </td>
                  )}

                  <td className={cn("lg:sticky z-20 px-3 text-xs font-bold text-slate-700 uppercase border-r border-[#cbd5e1] transition-colors", sticky.zone, stickyInfoBg)}>
                    {row.zone}
                  </td>

                  <td className={cn("lg:sticky z-20 px-3 border-r-2 border-[#cbd5e1] shadow-xs transition-colors", sticky.area, stickyInfoBg)}>
                    <p className="font-bold text-slate-900 leading-tight truncate">{row.areaLabel}</p>
                    <StatusBadge label={row.statusLabel} css={row.statusCss} />
                  </td>

                  {renderFinancialCells(row, { isTotals: false })}

                  {row.monthlyCells.map((mc, idx) => (
                    <td key={`mc-${idx}-${row.id}`} className="px-2 border-r border-[#e2e8f0] text-center">
                      <FinancialCells cell={mc} />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>

          <tfoot>
            <tr className="border-t-2 border-[#cbd5e1] bg-[#dfdfdf] font-bold text-slate-800">
              {hasActions && (
                <td className={cn("lg:sticky z-20 border-r border-[#cbd5e1] bg-[#dfdfdf] px-2 py-2 text-center text-xs", sticky.actions)}>—</td>
              )}
              <td className={cn("lg:sticky z-20 border-r border-[#cbd5e1] bg-[#dfdfdf] px-3 py-2 text-xs uppercase font-bold text-slate-700", sticky.zone)}>—</td>
              <td className={cn("lg:sticky z-20 border-r-2 border-[#cbd5e1] bg-[#dfdfdf] px-3 py-2 text-xs font-bold uppercase tracking-wider text-slate-900", sticky.area)}>
                TOTALES
              </td>

              {renderFinancialCells(totalsRow, { isTotals: true })}

              {totalsRow.monthlyCells.map((mc, idx) => (
                <td key={`tot-mc-${idx}`} className="px-2 border-r border-[#cbd5e1] text-center">
                  <FinancialCells cell={mc} />
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

function FinancialHeader({ children, minWidth = "min-w-[180px]" }: { children: React.ReactNode; minWidth?: string }) {
  return (
    <th className={cn("px-3 py-3 border-b border-r border-[#8ec084] bg-[#a9d8a0] text-[#14300a] font-bold text-center", minWidth)}>
      {children}
    </th>
  );
}

function FinancialTd({ cell, isTotals, bold }: { cell: FeeReportCellVM; isTotals: boolean; bold?: boolean }) {
  return (
    <td className={cn("px-2 border-r text-center", isTotals ? "border-[#cbd5e1]" : "border-[#e2e8f0]", bold && !isTotals && "font-bold")}>
      <FinancialCells cell={cell} />
    </td>
  );
}

function parseListingParams(searchParams: FeeReportSearchParams) {
  return {
    page: Math.max(1, parseInt(searchParams.page ?? "1", 10) || 1),
    pageSize: Math.max(30, parseInt(searchParams.pageSize ?? "30", 10) || 30),
    query: (searchParams.q ?? "").trim(),
  };
}

function hrefBuilder(basePath: string, query: string, pageSize: number) {
  return (nextPage: number) => {
    const url = new URLSearchParams();
    if (query) url.set("q", query);
    url.set("pageSize", String(pageSize));
    url.set("page", String(nextPage));
    return `${basePath}?${url.toString()}`;
  };
}

function EmptyReport({ title, message }: { title: string; message: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-ink-soft">
      <h2 className="text-lg font-bold uppercase tracking-tight">{title}</h2>
      <p className="text-sm">{message}</p>
    </div>
  );
}

// ─── reportes ─────────────────────────────────────────────────────────────────

export async function OrdinaryFeeReport({
  searchParams,
  basePath,
  headerActions,
  renderRowActions,
  tableBleedClassName,
}: FeeReportCommonProps) {
  const { page, pageSize, query } = parseListingParams(searchParams);
  const currentYear = new Date().getUTCFullYear();

  const listing = await getFeeReportUseCase.execute({
    primaryYear: currentYear - 1,
    secondaryYear: currentYear,
    page,
    pageSize,
    search: query,
  });

  if (!listing) {
    return <EmptyReport title="Sin datos de reporte" message="No se encontró un condominio activo para construir el reporte." />;
  }

  const vm = toFeeReportListingVM(listing);
  const { primaryYear, secondaryYear, previousYear } = vm;
  const buildHref = hrefBuilder(basePath, query, pageSize);

  const yearCells = (row: FeeReportRowVM, year: number, isTotals: boolean) =>
    row.yearCells
      .filter((yc) => yc.year === year)
      .map((yc) => (
        <React.Fragment key={`${isTotals ? "tot-" : ""}${yc.year}`}>
          <FinancialTd cell={yc.annual} isTotals={isTotals} />
          <FinancialTd cell={yc.monthly} isTotals={isTotals} />
          <FinancialTd cell={yc.balance} isTotals={isTotals} />
        </React.Fragment>
      ));

  return (
    <div className="space-y-4 animate-in fade-in duration-500">
      <ReportHeader
        title="Estado de Cartera Ordinaria"
        subtitle={`${vm.subtitle} · Corte ${vm.lastUpdatedLabel}`}
        actions={headerActions}
      />

      <ReportKpis totalAreas={vm.totalAreas} primaryYear={primaryYear} secondaryYear={secondaryYear} legendTitle="Simbología de Cobranza" />

      <ReportFilters basePath={basePath} query={query} pageSize={pageSize} />

      <Paginator
        page={vm.page}
        totalPages={vm.totalPages}
        totalRows={vm.totalAreas}
        hasPrev={vm.page > 1}
        hasNext={vm.page < vm.totalPages}
        prevHref={buildHref(Math.max(1, vm.page - 1))}
        nextHref={buildHref(Math.min(vm.totalPages, vm.page + 1))}
      />

      <FeeReportTable
        variant="ordinary"
        rows={vm.rows}
        totalsRow={vm.totalsRow}
        primaryYear={primaryYear}
        secondaryYear={secondaryYear}
        renderRowActions={renderRowActions}
        bleedClassName={tableBleedClassName}
        financialHeaders={
          <>
            {/* Finanzas (legacy colColum4: var(--color-success-light) -> #a9d8a0) */}
            <FinancialHeader minWidth="min-w-[160px]">CARTERA VENCIDA {previousYear}</FinancialHeader>
            <FinancialHeader minWidth="min-w-[160px]">PAGO ANTICIPADO {previousYear}</FinancialHeader>
            <FinancialHeader>CUOTAS ORDINARIAS {primaryYear} (ANUAL)</FinancialHeader>
            <FinancialHeader>CUOTAS ORDINARIAS {primaryYear} (MENSUAL)</FinancialHeader>
            <FinancialHeader>CUOTAS ORDINARIAS {primaryYear} (SALDO ACTUAL)</FinancialHeader>
            <FinancialHeader>CUOTAS ORDINARIAS {secondaryYear} (ANUAL)</FinancialHeader>
            <FinancialHeader>CUOTAS ORDINARIAS {secondaryYear} (MENSUAL)</FinancialHeader>
            <FinancialHeader>CUOTAS ORDINARIAS {secondaryYear} (SALDO ACTUAL)</FinancialHeader>
            <FinancialHeader>SALDO ACTUAL</FinancialHeader>
          </>
        }
        renderFinancialCells={(row, { isTotals }) => (
          <>
            <FinancialTd cell={row.pastDue} isTotals={isTotals} />
            <FinancialTd cell={row.prepaid} isTotals={isTotals} />
            {yearCells(row, primaryYear, isTotals)}
            {yearCells(row, secondaryYear, isTotals)}
            <FinancialTd cell={row.totalBalance} isTotals={isTotals} bold />
          </>
        )}
      />

      <div className="flex justify-between items-center py-4 px-2">
        <p className="text-[11px] font-bold text-[#7a5e44] uppercase tracking-widest">
          Cartera ordinaria consolidada &middot; {vm.totalAreas} unidades en sistema
        </p>
      </div>
    </div>
  );
}

export async function ExtraordinaryFeeReport({
  searchParams,
  basePath,
  headerActions,
  renderRowActions,
  tableBleedClassName,
}: FeeReportCommonProps) {
  const { page, pageSize, query } = parseListingParams(searchParams);
  const currentYear = new Date().getFullYear();

  const listing = await getFeeReportUseCase.execute({
    primaryYear: currentYear - 1,
    secondaryYear: currentYear,
    page,
    pageSize,
    reportType: "EXTRAORDINARY",
    search: query,
  });

  if (!listing) {
    return (
      <EmptyReport
        title="Sin datos extraordinarios"
        message="No se encontró un condominio activo para construir el reporte extraordinario."
      />
    );
  }

  const vm = toExtraordinaryFeeReportListingVM(listing);
  const { primaryYear, secondaryYear, previousYear } = vm;
  const buildHref = hrefBuilder(basePath, query, pageSize);

  return (
    <div className="space-y-4 animate-in fade-in duration-500">
      <ReportHeader
        title="Estado de Cartera Extraordinaria"
        subtitle={`${vm.subtitle} · Corte ${vm.lastUpdatedLabel}`}
        actions={headerActions}
      />

      <ReportKpis
        totalAreas={vm.totalAreas}
        primaryYear={primaryYear}
        secondaryYear={secondaryYear}
        legendTitle="Simbología de Extraordinarias"
      />

      <ReportFilters basePath={basePath} query={query} pageSize={pageSize} />

      <Paginator
        page={vm.page}
        totalPages={vm.totalPages}
        totalRows={vm.totalAreas}
        hasPrev={vm.page > 1}
        hasNext={vm.page < vm.totalPages}
        prevHref={buildHref(Math.max(1, vm.page - 1))}
        nextHref={buildHref(Math.min(vm.totalPages, vm.page + 1))}
      />

      <FeeReportTable<FeeReportExtraordinaryRowVM>
        variant="extraordinary"
        rows={vm.rows}
        totalsRow={vm.totalsRow}
        primaryYear={primaryYear}
        secondaryYear={secondaryYear}
        renderRowActions={renderRowActions}
        bleedClassName={tableBleedClassName}
        financialHeaders={
          <>
            <FinancialHeader minWidth="min-w-[220px]">
              CUOTAS EXTRAORDINARIAS {previousYear} - {primaryYear}
            </FinancialHeader>
            <FinancialHeader>SALDO ACTUAL</FinancialHeader>
          </>
        }
        renderFinancialCells={(row, { isTotals }) => (
          <>
            <FinancialTd cell={row.baseFee} isTotals={isTotals} />
            <FinancialTd cell={row.totalBalance} isTotals={isTotals} bold />
          </>
        )}
      />

      <div className="flex justify-between items-center py-4 px-2">
        <p className="text-[11px] font-bold text-slate-600 uppercase tracking-widest">
          Cartera extraordinaria consolidada &middot; {vm.totalAreas} unidades en sistema
        </p>
      </div>
    </div>
  );
}
