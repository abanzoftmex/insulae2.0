import { AlertCircle, ShieldCheck, Smartphone } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const GENERAL_QR_STEPS = [
  <>
    El residente abre su perfil del <strong className="text-ink">Directorio</strong>{" "}
    desde su dispositivo.
  </>,
  <>Selecciona la función para escanear QR de acceso.</>,
  <>
    Escanea el <strong className="text-ink">QR general</strong> colocado en la
    entrada.
  </>,
  <>El sistema identifica al usuario autenticado.</>,
  <>Se registra su propia entrada en el historial de accesos.</>,
];

const GUARD_SCANNER_STEPS = [
  <>
    El residente presenta su <strong className="text-ink">QR personal</strong>{" "}
    (desde su celular o impreso).
  </>,
  <>El guardia escanea el código desde esta pantalla.</>,
  <>El sistema identifica a la persona y muestra sus datos.</>,
  <>El guardia verifica la información.</>,
  <>
    Presiona <strong className="text-ink">«Registrar entrada»</strong> para
    confirmar.
  </>,
  <>
    La entrada queda registrada con la identidad del residente y del guardia que
    realizó la operación.
  </>,
];

export function GeneralQrInstructionsCard() {
  return (
    <Card className="border-emerald-700/20 shadow-xs overflow-hidden print:hidden">
      <CardHeader className="px-5 py-3.5 border-b border-emerald-700/15 bg-emerald-50/70">
        <CardTitle className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-emerald-950 flex items-center gap-2">
          <Smartphone className="h-4 w-4 text-emerald-700 shrink-0" />
          ¿Cómo funciona el acceso autónomo con QR general?
        </CardTitle>
      </CardHeader>

      <CardContent className="p-5 space-y-4">
        <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5">
          {GENERAL_QR_STEPS.map((step, index) => (
            <li
              key={index}
              className="flex items-start gap-2.5 text-xs sm:text-[13px] text-ink-soft leading-relaxed"
            >
              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-700/10 text-[11px] font-extrabold text-emerald-800 tabular-nums">
                {index + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>

        <div className="rounded-xl border border-emerald-700/20 bg-emerald-50/60 p-3.5 flex items-start gap-2.5 text-xs text-emerald-950 leading-relaxed">
          <AlertCircle className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
          <p>
            <strong className="font-extrabold">Importante:</strong> El{" "}
            <strong className="font-bold">QR general</strong> es el mismo para todos.
            Cada usuario debe iniciar sesión desde su propia cuenta con permiso{" "}
            <strong className="font-bold">ENTRADA QR</strong> para que el sistema
            registre su propia entrada.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

export function GuardScannerInstructionsCard() {
  return (
    <Card className="mx-auto max-w-2xl border-brand/20 shadow-xs overflow-hidden print:hidden">
      <CardHeader className="px-5 py-3.5 border-b border-brand/15 bg-brand/5">
        <CardTitle className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-brand flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-brand shrink-0" />
          ¿Cómo registrar una entrada con QR personal?
        </CardTitle>
      </CardHeader>

      <CardContent className="p-5 space-y-4">
        <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5">
          {GUARD_SCANNER_STEPS.map((step, index) => (
            <li
              key={index}
              className="flex items-start gap-2.5 text-xs sm:text-[13px] text-ink-soft leading-relaxed"
            >
              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand/10 text-[11px] font-extrabold text-brand tabular-nums">
                {index + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>

        <div className="rounded-xl border border-amber-500/30 bg-amber-50/80 p-3.5 flex items-start gap-2.5 text-xs text-amber-950 leading-relaxed">
          <AlertCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
          <p>
            <strong className="font-extrabold">Importante:</strong> Verifica siempre
            los datos de la persona antes de confirmar. La lectura del QR personal
            por sí sola nunca registra una entrada hasta que presiones{" "}
            <strong className="font-bold">«Registrar entrada»</strong>.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
