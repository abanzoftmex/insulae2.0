"use client";

import Image from "next/image";
import { AlertTriangle, Printer } from "lucide-react";
import type { PaymentReceipt } from "@/modules/billing/domain/billing.types";

interface PaymentReceiptTemplateProps {
  receipt: PaymentReceipt;
  showPrintButton?: boolean;
}

export function PaymentReceiptTemplate({
  receipt,
  showPrintButton = true,
}: PaymentReceiptTemplateProps) {
  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-[#e6dfd2] p-6 sm:p-8 shadow-sm text-[#1f2f37] print:shadow-none print:border-0 print:p-0">
        {/* Encabezado logotipo y folio */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <Image
              src={receipt.issuer.logoPath}
              alt={`${receipt.issuer.brandName} ${receipt.issuer.tagline}`}
              width={184}
              height={54}
              unoptimized
              className="h-12 w-auto object-contain"
            />
          </div>

          <div className="sm:text-right space-y-0.5">
            <h3 className="font-serif text-2xl sm:text-[28px] font-semibold leading-tight text-[#304854]">
              Recibo de pago
            </h3>
            <p className="text-xs text-[#616161]">
              Folio{" "}
              <span className="font-bold text-[#1f2f37] tracking-tight">
                {receipt.folio}
              </span>
            </p>
            <p className="text-xs text-[#616161]">{receipt.issuedAtFormatted}</p>
          </div>
        </div>

        {/* Línea divisoria dorada */}
        <div className="h-[2px] w-full bg-[#d0b685] my-5" />

        {/* Aviso obligatorio cuando el recibo es una muestra de demostración */}
        {receipt.isDemo && (
          <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-amber-950">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" aria-hidden="true" />
            <div className="text-[11px] leading-snug">
              <p className="font-extrabold uppercase tracking-wider text-amber-900">
                DEMOSTRACIÓN · SIN VALIDEZ FISCAL
              </p>
              <p className="mt-0.5 text-amber-900/90">
                Plantilla de ejemplo con datos simulados. No representa un cobro real ni dinero recibido.
              </p>
            </div>
          </div>
        )}

        {/* Recibimos de */}
        <div className="space-y-1 mb-5">
          <p className="text-xs text-[#616161]">Recibimos de</p>
          <p className="text-lg sm:text-xl font-bold text-[#1f2f37] tracking-tight">
            {receipt.receivedFrom}
          </p>
        </div>

        {/* Caja de importe pagado */}
        <div className="rounded-xl bg-[#304854] px-5 py-4 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#d0b685]">
            IMPORTE PAGADO
          </span>
          <span className="font-serif text-2xl sm:text-3xl font-semibold text-[#d0b685] tabular-nums">
            {receipt.amountFormatted}
          </span>
        </div>

        {/* Detalle del recibo */}
        <div className="divide-y divide-[#ede8de] text-xs border-b border-[#ede8de]">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 py-3">
            <span className="sm:col-span-4 text-[#616161]">Concepto</span>
            <span className="sm:col-span-8 font-bold text-[#1f2f37]">{receipt.concept}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 py-3">
            <span className="sm:col-span-4 text-[#616161]">Referencia</span>
            <span className="sm:col-span-8 font-bold text-[#1f2f37]">{receipt.reference}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 py-3">
            <span className="sm:col-span-4 text-[#616161]">Documento base</span>
            <span className="sm:col-span-8 font-bold text-[#1f2f37]">{receipt.baseDocument}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 py-3">
            <span className="sm:col-span-4 text-[#616161]">Forma de pago</span>
            <span className="sm:col-span-8 font-bold text-[#1f2f37]">{receipt.paymentMethodLabel}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 py-3">
            <span className="sm:col-span-4 text-[#616161]">Facturar a</span>
            <span className="sm:col-span-8 font-bold text-[#1f2f37] break-words">
              {receipt.billingRecipientLabel}
            </span>
          </div>
        </div>

        {/* Nota legal obligatoria */}
        <p className="mt-5 text-[11px] leading-relaxed text-[#616161]">
          {receipt.billingEmailNote || receipt.fiscalDisclaimer}
        </p>

        {/* Pie institucional con datos confirmados en el proyecto */}
        <div className="mt-6 pt-4 border-t border-[#ede8de] text-center text-[11px] text-[#707070]">
          {receipt.issuer.footerLine}
        </div>
      </div>

      {showPrintButton && (
        <div className="flex justify-end print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg border border-[#d6cdbe] bg-white px-4 py-2 text-xs font-bold text-[#304854] hover:bg-[#f8f5ef] transition-colors cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Imprimir / Guardar PDF
          </button>
        </div>
      )}
    </div>
  );
}
