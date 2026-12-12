import type { Metadata } from "next";
import { requireCondominoSession } from "@/shared/application/auth/condomino-session";
import { msPath } from "@/components/minisitio/paths";
import { ExtraordinaryFeeReport, type FeeReportSearchParams } from "@/components/reports/fee-report";
import { requirePropietario } from "../_reportes/require-propietario";

export const metadata: Metadata = { title: "Reporte de Cuotas Extraordinarias" };

export const dynamic = "force-dynamic";

/**
 * Reporte de Cuotas Extraordinarias del portal: espejo del "Estado de Cartera
 * Extraordinaria" del panel (mismo componente y datos), sin la columna de acciones ni los
 * botones de la administración. Solo para propietarios.
 */
export default async function ReporteCuotasExtraordinariaPage(props: { searchParams: Promise<FeeReportSearchParams> }) {
  const session = await requireCondominoSession();
  await requirePropietario(session);

  return (
    <ExtraordinaryFeeReport
      searchParams={await props.searchParams}
      basePath={msPath("/reporte-cuotas-extraordinaria")}
      tableBleedClassName="-mx-4 sm:-mx-6 lg:-mx-8 -mb-4 sm:-mb-6 lg:-mb-8"
    />
  );
}
