import type { Metadata } from "next";
import { requireCondominoSession } from "@/shared/application/auth/condomino-session";
import { getResidentCommonAreasPortalData } from "@/modules/common-areas";
import { AreasComunesPortalView } from "./areas-comunes-view";

export const metadata: Metadata = {
  title: "Áreas comunes",
};

export const dynamic = "force-dynamic";

export default async function MinisitioAreasComunesPage() {
  const session = await requireCondominoSession();
  const data = await getResidentCommonAreasPortalData(
    session.condominiumId,
    session.userId,
  );

  return <AreasComunesPortalView data={data} />;
}
