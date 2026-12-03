import type { Metadata } from "next";
import { accessControlRepository } from "@/modules/access-control";
import { TabletQrDisplay } from "./tablet-qr-display";

export const metadata: Metadata = {
  title: "Acceso QR · Val'Quirico | Insulae",
  description: "Pantalla permanente de exhibición del QR general oficial de acceso de Val'Quirico.",
};

export const dynamic = "force-dynamic";

/**
 * Pantalla dedicada de exhibición en modo kiosco/tablet (solo lectura, sin sesión).
 * Muestra exclusivamente el QR general oficial vigente sin exponer datos personales,
 * menús ni funciones operativas.
 */
export default async function PantallaQrPage() {
  const generalQr = await accessControlRepository.getGeneralAccessQr();

  return (
    <TabletQrDisplay
      qrToken={generalQr?.isActive && generalQr.qrToken ? generalQr.qrToken : null}
    />
  );
}
