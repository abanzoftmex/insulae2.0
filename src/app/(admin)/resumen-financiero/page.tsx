import { requirePageAccess } from "@/shared/application/auth/guards";
import { MODULES } from "@/shared/application/auth/modules";
import type { Metadata } from "next";
import { FinancialSummaryReport, type FinancialSummarySearchParams } from "@/components/reports/financial-summary-report";

export const metadata: Metadata = {
  title: "Resumen Financiero | Insulae 2.0",
  description: "Consolidado financiero anual con comparativa multi-anual y desglose mensual.",
};

export const dynamic = "force-dynamic";

/** La vista vive en FinancialSummaryReport: el minisitio de condóminos la usa como espejo. */
export default async function ResumenFinancieroPage({
  searchParams,
}: {
  searchParams?: Promise<FinancialSummarySearchParams>;
}) {
  await requirePageAccess(MODULES.RESUMEN_FINANCIERO);

  return (
    <FinancialSummaryReport
      searchParams={(await searchParams) ?? {}}
      scopeNote="Ambito: Valquirico · Datos consolidados de Neon · Periodo visual: 2024 / 2025 / 2026"
    />
  );
}
