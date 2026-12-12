import Link from "next/link";
import { prisma } from "@/shared/infrastructure/db/prisma";
import { TrendingUp, TrendingDown, DollarSign, Calendar, Info, Plus, Wallet } from "lucide-react";

import { getFinancialSummaryUseCase, toFinancialSummaryVM } from "@/modules/financial-summary";
import { getPrivateAreaListingUseCase } from "@/modules/private-areas";
import { StatCard } from "@/components/ui/stat-card";
import { FinancialChart } from "@/components/ui/financial-chart";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageBackBadge } from "@/components/ui/page-back-badge";
import { cn } from "@/shared/utils/cn";
import { CompactFinancialTable, TABLE_TONE } from "./compact-financial-table";

/**
 * Resumen Financiero (consolidado anual, comparativa multi-año y desglose mensual).
 *
 * Una sola implementación para el panel administrativo (`/resumen-financiero`) y el
 * minisitio de condóminos (`/minisitio/resumen-financiero`): el minisitio es su espejo, con
 * los mismos datos, tarjetas, gráfica y tablas. Cada página valida su propio acceso antes de
 * montar este componente de servidor.
 */

export type FinancialSummaryMode = "ordinary" | "extraordinary";

export interface FinancialSummarySearchParams {
  mode?: string;
  year?: string;
}

const MONTH_ABBR = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function parseMoney(value: unknown): number {
  if (typeof value === "number") return value;
  return parseFloat(String(value).replace(/[^0-9.-]+/g, "")) || 0;
}

