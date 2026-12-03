"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";

interface TabletQrDisplayProps {
  qrToken: string | null;
}

const AUTO_REFRESH_INTERVAL_MS = 5 * 60 * 1000; // 5 minutos para reflejar rotaciones del QR oficial

export function TabletQrDisplay({ qrToken }: TabletQrDisplayProps) {
  const router = useRouter();
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!qrToken) {
      setQrDataUrl(null);
      return;
    }

    QRCode.toDataURL(qrToken, {
      width: 1024,
      margin: 0,
      errorCorrectionLevel: "H",
      color: {
        dark: "#141414",
        light: "#ffffff",
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });

    return () => {
      cancelled = true;
    };
  }, [qrToken]);

  // Actualización periódica silenciosa para mantener sincronizado el QR si un administrador lo regenera
  useEffect(() => {
    const interval = setInterval(() => {
      router.refresh();
    }, AUTO_REFRESH_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [router]);

  // Mantener la pantalla activa en tablets compatibles (Screen Wake Lock API)
  useEffect(() => {
    let wakeLock: { release: () => Promise<void> } | null = null;
    const requestWakeLock = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> };
        };
        if (nav.wakeLock) {
          wakeLock = await nav.wakeLock.request("screen");
        }
      } catch {
        // Ignorar si el navegador o dispositivo no soporta Wake Lock
      }
    };

    void requestWakeLock();
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void requestWakeLock();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (wakeLock) {
        void wakeLock.release().catch(() => {});
      }
    };
  }, []);

  return (
    <main className="min-h-screen w-full bg-[#746c65] flex flex-col justify-between items-center select-none overflow-hidden">
      {/* Contenido principal centrado con proporciones del cartel oficial */}
      <div className="flex-1 w-full max-w-2xl px-6 py-8 sm:py-12 flex flex-col items-center justify-center gap-6 sm:gap-8">
        {/* Encabezado INSULAE SERVICIOS CONDOMINALES */}
        <div className="w-full max-w-[380px] sm:max-w-[440px] flex flex-col items-center">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 226.66 78.21"
            className="w-full h-auto drop-shadow-[0_2px_3px_rgba(0,0,0,0.28)]"
            aria-label="INSULAE Servicios Condominales"
            role="img"
          >
            <g fill="#181716">
              <path d="M37.92,11.85c-15.17,0-27.51,12.34-27.51,27.51s12.34,27.51,27.51,27.51,27.51-12.34,27.51-27.51-12.34-27.51-27.51-27.51ZM64.17,39.36c0,14.48-11.78,26.25-26.25,26.25s-26.25-11.78-26.25-26.25,11.78-26.25,26.25-26.25,26.25,11.78,26.25,26.25Z" />
              <path d="M37.92,15.02c-13.42,0-24.34,10.92-24.34,24.34s10.92,24.34,24.34,24.34,24.34-10.92,24.34-24.34-10.92-24.34-24.34-24.34ZM61.32,39.36c0,12.9-10.5,23.4-23.4,23.4s-23.4-10.5-23.4-23.4,10.5-23.4,23.4-23.4,23.4,10.5,23.4,23.4Z" />
              <polygon points="32.41 24.23 28.18 23.09 28.18 22.16 47.65 22.16 47.65 23.09 43.42 24.23 32.41 24.23" />
              <polygon points="43.42 54.5 47.65 55.63 47.65 56.57 28.18 56.57 28.18 55.63 32.41 54.5 43.42 54.5" />
              <polygon points="54.19 29.63 53.05 33.86 53.05 44.87 54.19 49.1 55.13 49.1 55.13 29.63 54.19 29.63" />
              <polygon points="20.71 29.63 20.71 49.1 21.65 49.1 22.79 44.87 22.79 33.86 21.65 29.63 20.71 29.63" />
              <rect x="36.58" y="25.37" width="2.3" height="7.62" />
              <rect x="32.3" y="45.93" width="2.3" height="7.43" />
              <path d="M43.15,25.37h-2.3v8.66h-6.25v-8.66h-2.3v8.66h-8.37v2.3h8.37v1.97h-8.37v2.3h8.37v1.97h-8.37v2.3h12.65v8.48h2.3v-8.48h13.04v-2.3h-8.76v-1.97h8.76v-2.3h-8.76v-1.97h8.76v-2.3h-8.76v-8.66ZM34.6,36.33h1.97v1.97h-1.97v-1.97ZM34.6,42.58v-1.97h1.97v1.97h-1.97ZM40.85,42.58h-1.97v-1.97h1.97v1.97ZM40.85,38.3h-1.97v-1.97h1.97v1.97Z" />
              <rect x="40.85" y="45.94" width="2.3" height="7.41" />
              <circle cx="37.88" cy="19.1" r="1.03" />
              <circle cx="17.68" cy="39.61" r="1.09" />
              <circle cx="58.21" cy="39.6" r="1.03" />
              <circle cx="37.84" cy="59.62" r="1.03" />
              <polygon points="106.45 23.85 109.33 24.42 109.33 39.78 97.97 23.02 91.47 23.02 91.47 23.85 94.38 24.42 94.38 43.93 91.47 44.5 91.47 45.33 98.55 45.33 98.55 44.5 95.64 43.93 95.64 26.09 108.94 45.57 108.98 45.63 110.55 45.63 110.55 24.42 113.47 23.85 113.47 23.02 106.45 23.02 106.45 23.85" />
              <path d="M123.58,31.46c-2.8-1.39-5.22-2.6-5.22-4.54,0-2.11,1.84-3.32,5.04-3.32,1.22,0,4.07.24,4.07,2.48,0,.92-.47,1.57-1.49,2.02l-.09.04.02.1c.19.98,1.01,1.6,2.1,1.6,1.38,0,2.34-1.05,2.34-2.56,0-2.34-2.07-4.7-6.68-4.7-4.85,0-8.1,2.35-8.1,5.84,0,3.13,3.24,4.8,6.37,6.42,3.17,1.63,6.15,3.18,6.15,6.08,0,2.28-2.05,3.75-5.22,3.75s-4.97-1.73-4.97-3.35c0-.94.48-1.6,1.33-1.82l.1-.03v-.1c-.04-1.02-.89-1.72-2.07-1.72-1.46,0-2.52,1.2-2.52,2.86,0,2.11,2.07,5.24,7.76,5.24,5.04,0,8.55-2.69,8.55-6.54s-3.97-6.01-7.48-7.76Z" />
              <path d="M147.76,23.85l2.91.57v12.66c0,4.88-1.99,7.26-6.08,7.26-5.24,0-5.91-3.63-5.91-6.79v-13.13l2.88-.57v-.83h-9.48v.83l2.91.57v13.16c0,5.5,2.81,8.18,8.59,8.18s8.59-2.88,8.59-8.54v-12.79l2.91-.57v-.83h-7.33v.83Z" />
              <polygon points="169.65 44.21 162.34 44.21 162.34 24.42 165.25 23.85 165.25 23.02 155.78 23.02 155.78 23.85 158.69 24.42 158.69 43.93 155.78 44.5 155.78 45.33 172.4 45.33 172.4 38.93 171.63 38.93 169.65 44.21" />
              <path d="M184.77,22.71l-.03-.08h-1.49l-7.81,21.34-2.22.54v.82h6.15v-.83l-2.53-.49,2.07-5.83h7.24l1.91,5.86-2.22.46v.83h8.33v-.83l-2.11-.47-7.3-21.32ZM185.8,37.06h-6.48l3.39-9.48,3.09,9.48Z" />
              <polygon points="212.41 38.87 210.44 44.14 202.54 44.14 202.54 34.71 208.42 34.71 209.42 38.15 210.2 38.15 210.2 30.12 209.42 30.12 208.42 33.56 202.54 33.56 202.54 24.1 210.16 24.1 212.1 29.34 212.9 29.34 212.9 22.98 195.98 22.98 195.98 23.81 198.89 24.37 198.89 43.86 195.98 44.43 195.98 45.26 213.18 45.26 213.18 38.87 212.41 38.87" />
              <polygon points="76.96 23.75 79.77 24.51 86.9 24.51 89.74 23.75 89.74 22.93 76.96 22.93 76.96 23.75" />
              <polygon points="79.8 43.74 76.96 44.5 76.96 45.32 89.74 45.32 89.74 44.5 86.92 43.74 79.8 43.74" />
              <rect x="82.45" y="24.99" width="1.73" height="18.26" />
              <rect x="79.7" y="24.99" width="1.73" height="18.26" />
              <rect x="85.2" y="24.99" width="1.73" height="18.26" />
            </g>
            <text
              x="145"
              y="59.4"
              textAnchor="middle"
              fill="#181716"
              fontSize="6.7"
              fontWeight="700"
              letterSpacing="2.15"
            >
              SERVICIOS CONDOMINALES
            </text>
          </svg>
        </div>

        {/* Línea divisoria blanca */}
        <div className="w-[72%] max-w-md h-[2px] bg-white/90" />

        {/* Tarjeta blanca cuadrada con QR oficial */}
        <div className="bg-white p-6 sm:p-8 shadow-[10px_12px_18px_rgba(0,0,0,0.34)] w-[min(78vw,380px)] sm:w-[min(62vh,420px)] aspect-square flex items-center justify-center">
          {qrDataUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={qrDataUrl}
              alt="Código QR general oficial de acceso de Val'Quirico"
              className="w-full h-full object-contain [image-rendering:pixelated]"
            />
          ) : (
            <div className="text-center px-4 text-xs font-semibold text-neutral-600">
              {qrToken
                ? "Cargando código QR oficial..."
                : "El QR general oficial aún no ha sido inicializado desde el panel de administración."}
            </div>
          )}
        </div>

        {/* Texto inferior en dos líneas */}
        <div className="text-center text-[#f7f6f4] uppercase font-semibold tracking-wide leading-tight space-y-1">
          <p className="text-2xl sm:text-3xl">ESCANEA EL CÓDIGO</p>
          <p className="text-2xl sm:text-3xl">PARA ACCEDER</p>
        </div>
      </div>

      {/* Cenefa arquitectónica inferior */}
      <div
        aria-hidden="true"
        className="w-full h-14 sm:h-20 shrink-0 border-t border-black/30"
        style={{
          backgroundColor: "#423a32",
          backgroundImage:
            "repeating-linear-gradient(60deg, rgba(24,20,17,0.75) 0 4px, transparent 4px 42px), repeating-linear-gradient(-60deg, rgba(24,20,17,0.75) 0 4px, transparent 4px 42px), linear-gradient(180deg, #574d43 0%, #342d27 100%)",
        }}
      />
    </main>
  );
}
