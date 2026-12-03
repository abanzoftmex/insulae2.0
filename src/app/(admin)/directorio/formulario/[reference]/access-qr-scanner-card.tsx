"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import {
  Camera,
  CameraOff,
  CheckCircle2,
  AlertTriangle,
  QrCode,
  RefreshCw,
  Clock,
  MapPin,
  ShieldCheck,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { RegisteredEntryConfirmation } from "@/modules/access-control";
import { registerGeneralQrEntryAction } from "./actions";

type ScannerStage = "IDLE" | "SCANNING" | "REGISTERING" | "SUCCESS" | "ERROR";

function createAttemptId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `att_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

interface AccessQrScannerCardProps {
  personName: string;
}

export function AccessQrScannerCard({ personName }: AccessQrScannerCardProps) {
  const [stage, setStage] = useState<ScannerStage>("IDLE");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [entry, setEntry] = useState<RegisteredEntryConfirmation | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const isProcessingScanRef = useRef(false);
  const activeAttemptIdRef = useRef<string | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const handleDecodedQr = useCallback(
    async (rawQrText: string) => {
      if (isProcessingScanRef.current) return;
      isProcessingScanRef.current = true;
      stopCamera();
      setStage("REGISTERING");
      setErrorMessage(null);
      setCameraError(null);

      const attemptId = activeAttemptIdRef.current ?? createAttemptId();
      activeAttemptIdRef.current = attemptId;

      try {
        const res = await registerGeneralQrEntryAction(rawQrText, attemptId);
        if (res.ok && res.entry) {
          setEntry(res.entry);
          setStage("SUCCESS");
        } else {
          setEntry(null);
          setErrorMessage(
            res.message ||
              "No fue posible validar el QR general de acceso de Val'Quirico.",
          );
          setStage("ERROR");
        }
      } catch {
        setEntry(null);
        setErrorMessage(
          "Error de comunicación con el servidor al registrar tu entrada.",
        );
        setStage("ERROR");
      } finally {
        isProcessingScanRef.current = false;
      }
    },
    [stopCamera],
  );

  const scanVideoFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (!video || !canvas || isProcessingScanRef.current) {
      return;
    }

    if (video.readyState >= HTMLMediaElement.HAVE_ENOUGH_DATA) {
      const width = video.videoWidth;
      const height = video.videoHeight;
      if (width > 0 && height > 0) {
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, width, height);
          const imageData = ctx.getImageData(0, 0, width, height);
          const code = jsQR(imageData.data, imageData.width, imageData.height, {
            inversionAttempts: "attemptBoth",
          });
          if (code && code.data && code.data.trim().length > 0) {
            void handleDecodedQr(code.data.trim());
            return;
          }
        }
      }
    }

    rafRef.current = requestAnimationFrame(scanVideoFrame);
  }, [handleDecodedQr]);

  const startScanning = useCallback(async () => {
    stopCamera();
    isProcessingScanRef.current = false;
    activeAttemptIdRef.current = createAttemptId();
    setEntry(null);
    setErrorMessage(null);
    setCameraError(null);
    setStage("SCANNING");

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      setCameraError(
        "Tu navegador o dispositivo no permite acceder a la cámara (asegúrate de abrir INSULAE mediante HTTPS en un navegador móvil compatible). No se registró ninguna entrada.",
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      rafRef.current = requestAnimationFrame(scanVideoFrame);
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setCameraError(
          "El permiso de cámara fue denegado. Habilita el acceso a la cámara en tu navegador para escanear el QR general de la entrada. No se registró ninguna entrada.",
        );
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setCameraError(
          "No se detectó ninguna cámara disponible en este dispositivo. No se registró ninguna entrada.",
        );
      } else {
        setCameraError(
          "No fue posible iniciar la cámara del dispositivo. Verifica que ninguna otra aplicación la esté usando y vuelve a intentarlo.",
        );
      }
    }
  }, [scanVideoFrame, stopCamera]);

  const handleClose = () => {
    stopCamera();
    isProcessingScanRef.current = false;
    setErrorMessage(null);
    setCameraError(null);
    setStage("IDLE");
  };

  return (
    <div className="overflow-hidden rounded-xl border border-brand/30 bg-white shadow-sm">
      <div className="px-5 py-3.5 border-b border-brand/30 bg-brand text-white flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-extrabold uppercase tracking-widest flex items-center gap-2">
          <QrCode className="w-4 h-4 text-[#e5c58d]" />
          Acceso Val&apos;Quirico · Escaneo de QR General
        </p>
        <Badge
          variant="success"
          className="rounded-full px-3 py-0.5 text-[9px] font-bold uppercase tracking-widest"
        >
          Permiso ENTRADA QR Activo
        </Badge>
      </div>

      <div className="p-5 sm:p-6">
        {/* Estado inicial */}
        {stage === "IDLE" && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <h3 className="text-sm sm:text-base font-bold text-ink">
                Registra tu entrada escaneando el QR oficial de Val&apos;Quirico
              </h3>
              <p className="text-xs text-ink-soft leading-relaxed">
                Al llegar a la entrada, apunta la cámara de tu dispositivo al QR general
                colocado en el acceso. La entrada se registrará automáticamente a nombre de{" "}
                <strong className="text-ink">{personName}</strong> usando tu sesión
                autenticada.
              </p>
            </div>

            <Button
              type="button"
              onClick={startScanning}
              className="w-full sm:w-auto h-12 px-6 rounded-full bg-brand hover:bg-brand-accent text-white text-xs font-extrabold uppercase tracking-widest gap-2.5 shadow-md shrink-0"
            >
              <Camera className="h-4 w-4" />
              Escanear QR de acceso
            </Button>
          </div>
        )}

        {/* Estado escaneando con cámara */}
        {stage === "SCANNING" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-extrabold uppercase tracking-widest text-brand flex items-center gap-2">
                <Camera className="h-4 w-4" />
                Apunta la cámara al QR general de Val&apos;Quirico
              </p>
              <button
                type="button"
                onClick={handleClose}
                className="inline-flex items-center gap-1 rounded-full border border-line bg-canvas px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-ink hover:bg-line/50 transition-colors"
              >
                <X className="h-3.5 w-3.5" /> Cancelar
              </button>
            </div>

            {!cameraError ? (
              <div className="relative overflow-hidden rounded-2xl border-2 border-brand bg-black aspect-[4/3] sm:aspect-video max-h-[380px] mx-auto flex items-center justify-center">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className="h-full w-full object-cover"
                />
                <canvas ref={canvasRef} className="hidden" />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                  <div className="h-48 w-48 sm:h-56 sm:w-56 rounded-2xl border-2 border-[#e5c58d] shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
                </div>
                <div className="absolute bottom-3 inset-x-3 text-center">
                  <span className="inline-block rounded-full bg-black/75 px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white">
                    Centra el QR general de entrada en el recuadro
                  </span>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-danger/30 bg-danger/5 p-5 text-center space-y-4">
                <div className="mx-auto h-12 w-12 rounded-full bg-danger/10 text-danger flex items-center justify-center">
                  <CameraOff className="h-6 w-6" />
                </div>
                <div className="space-y-1.5">
                  <h4 className="text-sm font-bold uppercase tracking-wider text-danger">
                    Cámara no disponible
                  </h4>
                  <p className="text-xs text-ink-soft max-w-md mx-auto leading-relaxed">
                    {cameraError}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <Button
                    type="button"
                    onClick={startScanning}
                    className="h-10 px-5 rounded-full bg-brand text-white text-xs font-bold uppercase tracking-widest gap-2"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Reintentar cámara
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleClose}
                    className="h-10 px-5 rounded-full border-line text-ink text-xs font-bold uppercase tracking-widest"
                  >
                    Cerrar
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Estado validando y registrando en backend */}
        {stage === "REGISTERING" && (
          <div className="py-8 flex flex-col items-center justify-center text-center space-y-3">
            <RefreshCw className="h-9 w-9 text-brand animate-spin" />
            <div className="space-y-1">
              <h4 className="text-sm font-bold uppercase tracking-widest text-brand">
                Validando QR y registrando acceso...
              </h4>
              <p className="text-xs text-ink-soft">
                Verificando tu sesión, permiso ENTRADA QR y punto de acceso Val&apos;Quirico.
              </p>
            </div>
          </div>
        )}

        {/* Estado éxito: Acceso registrado */}
        {stage === "SUCCESS" && entry && (
          <div className="rounded-2xl border border-emerald-300 bg-emerald-50/70 p-6 space-y-5 animate-in fade-in duration-300">
            <div className="flex flex-col items-center text-center space-y-2.5">
              <div className="h-16 w-16 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-md">
                <CheckCircle2 className="h-9 w-9" />
              </div>
              <h3 className="text-2xl font-black text-emerald-900 tracking-tight">
                Acceso registrado
              </h3>
              <p className="text-sm font-bold text-ink">{entry.personFullName}</p>
              {entry.wasDuplicatePrevented && (
                <Badge
                  variant="outline"
                  className="rounded-full px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider border-emerald-400 text-emerald-800 bg-white"
                >
                  Entrada ya registrada hace unos segundos
                </Badge>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-white border border-emerald-200 space-y-1">
                <span className="text-[9px] font-extrabold uppercase tracking-widest text-ink-soft flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-emerald-700" />
                  Fecha y hora
                </span>
                <p className="text-sm font-bold text-ink">
                  {new Date(entry.enteredAt).toLocaleString("es-MX", {
                    dateStyle: "medium",
                    timeStyle: "medium",
                    timeZone: "America/Mexico_City",
                  })}
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-white border border-emerald-200 space-y-1">
                <span className="text-[9px] font-extrabold uppercase tracking-widest text-ink-soft flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-emerald-700" />
                  Punto de acceso
                </span>
                <p className="text-sm font-bold text-ink">{entry.accessPointLabel}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-900">
                <ShieldCheck className="h-4 w-4 text-emerald-700" />
                Método: QR general / autónomo
              </span>
              <Button
                type="button"
                variant="outline"
                onClick={handleClose}
                className="h-10 px-6 rounded-full border-emerald-400 bg-white text-emerald-900 hover:bg-emerald-100 text-xs font-bold uppercase tracking-widest"
              >
                Listo
              </Button>
            </div>
          </div>
        )}

        {/* Estado error */}
        {stage === "ERROR" && (
          <div className="rounded-2xl border border-danger/30 bg-danger/5 p-6 text-center space-y-4 animate-in fade-in duration-300">
            <div className="mx-auto h-14 w-14 rounded-full bg-danger/10 text-danger flex items-center justify-center">
              <AlertTriangle className="h-7 w-7" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h4 className="text-base font-bold uppercase tracking-tight text-danger">
                No se registró la entrada
              </h4>
              <p className="text-xs sm:text-sm text-ink-soft leading-relaxed">
                {errorMessage ||
                  "El código QR escaneado no es válido o no cuentas con permiso ENTRADA QR activo."}
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-3 pt-1">
              <Button
                type="button"
                onClick={startScanning}
                className="h-11 px-6 rounded-full bg-brand hover:bg-brand-accent text-white text-xs font-extrabold uppercase tracking-widest gap-2"
              >
                <Camera className="h-4 w-4" />
                Escanear nuevamente
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleClose}
                className="h-11 px-5 rounded-full border-line text-ink text-xs font-bold uppercase tracking-widest"
              >
                Cerrar
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
