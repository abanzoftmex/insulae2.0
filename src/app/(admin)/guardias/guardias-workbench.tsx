"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import {
  QrCode,
  Download,
  Printer,
  ShieldCheck,
  RefreshCw,
  MapPin,
  Check,
  AlertCircle,
  Smartphone,
  FileImage,
  Tablet,
  Camera,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/shared/utils/cn";
import type { GeneralAccessQrView } from "@/modules/access-control";
import { regenerateGeneralAccessQrAction } from "./actions";
import { generateOfficialQrPosterPngDataUrl } from "./poster-generator";
import { GuardPersonalQrScanner } from "./guard-personal-qr-scanner";

type GuardiasTab = "scanner" | "general-qr";

interface GuardiasWorkbenchProps {
  initialQr: GeneralAccessQrView;
  guardName: string;
  canRegisterEntry: boolean;
  canManageQr: boolean;
}

export function GuardiasWorkbench({
  initialQr,
  guardName,
  canRegisterEntry,
  canManageQr,
}: GuardiasWorkbenchProps) {
  const [activeTab, setActiveTab] = useState<GuardiasTab>("scanner");
  const [qr, setQr] = useState<GeneralAccessQrView>(initialQr);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [isDownloadingPoster, setIsDownloadingPoster] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    setQr(initialQr);
  }, [initialQr]);

  useEffect(() => {
    let cancelled = false;
    if (!qr?.qrToken) {
      setQrDataUrl(null);
      return;
    }

    QRCode.toDataURL(qr.qrToken, {
      width: 768,
      margin: 3,
      errorCorrectionLevel: "H",
      color: {
        dark: "#1f2f37",
        light: "#ffffff",
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch((err) => {
        console.error("[GuardiasWorkbench] Error generando imagen QR general:", err);
        if (!cancelled) setQrDataUrl(null);
      });

    return () => {
      cancelled = true;
    };
  }, [qr]);

  const handleDownloadRawQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement("a");
    link.href = qrDataUrl;
    link.download = "qr-general-acceso-valquirico.png";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadPoster = async () => {
    if (!qr.qrToken || isDownloadingPoster) return;
    setIsDownloadingPoster(true);
    setFeedback(null);
    try {
      const posterUrl = await generateOfficialQrPosterPngDataUrl(qr.qrToken);
      const link = document.createElement("a");
      link.href = posterUrl;
      link.download = "cartel-qr-general-acceso-valquirico.png";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err) {
      console.error("[GuardiasWorkbench] Error generando cartel PNG:", err);
      setFeedback({
        type: "error",
        text: "No se pudo generar el cartel PNG. Intenta nuevamente.",
      });
    } finally {
      setIsDownloadingPoster(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleRegenerate = () => {
    if (
      !confirm(
        "¿Deseas regenerar el QR general oficial de Val'Quirico? Cualquier cartel impreso anteriormente dejará de funcionar de inmediato y deberá ser reemplazado en la entrada.",
      )
    ) {
      return;
    }

    setFeedback(null);
    startTransition(async () => {
      const res = await regenerateGeneralAccessQrAction();
      if (res.ok && res.qr) {
        setQr(res.qr);
        setFeedback({ type: "success", text: res.message });
      } else {
        setFeedback({
          type: "error",
          text: res.message || "No se pudo regenerar el QR general.",
        });
      }
    });
  };

  const formattedGeneratedAt = new Date(qr.generatedAt).toLocaleString("es-MX", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Mexico_City",
  });

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Selector de modalidad operativa (oculto al imprimir) */}
      <div
        role="tablist"
        aria-label="Modalidades de control de acceso QR"
        className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-1.5 rounded-2xl bg-canvas border border-line/80 shadow-xs print:hidden"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "scanner"}
          onClick={() => setActiveTab("scanner")}
          className={cn(
            "flex items-center justify-center gap-2.5 h-12 px-4 rounded-xl text-xs font-extrabold uppercase tracking-widest transition-all",
            activeTab === "scanner"
              ? "bg-brand text-white shadow-md"
              : "text-ink-soft hover:text-ink hover:bg-white/70",
          )}
        >
          <Camera className="h-4 w-4 shrink-0" />
          Escáner de Guardia (QR Personal)
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "general-qr"}
          onClick={() => setActiveTab("general-qr")}
          className={cn(
            "flex items-center justify-center gap-2.5 h-12 px-4 rounded-xl text-xs font-extrabold uppercase tracking-widest transition-all",
            activeTab === "general-qr"
              ? "bg-brand text-white shadow-md"
              : "text-ink-soft hover:text-ink hover:bg-white/70",
          )}
        >
          <QrCode className="h-4 w-4 shrink-0" />
          QR General de Val&apos;Quirico
        </button>
      </div>

      {activeTab === "scanner" ? (
        <GuardPersonalQrScanner
          guardName={guardName}
          canRegisterEntry={canRegisterEntry}
        />
      ) : (
        <>
          {feedback && (
        <div
          className={cn(
            "flex items-center gap-2.5 p-3.5 rounded-xl border text-xs font-bold uppercase tracking-tight print:hidden",
            feedback.type === "success"
              ? "bg-brand-mint/20 text-brand border-brand-mint/40"
              : "bg-danger/5 text-danger border-danger/20",
          )}
        >
          {feedback.type === "success" ? (
            <Check className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Cartel Oficial Imprimible del QR General */}
      <Card className="border-transparent shadow-layered overflow-hidden print:shadow-none print:border print:border-slate-300">
        <CardHeader className="px-6 py-5 border-b border-brand/40 bg-brand text-white">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <CardTitle className="text-xs sm:text-sm font-extrabold uppercase tracking-widest text-white flex items-center gap-2.5">
              <QrCode className="h-5 w-5 text-[#e5c58d]" />
              QR General de Acceso · Val&apos;Quirico
            </CardTitle>
            <Badge
              variant="success"
              className="w-fit rounded-full px-3.5 py-1 text-[10px] font-bold uppercase tracking-widest"
            >
              Oficial y Vigente
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="p-6 sm:p-10">
          <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-8 items-center">
            {/* Bloque visual del QR listo para escaneo / impresión */}
            <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-brand/25 bg-white p-6 shadow-sm mx-auto w-full max-w-[360px]">
              <span className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-brand mb-3 text-center">
                INSULAE · {qr.condominiumName}
              </span>

              {qrDataUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={qrDataUrl}
                  alt="Código QR general oficial de acceso de Val'Quirico"
                  className="w-64 h-64 sm:w-72 sm:h-72 rounded-xl border border-line bg-white p-2 object-contain"
                />
              ) : !qr.qrToken ? (
                <div className="w-64 h-64 sm:w-72 sm:h-72 rounded-xl border border-dashed border-danger/40 bg-danger/5 p-5 flex flex-col items-center justify-center text-center gap-2 text-xs font-semibold text-danger">
                  <AlertCircle className="h-6 w-6" />
                  <span>
                    No se pudo descifrar el QR general con la clave configurada en este
                    entorno (`QR_ENCRYPTION_SECRET`).
                  </span>
                </div>
              ) : (
                <div className="w-64 h-64 sm:w-72 sm:h-72 rounded-xl border border-dashed border-line bg-canvas/30 flex items-center justify-center text-xs font-semibold text-ink-soft">
                  Generando código QR...
                </div>
              )}

              <div className="mt-4 text-center space-y-1">
                <p className="text-sm font-extrabold uppercase tracking-tight text-ink">
                  QR General de Acceso
                </p>
                <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-brand">
                  <MapPin className="h-3.5 w-3.5" />
                  {qr.accessPointName}
                </p>
              </div>
            </div>

            {/* Información operativa, instrucciones y acciones */}
            <div className="space-y-6">
              <div className="space-y-2">
                <h2 className="text-xl sm:text-2xl font-bold text-ink tracking-tight uppercase">
                  Punto de Acceso Oficial
                </h2>
                <p className="text-xs sm:text-sm text-ink-soft leading-relaxed">
                  Este es el{" "}
                  <strong>único código QR general oficial</strong>{" "}
                  para el registro de entradas en Val&apos;Quirico. Colócalo de forma visible en
                  la entrada para que los usuarios autorizados lo escaneen desde sus propios
                  dispositivos dentro de INSULAE.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-canvas/60 border border-line/80 space-y-1">
                  <span className="text-[9px] font-extrabold uppercase tracking-widest text-ink-soft block">
                    Punto de acceso configurado
                  </span>
                  <span className="font-bold text-ink flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-brand shrink-0" />
                    {qr.accessPointName}
                  </span>
                </div>

                <div className="p-3.5 rounded-xl bg-canvas/60 border border-line/80 space-y-1">
                  <span className="text-[9px] font-extrabold uppercase tracking-widest text-ink-soft block">
                    Última emisión
                  </span>
                  <span className="font-bold text-ink block">{formattedGeneratedAt}</span>
                </div>
              </div>

              <div className="rounded-xl border border-brand-mint/50 bg-brand-mint/15 p-4 space-y-2.5">
                <p className="text-[10px] font-extrabold uppercase tracking-widest text-brand flex items-center gap-2">
                  <Smartphone className="h-4 w-4" />
                  Cómo registran su entrada los usuarios
                </p>
                <ol className="list-decimal list-inside space-y-1.5 text-xs text-ink leading-relaxed">
                  <li>
                    Inician sesión en INSULAE desde su propio teléfono con permiso{" "}
                    <strong>ENTRADA QR</strong> activo.
                  </li>
                  <li>
                    Entran a su perfil en el <strong>Directorio</strong> y presionan{" "}
                    <strong>Escanear QR de acceso</strong>.
                  </li>
                  <li>
                    Apuntan la cámara a este QR oficial y reciben la confirmación{" "}
                    <strong>Acceso registrado</strong>.
                  </li>
                </ol>
              </div>

              <div className="rounded-xl border border-line bg-canvas/40 p-3.5 text-[11px] text-ink-soft flex items-start gap-2.5">
                <ShieldCheck className="h-4 w-4 text-brand shrink-0 mt-0.5" />
                <span>
                  Este QR contiene únicamente un token criptográfico opaco del punto de
                  acceso. No incluye datos personales ni enlaces manipulables; toda entrada
                  se valida en servidor contra la sesión autenticada y el permiso{" "}
                  <strong>ENTRADA QR</strong>.
                </span>
              </div>

              {/* Acciones (ocultas al imprimir) */}
              <div className="flex flex-wrap items-center gap-3 pt-1 print:hidden">
                <Button
                  type="button"
                  onClick={handleDownloadPoster}
                  disabled={!qr.qrToken || isPending || isDownloadingPoster}
                  className="h-11 px-6 rounded-full bg-brand hover:bg-brand-accent text-white text-[11px] font-extrabold uppercase tracking-widest gap-2 shadow-md"
                >
                  <Download className="h-4 w-4" />
                  {isDownloadingPoster ? "Generando cartel..." : "Descargar cartel PNG"}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={handlePrint}
                  disabled={!qrDataUrl || isPending}
                  className="h-11 px-5 rounded-full border-brand/40 text-brand hover:bg-brand hover:text-white text-[11px] font-bold uppercase tracking-widest gap-2"
                >
                  <Printer className="h-4 w-4" />
                  Imprimir QR
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  asChild
                  className="h-11 px-5 rounded-full border-brand/40 text-brand hover:bg-brand hover:text-white text-[11px] font-bold uppercase tracking-widest gap-2"
                >
                  <Link href="/pantalla-qr" target="_blank" rel="noopener noreferrer">
                    <Tablet className="h-4 w-4" />
                    Pantalla para tablet
                  </Link>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={handleDownloadRawQr}
                  disabled={!qrDataUrl || isPending}
                  className="h-11 px-5 rounded-full border-line text-ink text-[11px] font-bold uppercase tracking-widest gap-2"
                >
                  <FileImage className="h-4 w-4" />
                  Solo imagen QR
                </Button>

                {canManageQr && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleRegenerate}
                    disabled={isPending}
                    className="h-11 px-4 rounded-full border-danger/30 text-danger hover:bg-danger hover:text-white text-[10px] font-bold uppercase tracking-widest gap-2"
                  >
                    <RefreshCw className={cn("h-3.5 w-3.5", isPending && "animate-spin")} />
                    {isPending ? "Regenerando..." : "Regenerar QR"}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
        </>
      )}
    </div>
  );
}