export async function FinancialSummaryReport({
  searchParams,
  scopeNote,
}: {
  searchParams: FinancialSummarySearchParams;
  /** Texto de la franja informativa bajo las tarjetas (ámbito y periodo de los datos). */
  scopeNote: string;
}) {
  const selectedMode: FinancialSummaryMode = searchParams.mode === "extraordinary" ? "extraordinary" : "ordinary";
  const showOrdinary = selectedMode === "ordinary";

  const defaultYear = new Date().getUTCFullYear() - 1;
  const parsedYear = searchParams.year ? parseInt(searchParams.year, 10) : NaN;
  const selectedYear = Number.isFinite(parsedYear) ? parsedYear : defaultYear;
  const summary = await getFinancialSummaryUseCase.execute({ year: selectedYear });
  const vm = summary ? toFinancialSummaryVM(summary) : null;

  if (!vm) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-ink-soft">
        <h2 className="text-lg font-bold uppercase tracking-tight">Sin condominio activo</h2>
        <p className="text-sm">No se encontró información financiera disponible.</p>
      </div>
    );
  }

  // Suma de "Cuotas ordinarias (anual)"
  const privateAreaListing = await getPrivateAreaListingUseCase.execute({
    page: 1,
    pageSize: 10000,
    paginateByTopLevel: false,
  });

  let ordinaryAnnualSum = 0;
  if (privateAreaListing) {
    if (selectedYear === 2025) {
      ordinaryAnnualSum = privateAreaListing.summary.estimatedAnnualOrdinaryIncome;
    } else if (selectedYear === 2026) {
      ordinaryAnnualSum =
        privateAreaListing.summary.estimatedAnnualOrdinaryIncome2026 ??
        privateAreaListing.rows.reduce((acc, row) => {
          const c26 = row.financialCells.ordinary_2026_annual;
          return acc + parseMoney(c26?.owner) + parseMoney(c26?.commerce);
        }, 0);
    }
  }

  const extraordinaryChargesAggregate = await prisma.charge.aggregate({
    where: {
      periodYear: { gte: 2024 },
      status: { not: "CANCELED" },
      isCollectible: true,
      chargeGroup: {
        kind: { in: ["EXTRA_CONDO", "EXTRA_COMMERCE"] },
      },
    },
    _sum: { amount: true },
  });
  const extChargesTotalVal = Number(extraordinaryChargesAggregate._sum.amount ?? 0);

  // Totales del año seleccionado, extraídos de las tablas multi-año
  const totalSlice = (rows: { isTotal: boolean; yearly: { year: number; annualTotal: string; annualTotalValue: number }[] }[]) => {
    const slice = rows.find((r) => r.isTotal)?.yearly.find((s) => s.year === vm.selectedYear);
    return { value: slice?.annualTotalValue ?? 0, label: slice?.annualTotal ?? "$0.00" };
  };

  const ordIncome = totalSlice(vm.ordinaryIncomeMultiYearTable.rows);
  const ordOtherIncome = totalSlice(vm.ordinaryOtherIncomeMultiYearTable.rows);
  const ordExpenses = totalSlice(vm.ordinaryExpensesLegacyTable.rows);
  const extIncome = totalSlice(vm.extraordinaryIncomeMultiYearTable.rows);
  const extOtherIncome = totalSlice(vm.extraordinaryOtherIncomeMultiYearTable.rows);
  const extExpenses = totalSlice(vm.extraordinaryExpensesMultiYearTable.rows);

  const income = showOrdinary ? ordIncome : extIncome;
  const otherIncome = showOrdinary ? ordOtherIncome : extOtherIncome;
  const expenses = showOrdinary ? ordExpenses : extExpenses;
  const totalIncomeVal = income.value + otherIncome.value;
  const balanceValue = totalIncomeVal - expenses.value;

  const extIncomeAccumulatedSum =
    vm.extraordinaryIncomeMultiYearTable.rows
      .find((r) => r.isTotal)
      ?.yearly.filter((s) => s.year >= 2024)
      .reduce((sum, s) => sum + s.annualTotalValue, 0) ?? 0;

  const chartData = (summary?.months ?? [])
    .filter((m) => m.totalIncome > 0 || m.totalExpenses > 0)
    .map((m) => ({
      month: MONTH_ABBR[(m.month - 1) % 12],
      ordinaryIncome: m.ordinaryIncome,
      extraordinaryIncome: m.extraordinaryIncome,
      otherIncome: m.otherIncome,
      totalIncome: m.totalIncome,
      ordinaryExpenses: m.ordinaryExpenses,
      extraordinaryExpenses: m.extraordinaryExpenses,
      totalExpenses: m.totalExpenses,
    }));

  const segmentClass = (active: boolean) =>
    cn(
      "h-8 flex items-center rounded-md text-[10px] font-bold uppercase tracking-tighter transition-all",
      active ? "bg-card text-brand shadow-sm border border-line" : "text-ink-soft hover:text-ink",
    );

  return (
    <div className="space-y-5 animate-in fade-in duration-500">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-brand">
        <div className="flex items-start gap-3">
          <PageBackBadge className="mt-1.5 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <h1 className="text-2xl sm:text-3xl font-bold text-brand tracking-tighter uppercase">Resumen Financiero</h1>
            <Badge variant="brand" className="w-fit rounded-full px-4 py-2 text-[10px] tracking-widest">Fase 1 · BETA</Badge>
            <p className="text-ink-soft/80 text-[11px] font-bold uppercase tracking-tight">
              {vm.condominiumName} · Corte {vm.selectedYear} · {vm.generatedAtLabel}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Year Selector */}
          {vm.availableYears.length > 1 && (
            <div className="flex flex-wrap items-center gap-1 p-1 bg-canvas-2 rounded-lg border border-line/50">
              {vm.availableYears.map((y) => (
                <Link key={y} href={`?mode=${selectedMode}&year=${y}`} className={cn(segmentClass(vm.selectedYear === y), "px-3")}>
                  {y}
                </Link>
              ))}
            </div>
          )}

          {/* Mode Selector */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-canvas-2 rounded-lg border border-line/50 w-full sm:w-auto">
            <Link
              href={`?mode=ordinary&year=${vm.selectedYear}`}
              className={cn(segmentClass(showOrdinary), "px-3 sm:px-4 flex-1 sm:flex-initial justify-center")}
            >
              Cuotas Ordinarias
            </Link>
            <Link
              href={`?mode=extraordinary&year=${vm.selectedYear}`}
              className={cn(segmentClass(!showOrdinary), "px-3 sm:px-4 flex-1 sm:flex-initial justify-center")}
            >
              Cuotas Extraordinarias
            </Link>
          </div>
        </div>
      </div>

      {/* KPI Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        {showOrdinary ? (
          <StatCard accent="brand" label="Ingresos Ordinarios" value={income.label} icon={<TrendingUp className="h-3.5 w-3.5" />} />
        ) : (
          <StatCard accent="cyan" label="Extraordinarios" value={income.label} icon={<DollarSign className="h-3.5 w-3.5" />} />
        )}
        <StatCard accent="lime" label="Otros Ingresos" value={otherIncome.label} icon={<Plus className="h-3.5 w-3.5" />} />
        <StatCard accent="brand" label="Ingresos Totales" value={formatCurrency(totalIncomeVal)} icon={<TrendingUp className="h-3.5 w-3.5" />} />
        <StatCard accent="gold" label="Egresos Totales" value={expenses.label} icon={<TrendingDown className="h-3.5 w-3.5" />} />
        <StatCard
          accent={balanceValue >= 0 ? "emerald" : "gold"}
          label="Balance Anual"
          value={formatCurrency(balanceValue)}
          icon={<Calendar className="h-3.5 w-3.5" />}
        />
        {showOrdinary ? (
          <StatCard
            accent="emerald"
            label={`Cuotas Ord. ${vm.selectedYear} (Anual)`}
            value={formatCurrency(selectedYear < 2025 ? 0 : ordinaryAnnualSum > 0 ? ordinaryAnnualSum : ordIncome.value)}
            icon={<Wallet className="h-3.5 w-3.5" />}
          />
        ) : (
          <StatCard
            accent="emerald"
            label="Cuotas Extr. Cargadas (Desde 2024)"
            value={formatCurrency(extChargesTotalVal > 0 ? extChargesTotalVal : extIncomeAccumulatedSum)}
            icon={<Wallet className="h-3.5 w-3.5" />}
          />
        )}
      </div>

      {/* Context Info */}
      <div className="flex items-center gap-2 p-3 bg-canvas/40 border border-line/30 rounded-md">
        <Info className="h-4 w-4 text-brand-accent shrink-0" />
        <p className="text-[11px] font-bold text-ink-soft/70 leading-tight uppercase tracking-tight">{scopeNote}</p>
      </div>

      {/* Actividad Financiera */}
      <div className="w-full">
        <Card className="w-full shadow-layered">
          <CardHeader className="px-4 py-3 border-b border-brand/40 bg-brand rounded-t-card flex flex-col gap-0.5">
            <CardTitle className="text-[10px] font-bold uppercase tracking-widest text-white">
              Actividad Financiera: Ingresos vs Gastos ({selectedYear})
            </CardTitle>
            <p className="text-[9px] text-white/70 font-semibold uppercase tracking-wider">
              Comparativo mensual del flujo de caja (Recaudación de cuotas vs Egresos del condominio)
            </p>
          </CardHeader>
          <CardContent className="px-2 pb-3 pt-4">
            {chartData.length > 0 ? (
              <FinancialChart data={chartData} />
            ) : (
              <div className="flex items-center justify-center h-[160px] text-[12px] text-ink-soft/50 font-medium">
                Sin movimientos registrados para {selectedYear}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Main Content Sections */}
      <div className="space-y-6">
        {showOrdinary ? (
          <>
            <CompactFinancialTable
              title="Balance Mensual"
              subtitle="Cuotas a Áreas Privativas (Cobranza Condominal)"
              firstColumnLabel="Tipo de Cobro"
              annualLabelPrefix="Ingreso Anual"
              table={vm.ordinaryIncomeMultiYearTable}
              monthLabels={vm.ordinaryMonthLabels}
              tone={TABLE_TONE.income}
            />

            <CompactFinancialTable
              title="Balance Mensual"
              subtitle="Otros Ingresos (Catálogo de Ingresos Diversos)"
              firstColumnLabel="Concepto de Ingreso"
              annualLabelPrefix="Ingreso Anual"
              table={vm.ordinaryOtherIncomeMultiYearTable}
              monthLabels={vm.ordinaryMonthLabels}
              tone={TABLE_TONE.income}
            />

            {/* Egresos: columnas propias (año de corte con meses + año siguiente) */}
            <Card className="overflow-hidden border-transparent shadow-layered">
              <CardHeader className="px-4 py-3 border-b border-line bg-card">
                <div className="flex flex-col">
                  <CardTitle className="text-[10px] font-bold uppercase tracking-widest text-ink-soft/60">Corte Mensual</CardTitle>
                  <h2 className="text-sm font-bold uppercase text-danger mt-0.5">{vm.ordinaryExpensesLegacyTable.title}</h2>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto no-scrollbar">
                  <table className="w-full text-left border-collapse min-w-440">
                    <thead>
                      <tr className="h-9 bg-danger/10 border-b border-line text-[10px] font-bold uppercase tracking-tighter text-danger">
                        <th className="md:sticky md:left-0 z-30 px-4 border-r border-line bg-danger/10 shadow-[2px_0_5px_rgba(0,0,0,0.02)]">Tipo de Egreso</th>
                        <th className="px-4 text-right border-r border-line">Egreso {vm.ordinaryExpensesLegacyTable.years[0]}</th>
                        {vm.ordinaryMonthLabels.map((m) => (
                          <th key={m} className="px-3 text-right border-r border-line/50 font-bold opacity-60 text-ink-soft">
                            {m} {vm.ordinaryExpensesLegacyTable.years[0]}
                          </th>
                        ))}
                        <th className="px-4 text-right border-r border-line">Egreso {vm.ordinaryExpensesLegacyTable.years[1]}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/30 text-[12px]">
                      {vm.ordinaryExpensesLegacyTable.rows.map((row) => {
                        const s1 = row.yearly[0];
                        const s2 = row.yearly[1];
                        return (
                          <tr key={row.id} className={cn("h-10 hover:bg-canvas/10", row.isTotal && "bg-danger/10 text-danger font-bold")}>
                            <td className={cn("md:sticky md:left-0 px-4 font-bold border-r border-line shadow-[2px_0_5px_rgba(0,0,0,0.02)]", row.isTotal ? "bg-danger/10" : "bg-danger/2")}>
                              {row.label}
                            </td>
                            <td className="px-4 text-right font-bold border-r border-line">{s1?.annualTotal}</td>
                            {s1?.months.map((v, i) => (
                              <td key={i} className="px-3 text-right text-ink-soft border-r border-line/30">{v}</td>
                            ))}
                            <td className="px-4 text-right font-bold border-r border-line">{s2?.annualTotal}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>

            {/* Saldos */}
            {vm.blocks
              .filter((b) => b.id === "ordinary")
              .map((block) =>
                block.tables
                  .filter((t) => t.id === "ordinary-balance")
                  .map((table) => (
                    <Card key={table.id} className="overflow-hidden border-transparent shadow-layered">
                      <CardHeader className="px-4 py-3 border-b border-line bg-card">
                        <div className="flex flex-col">
                          <CardTitle className="text-[10px] font-bold uppercase tracking-widest text-ink-soft/60">{block.title}</CardTitle>
                          <h2 className="text-sm font-bold uppercase text-gold mt-0.5">{table.title}</h2>
                        </div>
                      </CardHeader>
                      <CardContent className="p-0">
                        <div className="overflow-x-auto no-scrollbar">
                          <table className="w-full text-left border-collapse min-w-240">
                            <thead>
                              <tr className="h-9 bg-gold-soft border-b border-line text-[10px] font-bold uppercase tracking-tighter text-gold">
                                <th className="md:sticky md:left-0 z-30 px-4 border-r border-line bg-gold-soft shadow-[2px_0_5px_rgba(0,0,0,0.02)]">Saldo</th>
                                {vm.ordinaryMonthLabels.map((m) => (
                                  <th key={m} className="px-3 text-right border-r border-line/50 font-bold opacity-60 text-ink-soft">{m.slice(0, 3)}</th>
                                ))}
                                <th className="px-4 text-right border-r border-line">Total Anual</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-line/30 text-[12px]">
                              {table.rows.map((row) => (
                                <tr key={row.id} className={cn("h-10 hover:bg-canvas/10", row.isTotal && "bg-gold-soft text-gold font-bold")}>
                                  <td className={cn("md:sticky md:left-0 px-4 font-bold border-r border-line shadow-[2px_0_5px_rgba(0,0,0,0.02)]", row.isTotal ? "bg-gold-soft" : "bg-gold-soft/20")}>
                                    {row.label}
                                  </td>
                                  {row.months.map((v, i) => (
                                    <td key={i} className="px-3 text-right text-ink-soft border-r border-line/30">{v}</td>
                                  ))}
                                  <td className={cn("px-4 text-right font-bold", row.annualTotalValue >= 0 ? "text-brand" : "text-danger")}>{row.annualTotal}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </CardContent>
                    </Card>
                  )),
              )}

            {/* Cartera */}
            <CompactFinancialTable
              title="Control de Cartera"
              subtitle={vm.ordinaryReceivablesTable.title}
              firstColumnLabel="Tipo de Ingreso"
              annualLabelPrefix="Periodo"
              table={{
                title: vm.ordinaryReceivablesTable.title,
                years: [vm.ordinaryReceivablesTable.currentYear, vm.ordinaryReceivablesTable.nextYear],
                rows: vm.ordinaryReceivablesTable.rows.map((r) => ({
                  id: r.id,
                  label: r.label,
                  isTotal: r.isTotal,
                  yearly: [
                    {
                      year: vm.ordinaryReceivablesTable.currentYear,
                      annualTotal: r.periodCurrentYear,
                      annualTotalValue: 0,
                      months: r.monthsCurrentYear,
                    },
                    {
                      year: vm.ordinaryReceivablesTable.nextYear,
                      annualTotal: r.periodNextYear,
                      annualTotalValue: 0,
                      months: r.monthsNextYear,
                    },
                  ],
                })),
              }}
              monthLabels={vm.ordinaryMonthLabels}
              tone={TABLE_TONE.income}
            />
          </>
        ) : (
          <div className="space-y-6">
            <CompactFinancialTable
              title="Balance Extraordinario"
              subtitle="Ingresos Extraordinarios"
              firstColumnLabel="Tipo de Ingreso"
              annualLabelPrefix="Total"
              table={vm.extraordinaryIncomeMultiYearTable}
              monthLabels={vm.extraordinaryIncomeMultiYearTable.monthLabels}
              tone={TABLE_TONE.income}
            />
            {vm.extraordinaryOtherIncomeMultiYearTable.rows.length > 0 && (
              <CompactFinancialTable
                title="Balance Extraordinario"
                subtitle="Otros Ingresos Extraordinarios"
                firstColumnLabel="Tipo de Ingreso"
                annualLabelPrefix="Total"
                table={vm.extraordinaryOtherIncomeMultiYearTable}
                monthLabels={vm.extraordinaryOtherIncomeMultiYearTable.monthLabels}
                tone={TABLE_TONE.income}
              />
            )}
            <CompactFinancialTable
              title="Balance Extraordinario"
              subtitle="Egresos Extraordinarios"
              firstColumnLabel="Tipo de Egreso"
              annualLabelPrefix="Total"
              table={vm.extraordinaryExpensesMultiYearTable}
              monthLabels={vm.extraordinaryExpensesMultiYearTable.monthLabels}
              tone={TABLE_TONE.expense}
            />
            <CompactFinancialTable
              title="Balance Extraordinario"
              subtitle="Saldo Consolidado"
              firstColumnLabel="Concepto"
              annualLabelPrefix="Periodo"
              table={vm.extraordinaryBalanceMultiYearTable}
              monthLabels={vm.extraordinaryBalanceMultiYearTable.monthLabels}
              tone={TABLE_TONE.balance}
            />
            {vm.extraordinaryReceivablesMultiYearTable.rows.length > 0 && (
              <CompactFinancialTable
                title="Control de Cartera"
                subtitle={vm.extraordinaryReceivablesMultiYearTable.title}
                firstColumnLabel="Tipo de Ingreso"
                annualLabelPrefix="Periodo"
                table={vm.extraordinaryReceivablesMultiYearTable}
                monthLabels={vm.extraordinaryReceivablesMultiYearTable.monthLabels}
                tone={TABLE_TONE.income}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
