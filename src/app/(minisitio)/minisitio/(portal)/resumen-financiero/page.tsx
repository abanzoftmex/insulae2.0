import type { Metadata } from "next";
import { requireCondominoSession } from "@/shared/application/auth/condomino-session";
import { FinancialSummaryReport, type FinancialSummarySearchParams } from "@/components/reports/financial-summary-report";

export const metadata: Metadata = { title: "Resumen Financiero" };

export const dynamic = "force-dynamic";

/**
 * Resumen Financiero del portal: espejo exacto del módulo del panel (mismo componente, mismos
 * datos consolidados del condominio). Abierto a todo condómino con sesión, como antes.
 */
export default async function ResumenFinancieroPage({
  searchParams,
}: {
  searchParams?: Promise<FinancialSummarySearchParams>;
}) {
  await requireCondominoSession();

  return (
    <FinancialSummaryReport
      searchParams={(await searchParams) ?? {}}
      scopeNote="Ámbito: Val'Quirico · Datos consolidados del condominio · Periodo visual: 2024 / 2025 / 2026"
    />
  );
}
