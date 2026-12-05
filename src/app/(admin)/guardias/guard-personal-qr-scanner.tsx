"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import {
  QrCode,
  Camera,
  CameraOff,
  CheckCircle2,
  AlertTriangle,
  UserCheck,
  Building2,
  Mail,
  Phone,
  IdCard,
  ShieldCheck,
  RefreshCw,
  Clock,
  Upload,
  X,
  Hash,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type {
  RegisteredEntryConfirmation,
  ScannedPersonSnapshot,
} from "@/modules/access-control";
import { registerQrEntryAction, verifyQrForGuardAction } from "./actions";

type GuardStage =
  | "IDLE"
  | "SCANNING"
  | "VERIFYING"
  | "IDENTIFIED"
  | "SUCCESS"
  | "ERROR";

interface GuardPersonalQrScannerProps {
  guardName: string;
  canRegisterEntry: boolean;
}

export function GuardPersonalQrScanner({
  guardName,
  canRegisterEntry,
}: GuardPersonalQrScannerProps) {
  const [stage, setStage] = useState<GuardStage>("IDLE");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [person, setPerson] = useState<ScannedPersonSnapshot | null>(null);
  const [registeredEntry, setRegisteredEntry] =
    useState<RegisteredEntryConfirmation | null>(null);
  const [isRegistering, setIsRegistering] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const isProcessingScanRef = useRef(false);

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

  const processDecodedQr = useCallback(
    async (rawQrText: string) => {
      if (isProcessingScanRef.current) return;
      isProcessingScanRef.current = true;
      stopCamera();
      setStage("VERIFYING");
      setErrorMessage(null);
      setCameraError(null);

      try {
        const res = await verifyQrForGuardAction(rawQrText);
        if (res.ok && res.person) {
          setPerson(res.person);
          setStage("IDENTIFIED");
        } else {
          setPerson(null);
          setErrorMessage(
            res.message ||
              "El código QR no es válido, fue revocado o no corresponde a una persona registrada.",
          );
          setStage("ERROR");
        }
      } catch {
        setPerson(null);
        setErrorMessage("Ocurrió un error al validar el código QR con el servidor.");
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
            inversionAttempts: "dontInvert",
          });
          if (code && code.data && code.data.trim().length > 0) {
            void processDecodedQr(code.data.trim());
            return;
          }
        }
      }
    }

    rafRef.current = requestAnimationFrame(scanVideoFrame);
  }, [processDecodedQr]);

  const startScanning = useCallback(async () => {
    stopCamera();
    isProcessingScanRef.current = false;
    setPerson(null);
    setRegisteredEntry(null);
    setErrorMessage(null);
    setCameraError(null);
    setStage("SCANNING");

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      setCameraError(
        "Este dispositivo o navegador no permite el acceso directo a la cámara (verifica que estés conectado por HTTPS o localhost).",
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
          "El permiso de cámara fue denegado. Autoriza el acceso a la cámara en tu navegador y vuelve a intentarlo.",
        );
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setCameraError(
          "No se detectó ninguna cámara disponible en este dispositivo.",
        );
      } else {
        setCameraError(
          "No fue posible iniciar la cámara del dispositivo. Comprueba que ninguna otra aplicación la esté utilizando.",
        );
      }
    }
  }, [scanVideoFrame, stopCamera]);

  const handleImageFileScan = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        setErrorMessage("No se pudo procesar la imagen seleccionada.");
        setStage("ERROR");
        return;
      }
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imageData.data, imageData.width, imageData.height);
      if (decoded && decoded.data && decoded.data.trim()) {
        void processDecodedQr(decoded.data.trim());
      } else {
        stopCamera();
        setErrorMessage(
          "No se detectó un código QR válido en la imagen seleccionada.",
        );
        setStage("ERROR");
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      stopCamera();
      setErrorMessage("El archivo seleccionado no es una imagen válida.");
      setStage("ERROR");
    };

    img.src = objectUrl;
  };

  const handleConfirmEntry = async () => {
    if (!person || isRegistering) return;
    setIsRegistering(true);
    setErrorMessage(null);

    try {
      const res = await registerQrEntryAction(person.scanSessionToken);
      if (res.ok && res.entry) {
        setRegisteredEntry(res.entry);
        setStage("SUCCESS");
      } else {
        setErrorMessage(
          res.message || "No se pudo registrar la entrada. Intenta escanear de nuevo.",
        );
        setStage("ERROR");
      }
    } catch {
      setErrorMessage("Error de comunicación al registrar la entrada.");
      setStage("ERROR");
    } finally {
      setIsRegistering(false);
    }
  };

  const handleResetToHome = () => {
    stopCamera();
    setPerson(null);
    setRegisteredEntry(null);
    setErrorMessage(null);
    setCameraError(null);
    setStage("IDLE");
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {/* Estado 1: Pantalla principal operativa "Leer QR" */}
      {stage === "IDLE" && (
        <Card className="border-transparent shadow-layered overflow-hidden">
          <CardHeader className="px-5 py-4 border-b border-brand/40 bg-brand">
            <CardTitle className="text-xs font-bold uppercase tracking-widest text-white flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#e5c58d]" />
                Acceso Asistido · Escáner de Guardia
              </span>
              <span className="text-[10px] font-semibold text-white/85">
                Guardia: {guardName}
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6 sm:p-10 flex flex-col items-center text-center space-y-6">
            <div className="h-24 w-24 rounded-3xl bg-brand-mint/25 border border-brand-mint/50 flex items-center justify-center text-brand shadow-xs">
              <QrCode className="h-12 w-12 stroke-[1.75]" />
            </div>

            <div className="space-y-2 max-w-md">
              <h2 className="text-xl sm:text-2xl font-bold text-ink tracking-tight uppercase">
                Identificación por QR Personal
              </h2>
              <p className="text-xs sm:text-sm text-ink-soft leading-relaxed">
                Escanea el código QR personal del residente o visitante para consultar sus
                datos en el directorio y confirmar manualmente su entrada a Val&apos;Quirico.
              </p>
            </div>

            <Button
              type="button"
              onClick={startScanning}
              className="w-full sm:w-auto min-w-[260px] h-14 px-8 rounded-full bg-brand hover:bg-brand-accent text-white text-sm font-extrabold uppercase tracking-widest gap-3 shadow-lg shadow-brand-deep/20 active:scale-95 transition-all"
            >
              <Camera className="h-5 w-5" />
              Leer QR personal
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Estado 2: Lector de cámara activo */}
      {stage === "SCANNING" && (
        <Card className="border-transparent shadow-layered overflow-hidden">
          <CardHeader className="px-5 py-4 border-b border-brand/40 bg-brand flex flex-row items-center justify-between">
            <CardTitle className="text-xs font-bold uppercase tracking-widest text-white flex items-center gap-2">
              <Camera className="h-4 w-4" />
              Escaneando QR Personal
            </CardTitle>
            <button
              type="button"
              onClick={handleResetToHome}
              className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-white hover:bg-white/25 transition-colors"
            >
              <X className="h-3.5 w-3.5" /> Cancelar
            </button>
          </CardHeader>

          <CardContent className="p-5 sm:p-6 space-y-5">
            {!cameraError ? (
              <div className="relative overflow-hidden rounded-2xl border-2 border-brand bg-black aspect-[4/3] max-h-[420px] mx-auto flex items-center justify-center">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="h-full w-full object-cover"
                />
                <canvas ref={canvasRef} className="hidden" />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-8">
                  <div className="h-52 w-52 sm:h-60 sm:w-60 rounded-2xl border-2 border-[#e5c58d] shadow-[0_0_0_9999px_rgba(0,0,0,0.42)]" />
                </div>
                <div className="absolute bottom-3 inset-x-3 text-center">
                  <span className="inline-block rounded-full bg-black/70 px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white">
                    Coloca el código QR personal dentro del recuadro
                  </span>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-danger/30 bg-danger/5 p-5 text-center space-y-4">
                <div className="mx-auto h-12 w-12 rounded-full bg-danger/10 text-danger flex items-center justify-center">
                  <CameraOff className="h-6 w-6" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-danger">
                    Cámara no disponible
                  </h3>
                  <p className="text-xs text-ink-soft max-w-md mx-auto leading-relaxed">
                    {cameraError}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <Button
                    type="button"
                    onClick={startScanning}
                    className="h-10 px-5 rounded-full bg-brand text-white text-xs font-bold uppercase tracking-widest gap-2"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Reintentar cámara
                  </Button>
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-line">
              <p className="text-[11px] text-ink-soft">
                ¿El dispositivo no tiene cámara o deseas validar una imagen QR?
              </p>
              <label className="inline-flex items-center gap-2 h-9 px-4 rounded-full border border-line bg-canvas hover:bg-line/40 text-ink text-[10px] font-bold uppercase tracking-widest cursor-pointer transition-colors shrink-0">
                <Upload className="h-3.5 w-3.5 text-brand" />
                <span>Leer desde imagen QR</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageFileScan}
                  className="sr-only"
                />
              </label>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Estado 3: Verificando QR en backend */}
      {stage === "VERIFYING" && (
        <Card className="border-transparent shadow-layered">
          <CardContent className="p-10 flex flex-col items-center justify-center text-center space-y-4">
            <RefreshCw className="h-10 w-10 text-brand animate-spin" />
            <div className="space-y-1">
              <h3 className="text-sm font-bold uppercase tracking-widest text-brand">
                Verificando identidad...
              </h3>
              <p className="text-xs text-ink-soft">
                Consultando credenciales y asignaciones vigentes en el directorio.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Estado 4: Persona identificada -> Confirmación explícita de entrada */}
      {stage === "IDENTIFIED" && person && (
        <Card className="border-transparent shadow-layered overflow-hidden animate-in fade-in duration-300">
          <CardHeader className="px-5 py-4 border-b border-brand/40 bg-brand flex flex-row items-center justify-between">
            <CardTitle className="text-xs font-bold uppercase tracking-widest text-white flex items-center gap-2">
              <UserCheck className="h-4 w-4" />
              Persona Identificada
            </CardTitle>
            <Badge
              variant="success"
              className="rounded-full px-3 py-1 text-[9px] font-bold uppercase tracking-widest"
            >
              QR Válido
            </Badge>
          </CardHeader>

          <CardContent className="p-5 sm:p-6 space-y-6">
            <div className="rounded-xl border border-brand-mint/50 bg-brand-mint/15 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-brand block">
                  Confirmación de acceso requerida
                </span>
                <h2 className="text-xl sm:text-2xl font-bold text-ink leading-tight mt-0.5">
                  {person.fullName}
                </h2>
                {person.directoryRefLabel && (
                  <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-ink-soft">
                    <Hash className="h-3 w-3 text-brand" />
                    ID Directorio: {person.directoryRefLabel}
                  </span>
                )}
              </div>
              <Badge
                variant="brand"
                className="w-fit rounded-full px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-widest"
              >
                {person.apolfapLabel}
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="p-3.5 rounded-xl bg-canvas border border-line/70 space-y-1">
                <span className="text-[9px] font-extrabold uppercase tracking-widest text-ink-soft flex items-center gap-1.5">
                  <IdCard className="h-3.5 w-3.5 text-brand" />
                  Tipo de persona
                </span>
                <p className="text-sm font-bold text-ink">{person.personTypeLabel}</p>
              </div>

              <div className="p-3.5 rounded-xl bg-canvas border border-line/70 space-y-1">
                <span className="text-[9px] font-extrabold uppercase tracking-widest text-ink-soft flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-brand" />
                  Tipo de registro
                </span>
                <p className="text-sm font-bold text-ink">
                  {person.registrationTypeLabel}
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-canvas border border-line/70 space-y-1 sm:col-span-2">
                <span className="text-[9px] font-extrabold uppercase tracking-widest text-ink-soft flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-brand" />
                  APOL/FAPA a la que pertenece
                </span>
                <p className="text-base font-extrabold text-brand">
                  {person.apolfapLabel}
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-canvas border border-line/70 space-y-1">
                <span className="text-[9px] font-extrabold uppercase tracking-widest text-ink-soft flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-brand" />
                  Correo electrónico
                </span>
                <p className="text-xs sm:text-sm font-semibold text-ink break-all">
                  {person.emailLabel}
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-canvas border border-line/70 space-y-1">
                <span className="text-[9px] font-extrabold uppercase tracking-widest text-ink-soft flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 text-brand" />
                  Teléfono
                </span>
                <p className="text-xs sm:text-sm font-semibold text-ink">
                  {person.phoneLabel}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-950 font-medium">
              Se registrará la entrada de{" "}
              <strong className="font-bold">{person.fullName}</strong> (
              <strong className="font-bold">{person.apolfapLabel}</strong>) con la
              fecha y hora actual del servidor a nombre del guardia{" "}
              <strong className="font-bold">{guardName}</strong>.
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
              {canRegisterEntry ? (
                <Button
                  type="button"
                  disabled={isRegistering}
                  onClick={handleConfirmEntry}
                  className="flex-1 h-12 rounded-full bg-brand hover:bg-brand-accent text-white text-xs sm:text-sm font-extrabold uppercase tracking-widest gap-2 shadow-md shadow-brand-deep/20"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {isRegistering ? "Registrando entrada..." : "Registrar entrada"}
                </Button>
              ) : (
                <div className="flex-1 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-xs font-bold text-danger text-center">
                  Tu rol tiene permiso solo de lectura en Guardias y no puede registrar
                  entradas.
                </div>
              )}
              <Button
                type="button"
                variant="outline"
                disabled={isRegistering}
                onClick={startScanning}
                className="h-12 px-6 rounded-full border-line text-ink text-xs font-bold uppercase tracking-widest"
              >
                Leer otro QR
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Estado 5: Entrada registrada con éxito */}
      {stage === "SUCCESS" && registeredEntry && (
        <Card className="border-transparent shadow-layered overflow-hidden animate-in fade-in duration-300">
          <CardHeader className="px-5 py-4 border-b border-emerald-700/30 bg-emerald-700">
            <CardTitle className="text-xs font-bold uppercase tracking-widest text-white flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4" />
              Entrada Registrada Correctamente
            </CardTitle>
          </CardHeader>

          <CardContent className="p-6 space-y-6">
            <div className="flex flex-col items-center text-center space-y-2">
              <div className="h-16 w-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
                <CheckCircle2 className="h-9 w-9" />
              </div>
              <h2 className="text-xl font-bold text-ink">
                {registeredEntry.personFullName}
              </h2>
              <Badge
                variant="brand"
                className="rounded-full px-3.5 py-1 text-[10px] font-bold uppercase tracking-widest"
              >
                APOL/FAPA: {registeredEntry.apolfapSnapshot}
              </Badge>
              {registeredEntry.wasDuplicatePrevented && (
                <Badge
                  variant="outline"
                  className="rounded-full px-3 py-0.5 text-[9px] font-bold uppercase tracking-widest border-amber-400 text-amber-800 bg-amber-50"
                >
                  Entrada ya registrada hace unos segundos (duplicado evitado)
                </Badge>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-canvas border border-line/70 space-y-1">
                <span className="text-[9px] font-extrabold uppercase tracking-widest text-ink-soft flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-brand" />
                  Fecha y hora registrada
                </span>
                <p className="text-sm font-bold text-ink">
                  {new Date(registeredEntry.enteredAt).toLocaleString("es-MX", {
                    dateStyle: "medium",
                    timeStyle: "medium",
                    timeZone: "America/Mexico_City",
                  })}
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-canvas border border-line/70 space-y-1">
                <span className="text-[9px] font-extrabold uppercase tracking-widest text-ink-soft flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-brand" />
                  Guardia que registró
                </span>
                <p className="text-sm font-bold text-ink">
                  {registeredEntry.guardFullName}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <Button
                type="button"
                onClick={startScanning}
                className="flex-1 h-12 rounded-full bg-brand hover:bg-brand-accent text-white text-xs sm:text-sm font-extrabold uppercase tracking-widest gap-2 shadow-md"
              >
                <Camera className="h-4 w-4" />
                Leer siguiente QR
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleResetToHome}
                className="h-12 px-6 rounded-full border-line text-ink text-xs font-bold uppercase tracking-widest"
              >
                Pantalla principal
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Estado 6: QR inválido, revocado o error */}
      {stage === "ERROR" && (
        <Card className="border-transparent shadow-layered overflow-hidden animate-in fade-in duration-300">
          <CardHeader className="px-5 py-4 border-b border-danger/30 bg-danger">
            <CardTitle className="text-xs font-bold uppercase tracking-widest text-white flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" />
              Acceso No Autorizado · QR Inválido
            </CardTitle>
          </CardHeader>

          <CardContent className="p-6 text-center space-y-5">
            <div className="mx-auto h-16 w-16 rounded-full bg-danger/10 text-danger flex items-center justify-center">
              <AlertTriangle className="h-8 w-8" />
            </div>

            <div className="space-y-2 max-w-md mx-auto">
              <h3 className="text-base font-bold uppercase tracking-tight text-danger">
                No es posible registrar la entrada
              </h3>
              <p className="text-xs sm:text-sm text-ink-soft leading-relaxed">
                {errorMessage ||
                  "El código QR escaneado no es válido, fue revocado o no pertenece a una persona activa del directorio."}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
              <Button
                type="button"
                onClick={startScanning}
                className="h-12 px-7 rounded-full bg-brand hover:bg-brand-accent text-white text-xs font-extrabold uppercase tracking-widest gap-2"
              >
                <Camera className="h-4 w-4" />
                Intentar leer QR nuevamente
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleResetToHome}
                className="h-12 px-6 rounded-full border-line text-ink text-xs font-bold uppercase tracking-widest"
              >
                Volver al inicio
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
