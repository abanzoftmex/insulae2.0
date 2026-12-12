import { requirePageAccess } from "@/shared/application/auth/guards";
import { MODULES } from "@/shared/application/auth/modules";
import type { Metadata } from "next";
import { ExtraordinaryFeeReport, type FeeReportSearchParams } from "@/components/reports/fee-report";
import {
  FeeReportAdminHeaderActions,
  renderFeeReportAdminRowActions,
} from "@/components/reports/admin/fee-report-admin-actions";

export const metadata: Metadata = {
  title: "Cuotas Extraordinarias | Insulae 2.0",
  description: "Reporte detallado de cobranza extraordinaria y saldos por unidad.",
};

export const dynamic = "force-dynamic";

/** La vista vive en ExtraordinaryFeeReport: el minisitio de condóminos la usa como espejo. */
export default async function ReporteCuotasExtraordinariasPage(props: { searchParams: Promise<FeeReportSearchParams> }) {
  await requirePageAccess(MODULES.CUOTAS_EXTRAORDINARIAS);

  return (
    <ExtraordinaryFeeReport
      searchParams={await props.searchParams}
      basePath="/reporte-cuotas-extraordinarias"
      headerActions={<FeeReportAdminHeaderActions />}
      renderRowActions={renderFeeReportAdminRowActions}
      tableBleedClassName="-mx-4 md:-mx-6 lg:-mx-10 -mb-4 md:-mb-6 lg:-mb-8"
    />
  );
}
