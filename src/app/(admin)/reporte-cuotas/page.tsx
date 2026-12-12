import { requirePageAccess } from "@/shared/application/auth/guards";
import { MODULES } from "@/shared/application/auth/modules";
import type { Metadata } from "next";
import { OrdinaryFeeReport, type FeeReportSearchParams } from "@/components/reports/fee-report";
import {
  FeeReportAdminHeaderActions,
  renderFeeReportAdminRowActions,
} from "@/components/reports/admin/fee-report-admin-actions";

export const metadata: Metadata = {
  title: "Reporte de Cuotas | Insulae 2.0",
  description: "Reporte detallado de cobranza ordinaria y saldos por unidad.",
};

export const dynamic = "force-dynamic";

/** La vista vive en OrdinaryFeeReport: el minisitio de condóminos la usa como espejo. */
export default async function ReporteCuotasPage(props: { searchParams: Promise<FeeReportSearchParams> }) {
  await requirePageAccess(MODULES.COBROS);

  return (
    <OrdinaryFeeReport
      searchParams={await props.searchParams}
      basePath="/reporte-cuotas"
      headerActions={<FeeReportAdminHeaderActions />}
      renderRowActions={renderFeeReportAdminRowActions}
      tableBleedClassName="-mx-4 md:-mx-6 lg:-mx-10 -mb-4 md:-mb-6 lg:-mb-8"
    />
  );
}
