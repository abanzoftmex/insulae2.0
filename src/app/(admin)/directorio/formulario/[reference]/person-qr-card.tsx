"use client";

import { useEffect, useState, useTransition } from "react";
import QRCode from "qrcode";
import {
  QrCode,
  Download,
  ShieldCheck,
  ShieldOff,
  RefreshCw,
  Check,
  AlertCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/shared/utils/cn";
import type { DirectoryQrCredentialView } from "@/modules/access-control";
import {
  generatePersonQrCredentialAction,
  revokePersonQrCredentialAction,
} from "./actions";

interface PersonQrCardProps {
  reference: string;
  personName: string;
  initialCredential: DirectoryQrCredentialView | null;
  canUpdate: boolean;
  canGenerate?: boolean;
}

export function PersonQrCard({
  reference,
  personName,
  initialCredential,
  canUpdate,
  canGenerate = canUpdate,
}: PersonQrCardProps) {
  const [credential, setCredential] = useState<DirectoryQrCredentialView | null>(
    initialCredential,
  );
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    setCredential(initialCredential);
  }, [initialCredential]);

  useEffect(() => {
    let cancelled = false;
    if (!credential || !credential.isActive || !credential.qrToken) {
      setQrDataUrl(null);
      return;
    }

    QRCode.toDataURL(credential.qrToken, {
      width: 360,
      margin: 2,
      errorCorrectionLevel: "M",
      color: {
        dark: "#1f2f37",
        light: "#ffffff",
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch((err) => {
        console.error("[PersonQrCard] Error rendering QR:", err);
        if (!cancelled) setQrDataUrl(null);
      });

    return () => {
      cancelled = true;
    };
  }, [credential]);

  const handleGenerate = (forceRegenerate = false) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await generatePersonQrCredentialAction(reference, forceRegenerate);
      if (res.ok && res.credential) {
        setCredential(res.credential);
        setFeedback({ type: "success", text: res.message });
      } else {
        setFeedback({
          type: "error",
          text: res.message || "No se pudo generar el código QR.",
        });
      }
    });
  };

  const handleRevoke = () => {
    if (
      !confirm(
        "¿Deseas invalidar el código QR actual de esta persona? El código dejará de permitir el registro de entradas inmediatamente.",
      )
    ) {
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      const res = await revokePersonQrCredentialAction(reference);
      if (res.ok) {
        setCredential(res.credential ?? null);
        setFeedback({ type: "success", text: res.message });
      } else {
        setFeedback({
          type: "error",
          text: res.message || "No se pudo invalidar el código QR.",
        });
      }
    });
  };

  const handleDownload = () => {
    if (!qrDataUrl || !credential?.isActive) return;
    const safeName =
      personName
        .trim()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9_-]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .toLowerCase() || "persona";

    const link = document.createElement("a");
    link.href = qrDataUrl;
    link.download = `qr-insulae-${safeName}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const formattedDate = credential?.generatedAt
    ? new Date(credential.generatedAt).toLocaleString("es-MX", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "America/Mexico_City",
      })
    : null;

  const isActiveQr = Boolean(credential && credential.isActive);
  const isRevokedQr = Boolean(credential && !credential.isActive);

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-white shadow-sm hover:shadow-md transition-shadow duration-300">
      <div className="px-5 py-4 border-b border-line bg-canvas/30 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-extrabold uppercase tracking-widest text-brand-deep flex items-center gap-2">
          <QrCode className="w-4 h-4 text-brand" />
          Credencial QR Personal (Identificación)
        </p>
        {isActiveQr ? (
          <Badge
            variant="success"
            className="rounded-full px-3 py-1 text-[9px] font-bold uppercase tracking-widest"
          >
            QR Activo
          </Badge>
        ) : isRevokedQr ? (
          <Badge
            variant="danger"
            className="rounded-full px-3 py-1 text-[9px] font-bold uppercase tracking-widest"
          >
            QR Invalidado
          </Badge>
        ) : (
          <Badge
            variant="outline"
            className="rounded-full px-3 py-1 text-[9px] font-bold uppercase tracking-widest text-ink-soft"
          >
            Sin QR generado
          </Badge>
        )}
      </div>

      <div className="p-6 space-y-5">
        {feedback && (
          <div
            className={cn(
              "flex items-center gap-2.5 p-3 rounded-lg border text-xs font-bold uppercase tracking-tight",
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

        {isActiveQr ? (
          <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-6 items-center">
            <div className="flex flex-col items-center justify-center p-4 rounded-xl border border-line bg-canvas/30 shadow-xs">
              {qrDataUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={qrDataUrl}
                  alt={`Código QR de identificación para ${personName}`}
                  className="w-44 h-44 rounded-lg border border-line/60 bg-white p-2 object-contain"
                />
              ) : (
                <div className="w-44 h-44 rounded-lg border border-dashed border-line bg-white flex items-center justify-center text-xs text-ink-soft">
                  Renderizando QR...
                </div>
              )}
              <span className="mt-2 text-[10px] font-bold uppercase tracking-widest text-ink-soft">
                Credencial Personal
              </span>
            </div>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <h4 className="text-sm font-bold text-ink">
                  Código QR único de identificación
                </h4>
                <p className="text-xs text-ink-soft leading-relaxed">
                  Credencial criptográfica opaca personal sin datos sensibles en la imagen.
                  Puedes presentarla al personal de vigilancia para que registre tu entrada
                  asistida, o bien utilizar la opción{" "}
                  <strong>Escanear QR de acceso</strong> (con permiso{" "}
                  <strong>ENTRADA QR</strong>) sobre el QR general oficial en la entrada.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-canvas/50 border border-line/70">
                  <span className="text-[9px] font-extrabold uppercase tracking-widest text-ink-soft block">
                    Estado de credencial
                  </span>
                  <span className="mt-1 inline-flex items-center gap-1.5 font-bold text-emerald-700">
                    <ShieldCheck className="w-3.5 h-3.5" /> Credencial personal activa
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-canvas/50 border border-line/70">
                  <span className="text-[9px] font-extrabold uppercase tracking-widest text-ink-soft block">
                    Fecha de emisión
                  </span>
                  <span className="mt-1 font-semibold text-ink block">
                    {formattedDate || "Registrado"}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleDownload}
                  disabled={!qrDataUrl || isPending}
                  className="inline-flex items-center gap-2 h-9 px-5 rounded-full bg-brand text-white text-[10px] font-bold uppercase tracking-widest hover:bg-brand-accent transition-colors disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Descargar QR (PNG)
                </button>

                {canUpdate && (
                  <button
                    type="button"
                    onClick={handleRevoke}
                    disabled={isPending}
                    className="inline-flex items-center gap-2 h-9 px-4 rounded-full bg-white border border-danger/30 text-danger text-[10px] font-bold uppercase tracking-widest hover:bg-danger hover:text-white transition-colors disabled:opacity-50"
                  >
                    <ShieldOff className="w-3.5 h-3.5" />
                    Invalidar QR
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 rounded-xl border border-dashed border-line bg-canvas/30">
            <div className="space-y-1.5 max-w-xl">
              <p className="text-xs font-extrabold uppercase tracking-widest text-ink flex items-center gap-2">
                <QrCode className="w-4 h-4 text-brand" />
                {isRevokedQr
                  ? "El código QR anterior fue invalidado"
                  : "Aún no existe un código QR generado para esta persona"}
              </p>
              <p className="text-xs text-ink-soft leading-relaxed">
                {isRevokedQr
                  ? "El código QR previo fue revocado y ya no permite registrar entradas en caseta. Puedes emitir un nuevo código QR único cuando lo requieras."
                  : "Genera un código QR único y opaco para que el personal de vigilancia pueda identificar a esta persona y registrar su entrada al condominio."}
              </p>
            </div>

            {(isRevokedQr ? canUpdate : canGenerate) && (
              <button
                type="button"
                onClick={() => handleGenerate(isRevokedQr)}
                disabled={isPending}
                className="inline-flex items-center gap-2 h-9 px-5 rounded-full bg-brand text-white text-[10px] font-bold uppercase tracking-widest hover:bg-brand-accent transition-colors disabled:opacity-50 shrink-0"
              >
                {isRevokedQr ? (
                  <RefreshCw className="w-3.5 h-3.5" />
                ) : (
                  <QrCode className="w-3.5 h-3.5" />
                )}
                {isPending
                  ? "Generando..."
                  : isRevokedQr
                    ? "Generar nuevo QR"
                    : "Generar código QR"}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
