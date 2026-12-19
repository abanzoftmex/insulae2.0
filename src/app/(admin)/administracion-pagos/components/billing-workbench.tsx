"use client";

import { useMemo, useState, useTransition } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  CreditCard,
  FileText,
  Info,
  Lock,
  Receipt,
  ShieldCheck,
  Tag,
  X,
} from "lucide-react";
import type {
  CommercialPackageCode,
  CommercialPackagesCatalogView,
} from "@/shared/application/auth/commercial-packages-catalog";
import type {
  AccountMovement,
  BillingOverviewSnapshot,
  BillingProfileInput,
  MovementStatus,
  PaymentReceipt,
} from "@/modules/billing/domain/billing.types";
import {
  SAT_REGIMENES_FISCALES,
  SAT_USOS_CFDI,
} from "@/modules/billing/domain/sat-catalogs";
import {
  buildPaymentReceiptFromMovement,
  calculateTrialEndDate,
  formatIsoDateEsMx,
  formatMxnCents,
} from "@/modules/billing/domain/billing-rules";
import {
  saveBillingProfileMockAction,
  updateTrialSettingsAction,
} from "../actions";
import { PaymentReceiptTemplate } from "./payment-receipt-template";

interface BillingWorkbenchProps {
  initialSnapshot: BillingOverviewSnapshot;
  catalog: CommercialPackagesCatalogView;
  canManageTrialSettings: boolean;
  canEditBillingProfile: boolean;
}

const LEGAL_URLS = {
  terms: "https://website-insulae.vercel.app/terminos",
  privacy: "https://website-insulae.vercel.app/privacidad",
} as const;

const MOVEMENT_STATUS_META: Record<
  MovementStatus,
  { label: string; badgeClass: string }
> = {
  PENDING: {
    label: "Pendiente",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-800",
  },
  PAID: {
    label: "Pagado",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  REJECTED: {
    label: "Rechazado",
    badgeClass: "border-rose-200 bg-rose-50 text-rose-700",
  },
  CANCELLED: {
    label: "Cancelado",
    badgeClass: "border-slate-200 bg-slate-100 text-slate-700",
  },
  REFUNDED: {
    label: "Reembolsado",
    badgeClass: "border-sky-200 bg-sky-50 text-sky-700",
  },
};

const PACKAGE_VISUAL_SPECS: ReadonlyArray<{
  code: CommercialPackageCode;
  name: string;
  diamonds: 1 | 2 | 3;
  topBarClass: string;
  diamondClass: string;
  badgeClass: string;
}> = [
  {
    code: "BASIC",
    name: "Básico",
    diamonds: 1,
    topBarClass: "border-t-[3px] border-t-emerald-600",
    diamondClass: "text-emerald-600",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  {
    code: "PRO",
    name: "Pro",
    diamonds: 2,
    topBarClass: "border-t-[3px] border-t-sky-600",
    diamondClass: "text-sky-600",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
  },
  {
    code: "PREMIUM",
    name: "Premium",
    diamonds: 3,
    topBarClass: "border-t-[3px] border-t-violet-600",
    diamondClass: "text-violet-600",
    badgeClass: "bg-violet-50 text-violet-700 border-violet-200",
  },
];

function bannerToneClass(
  tone: BillingOverviewSnapshot["summary"]["bannerTone"],
): string {
  switch (tone) {
    case "info":
      return "border-[#c7d7eb] bg-[#eef4fb] text-[#1f3a56]";
    case "warning":
      return "border-amber-300 bg-amber-50 text-amber-950";
    case "danger":
      return "border-rose-300 bg-rose-50 text-rose-950";
    case "success":
      return "border-emerald-300 bg-emerald-50 text-emerald-950";
    case "neutral":
      return "border-[#d8d0c1] bg-white text-[#424242]";
  }
}

export function BillingWorkbench({
  initialSnapshot,
  catalog,
  canManageTrialSettings,
  canEditBillingProfile,
}: BillingWorkbenchProps) {
  const [snapshot, setSnapshot] = useState<BillingOverviewSnapshot>(initialSnapshot);

  // Formulario de datos fiscales (mock validado sin emisión de CFDI)
  const [billingForm, setBillingForm] = useState<BillingProfileInput>(() => {
    const existing = initialSnapshot.billingProfile;
    return {
      contactName: existing?.contactName ?? "",
      rfc: existing?.rfc ?? "",
      invoiceEmail: existing?.invoiceEmail ?? "",
      businessName: existing?.businessName ?? "",
      taxRegimeCode: existing?.taxRegimeCode ?? "601",
      cfdiUseCode: existing?.cfdiUseCode ?? "G03",
      streetAddress: existing?.streetAddress ?? "",
      cityState: existing?.cityState ?? "",
      postalCode: existing?.postalCode ?? "",
      sameFiscalAddress: existing?.sameFiscalAddress ?? true,
      fiscalStreetAddress: existing?.fiscalStreetAddress ?? "",
      fiscalCityState: existing?.fiscalCityState ?? "",
      fiscalPostalCode: existing?.fiscalPostalCode ?? "",
    };
  });
  const [billingErrors, setBillingErrors] = useState<Record<string, string>>({});
  const [billingFeedback, setBillingFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [isSavingBilling, startSavingBilling] = useTransition();

  // Ajustes internos de prueba (solo INSULAE ADMIN)
  const [isEditingTrial, setIsEditingTrial] = useState(false);
  const [trialStartInput, setTrialStartInput] = useState(
    initialSnapshot.trialConfiguration.startDateIso,
  );
  const [trialDaysInput, setTrialDaysInput] = useState(
    String(initialSnapshot.trialConfiguration.trialDays),
  );
  const [trialFeedback, setTrialFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [isSavingTrial, startSavingTrial] = useTransition();

  // Modales informativos (recibo de pago y detalle de paquete)
  const [activeReceipt, setActiveReceipt] = useState<PaymentReceipt | null>(null);
  const [inspectedPackageCode, setInspectedPackageCode] =
    useState<CommercialPackageCode | null>(null);

  const previewTrialEnd = useMemo(() => {
    const parsedDays = Number(trialDaysInput);
    try {
      return calculateTrialEndDate(trialStartInput, parsedDays);
    } catch {
      return null;
    }
  }, [trialStartInput, trialDaysInput]);

  const handleSaveBillingProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditBillingProfile) return;
    setBillingFeedback(null);
    setBillingErrors({});

    startSavingBilling(async () => {
      const res = await saveBillingProfileMockAction(billingForm);
      if (res.success) {
        setSnapshot((prev) => ({
          ...prev,
          billingProfile: res.profile,
          demoReceiptSample: res.demoReceiptSample,
        }));
        setBillingFeedback({
          type: "success",
          message:
            "Datos guardados en modo demostración temporal. La captura fiscal no emite facturas CFDI ni persiste en pasarela real.",
        });
      } else {
        setBillingErrors(res.fieldErrors ?? {});
        setBillingFeedback({
          type: "error",
          message: res.error,
        });
      }
    });
  };

  const handleSaveTrialSettings = (e: React.FormEvent) => {
    e.preventDefault();
    setTrialFeedback(null);

    const parsedDays = Number(trialDaysInput);
    startSavingTrial(async () => {
      const res = await updateTrialSettingsAction({
        startDateIso: trialStartInput,
        trialDays: parsedDays,
      });

      if (res.success) {
        setSnapshot((prev) => ({
          ...prev,
          trialConfiguration: res.configuration,
          trialHistory: [res.auditEntry, ...prev.trialHistory],
          summary: res.summary,
        }));
        setIsEditingTrial(false);
        setTrialFeedback({
          type: "success",
          message:
            "Configuración de prueba actualizada en modo demostración (no modifica suscripciones reales ni permisos).",
        });
      } else {
        setTrialFeedback({
          type: "error",
          message: res.error,
        });
      }
    });
  };

  const handleOpenMovementReceipt = (movement: AccountMovement) => {
    try {
      const receipt = buildPaymentReceiptFromMovement(
        movement,
        snapshot.condominiumName,
        snapshot.billingProfile,
      );
      setActiveReceipt(receipt);
    } catch (error) {
      setBillingFeedback({
        type: "error",
        message:
          error instanceof Error
            ? error.message
            : "No se pudo generar la vista del recibo.",
      });
    }
  };

  const inspectedPackage = inspectedPackageCode
    ? catalog.packages[inspectedPackageCode]
    : null;

  const { cards } = snapshot.summary;
  const topCards = [cards.status, cards.package, cards.startsAt, cards.endsAt];

  return (
    <div className="rounded-2xl bg-[#f8f5ef] border border-[#e7dfd1]/80 p-4 sm:p-6 lg:p-8 shadow-xs space-y-5 text-[#1f2f37]">
      {/* Encabezado principal */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#304854] text-[#d0b685] shadow-xs mt-0.5">
            <CreditCard className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h1 className="font-serif text-2xl sm:text-[28px] font-semibold tracking-tight text-[#1f2f37] leading-tight">
              Administración de pagos (facturación)
            </h1>
            <p className="text-xs text-[#616161] leading-relaxed">
              Consulta el estado de tu prueba gratuita, paquete comercial, datos de facturación y movimientos de{" "}
              <span className="font-semibold text-[#304854]">{snapshot.condominiumName}</span>.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d9ceb8] bg-white px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#304854]">
            <Info className="h-3.5 w-3.5 text-[#b59457]" aria-hidden="true" />
            Modo demostración · Sin cobros reales
          </span>
        </div>
      </div>

      {/* Banner de estado */}
      <div
        role="status"
        className={`rounded-xl border px-4 py-3 text-xs leading-relaxed font-medium ${bannerToneClass(snapshot.summary.bannerTone)}`}
      >
        {snapshot.summary.bannerMessage}
      </div>

      {/* Cuatro tarjetas superiores */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {topCards.map((card) => (
          <div
            key={card.label}
            className={
              card.highlighted
                ? "rounded-xl bg-[#304854] text-white border border-[#304854] p-4 shadow-xs space-y-1.5"
                : "rounded-xl bg-white border border-[#e6dfd2] p-4 shadow-xs space-y-1.5"
            }
          >
            <p
              className={`text-[10px] font-bold uppercase tracking-[0.14em] ${
                card.highlighted ? "text-white/75" : "text-[#707070]"
              }`}
            >
              {card.label}
            </p>
            <p
              className={`text-xl font-semibold tracking-tight ${
                card.highlighted ? "text-white" : "text-[#1f2f37]"
              }`}
            >
              {card.value}
            </p>
            <p
              className={`text-[11px] font-medium ${
                card.highlighted ? "text-[#d0b685]" : "text-[#707070]"
              }`}
            >
              {card.detail}
            </p>
          </div>
        ))}
      </div>

      {/* Fila 1: Método de pago | Datos de facturación */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* Método de pago (modo demostración sin captura ni envío de PAN/CVV) */}
        <section className="overflow-hidden rounded-xl border border-[#e6dfd2] bg-white shadow-xs">
          <div className="bg-[#304854] px-5 py-3 text-white flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold tracking-wide">Método de pago</h2>
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-[#d0b685]">
              Pasarela pendiente
            </span>
          </div>

          <div className="p-5 space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-[#e8dfd0] bg-[#faf7f1] px-3.5 py-2.5 text-[11px] text-[#4a5568]">
              <Lock className="h-4 w-4 shrink-0 text-[#304854] mt-0.5" aria-hidden="true" />
              <p className="leading-snug">
                Pasarela de pago pendiente de configuración. Próximamente podrás registrar tu método de pago.
              </p>
            </div>

            <div className="space-y-3.5" aria-disabled="true">
              <div className="space-y-1">
                <label
                  htmlFor="demo-card-holder"
                  className="block text-[11px] font-medium text-[#616161]"
                >
                  Nombre del titular (como aparece en la tarjeta)
                </label>
                <input
                  id="demo-card-holder"
                  type="text"
                  disabled
                  readOnly
                  value=""
                  placeholder="Titular de la tarjeta (habilitado al conectar pasarela)"
                  className="w-full h-10 rounded-lg border border-[#ded6c8] bg-[#fafafa] px-3 text-xs text-[#707070] placeholder:text-[#9b9b9b] cursor-not-allowed"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="demo-card-number"
                  className="block text-[11px] font-medium text-[#616161]"
                >
                  Número de tarjeta
                </label>
                <input
                  id="demo-card-number"
                  type="text"
                  disabled
                  readOnly
                  value=""
                  placeholder="0000 0000 0000 0000"
                  className="w-full h-10 rounded-lg border border-[#ded6c8] bg-[#fafafa] px-3 text-xs text-[#707070] placeholder:text-[#9b9b9b] cursor-not-allowed"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="demo-card-exp"
                    className="block text-[11px] font-medium text-[#616161]"
                  >
                    Vencimiento
                  </label>
                  <input
                    id="demo-card-exp"
                    type="text"
                    disabled
                    readOnly
                    value=""
                    placeholder="MM/AA"
                    className="w-full h-10 rounded-lg border border-[#ded6c8] bg-[#fafafa] px-3 text-xs text-[#707070] placeholder:text-[#9b9b9b] cursor-not-allowed"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="demo-card-cvv"
                    className="block text-[11px] font-medium text-[#616161]"
                  >
                    CVV
                  </label>
                  <input
                    id="demo-card-cvv"
                    type="text"
                    disabled
                    readOnly
                    value=""
                    placeholder="•••"
                    className="w-full h-10 rounded-lg border border-[#ded6c8] bg-[#fafafa] px-3 text-xs text-[#707070] placeholder:text-[#9b9b9b] cursor-not-allowed"
                  />
                </div>
              </div>
            </div>

            <p className="text-[11px] text-[#707070]">
              Por seguridad solo se guardan los últimos 4 dígitos; el CVV nunca se guarda.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                disabled
                title="Funcionalidad pendiente hasta configurar el proveedor tokenizado de pagos."
                className="inline-flex h-10 items-center justify-center rounded-lg bg-[#304854]/45 px-4 text-xs font-bold text-white cursor-not-allowed"
              >
                Guardar tarjeta
              </button>
              <span className="text-[11px] text-[#707070]">
                Disponible al habilitar la pasarela tokenizada (sin almacenamiento de tarjeta en INSULAE).
              </span>
            </div>
          </div>
        </section>

        {/* Datos de facturación */}
        <section className="overflow-hidden rounded-xl border border-[#e6dfd2] bg-white shadow-xs">
          <div className="bg-[#304854] px-5 py-3 text-white flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold tracking-wide">Datos de facturación</h2>
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-[#d0b685]">
              {canEditBillingProfile ? "Borrador local" : "Solo lectura"}
            </span>
          </div>

          <form onSubmit={handleSaveBillingProfile} className="p-5 space-y-3.5" noValidate>
            {!canEditBillingProfile && (
              <div className="flex items-start gap-2 rounded-xl border border-[#e8dfd0] bg-[#faf7f1] px-3.5 py-2.5 text-[11px] text-[#4a5568]">
                <Lock className="h-4 w-4 shrink-0 text-[#304854] mt-0.5" aria-hidden="true" />
                <p className="leading-snug">
                  Modo solo lectura. Tu rol cuenta con permiso de consulta pero no tiene autorización de edición para modificar los datos fiscales.
                </p>
              </div>
            )}
            <fieldset disabled={!canEditBillingProfile} className="space-y-3.5 disabled:opacity-75">
            <div className="space-y-1">
              <label htmlFor="billing-contact-name" className="block text-[11px] font-medium text-[#616161]">
                Nombre del usuario o contacto
              </label>
              <input
                id="billing-contact-name"
                type="text"
                value={billingForm.contactName}
                onChange={(e) => setBillingForm((p) => ({ ...p, contactName: e.target.value }))}
                placeholder="Ej. María Fernanda López"
                className="w-full h-10 rounded-lg border border-[#ded6c8] bg-white px-3 text-xs text-[#1f2f37] focus:border-[#304854] focus:outline-none"
              />
              {billingErrors.contactName && (
                <p className="text-[11px] text-[#c82014]">{billingErrors.contactName}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="billing-rfc" className="block text-[11px] font-medium text-[#616161]">
                  RFC
                </label>
                <input
                  id="billing-rfc"
                  type="text"
                  maxLength={13}
                  value={billingForm.rfc}
                  onChange={(e) =>
                    setBillingForm((p) => ({ ...p, rfc: e.target.value.toUpperCase() }))
                  }
                  placeholder="XAXX010101000"
                  className="w-full h-10 rounded-lg border border-[#ded6c8] bg-white px-3 text-xs uppercase text-[#1f2f37] focus:border-[#304854] focus:outline-none"
                />
                {billingErrors.rfc && (
                  <p className="text-[11px] text-[#c82014]">{billingErrors.rfc}</p>
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor="billing-email" className="block text-[11px] font-medium text-[#616161]">
                  Correo para facturas
                </label>
                <input
                  id="billing-email"
                  type="email"
                  value={billingForm.invoiceEmail}
                  onChange={(e) => setBillingForm((p) => ({ ...p, invoiceEmail: e.target.value }))}
                  placeholder="facturacion@condominio.mx"
                  className="w-full h-10 rounded-lg border border-[#ded6c8] bg-white px-3 text-xs text-[#1f2f37] focus:border-[#304854] focus:outline-none"
                />
                {billingErrors.invoiceEmail && (
                  <p className="text-[11px] text-[#c82014]">{billingErrors.invoiceEmail}</p>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="billing-business-name" className="block text-[11px] font-medium text-[#616161]">
                Razón social
              </label>
              <input
                id="billing-business-name"
                type="text"
                value={billingForm.businessName}
                onChange={(e) => setBillingForm((p) => ({ ...p, businessName: e.target.value }))}
                placeholder="Ej. Condominio Residencial A.C."
                className="w-full h-10 rounded-lg border border-[#ded6c8] bg-white px-3 text-xs text-[#1f2f37] focus:border-[#304854] focus:outline-none"
              />
              {billingErrors.businessName && (
                <p className="text-[11px] text-[#c82014]">{billingErrors.businessName}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="billing-tax-regime" className="block text-[11px] font-medium text-[#616161]">
                  Régimen fiscal
                </label>
                <select
                  id="billing-tax-regime"
                  value={billingForm.taxRegimeCode}
                  onChange={(e) =>
                    setBillingForm((p) => ({ ...p, taxRegimeCode: e.target.value }))
                  }
                  className="w-full h-10 rounded-lg border border-[#ded6c8] bg-white px-2.5 text-xs text-[#1f2f37] focus:border-[#304854] focus:outline-none"
                >
                  {SAT_REGIMENES_FISCALES.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {billingErrors.taxRegimeCode && (
                  <p className="text-[11px] text-[#c82014]">{billingErrors.taxRegimeCode}</p>
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor="billing-cfdi-use" className="block text-[11px] font-medium text-[#616161]">
                  Uso del CFDI
                </label>
                <select
                  id="billing-cfdi-use"
                  value={billingForm.cfdiUseCode}
                  onChange={(e) =>
                    setBillingForm((p) => ({ ...p, cfdiUseCode: e.target.value }))
                  }
                  className="w-full h-10 rounded-lg border border-[#ded6c8] bg-white px-2.5 text-xs text-[#1f2f37] focus:border-[#304854] focus:outline-none"
                >
                  {SAT_USOS_CFDI.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {billingErrors.cfdiUseCode && (
                  <p className="text-[11px] text-[#c82014]">{billingErrors.cfdiUseCode}</p>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="billing-street" className="block text-[11px] font-medium text-[#616161]">
                Domicilio (calle, número, colonia)
              </label>
              <input
                id="billing-street"
                type="text"
                value={billingForm.streetAddress}
                onChange={(e) => setBillingForm((p) => ({ ...p, streetAddress: e.target.value }))}
                placeholder="Calle, número exterior/interior y colonia"
                className="w-full h-10 rounded-lg border border-[#ded6c8] bg-white px-3 text-xs text-[#1f2f37] focus:border-[#304854] focus:outline-none"
              />
              {billingErrors.streetAddress && (
                <p className="text-[11px] text-[#c82014]">{billingErrors.streetAddress}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="billing-city-state" className="block text-[11px] font-medium text-[#616161]">
                  Ciudad y estado
                </label>
                <input
                  id="billing-city-state"
                  type="text"
                  value={billingForm.cityState}
                  onChange={(e) => setBillingForm((p) => ({ ...p, cityState: e.target.value }))}
                  placeholder="Ej. Puebla, Puebla"
                  className="w-full h-10 rounded-lg border border-[#ded6c8] bg-white px-3 text-xs text-[#1f2f37] focus:border-[#304854] focus:outline-none"
                />
                {billingErrors.cityState && (
                  <p className="text-[11px] text-[#c82014]">{billingErrors.cityState}</p>
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor="billing-postal-code" className="block text-[11px] font-medium text-[#616161]">
                  Código postal
                </label>
                <input
                  id="billing-postal-code"
                  type="text"
                  inputMode="numeric"
                  maxLength={5}
                  value={billingForm.postalCode}
                  onChange={(e) =>
                    setBillingForm((p) => ({
                      ...p,
                      postalCode: e.target.value.replace(/\D/g, "").slice(0, 5),
                    }))
                  }
                  placeholder="72000"
                  className="w-full h-10 rounded-lg border border-[#ded6c8] bg-white px-3 text-xs text-[#1f2f37] focus:border-[#304854] focus:outline-none"
                />
                {billingErrors.postalCode && (
                  <p className="text-[11px] text-[#c82014]">{billingErrors.postalCode}</p>
                )}
              </div>
            </div>

            <label className="flex items-center gap-2 pt-1 text-xs text-[#1f2f37] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={billingForm.sameFiscalAddress}
                onChange={(e) =>
                  setBillingForm((p) => ({ ...p, sameFiscalAddress: e.target.checked }))
                }
                className="h-4 w-4 rounded border-[#cfc6b6] text-[#304854] focus:ring-[#304854]"
              />
              <span>El domicilio fiscal es el mismo</span>
            </label>

            {!billingForm.sameFiscalAddress && (
              <div className="rounded-xl border border-[#e6dfd2] bg-[#faf7f1] p-3.5 space-y-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#304854]">
                  Domicilio fiscal
                </p>
                <div className="space-y-1">
                  <label
                    htmlFor="billing-fiscal-street"
                    className="block text-[11px] font-medium text-[#616161]"
                  >
                    Domicilio fiscal (calle, número, colonia)
                  </label>
                  <input
                    id="billing-fiscal-street"
                    type="text"
                    value={billingForm.fiscalStreetAddress ?? ""}
                    onChange={(e) =>
                      setBillingForm((p) => ({ ...p, fiscalStreetAddress: e.target.value }))
                    }
                    className="w-full h-9 rounded-lg border border-[#ded6c8] bg-white px-3 text-xs text-[#1f2f37] focus:border-[#304854] focus:outline-none"
                  />
                  {billingErrors.fiscalStreetAddress && (
                    <p className="text-[11px] text-[#c82014]">{billingErrors.fiscalStreetAddress}</p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="billing-fiscal-city"
                      className="block text-[11px] font-medium text-[#616161]"
                    >
                      Ciudad y estado fiscal
                    </label>
                    <input
                      id="billing-fiscal-city"
                      type="text"
                      value={billingForm.fiscalCityState ?? ""}
                      onChange={(e) =>
                        setBillingForm((p) => ({ ...p, fiscalCityState: e.target.value }))
                      }
                      className="w-full h-9 rounded-lg border border-[#ded6c8] bg-white px-3 text-xs text-[#1f2f37] focus:border-[#304854] focus:outline-none"
                    />
                    {billingErrors.fiscalCityState && (
                      <p className="text-[11px] text-[#c82014]">{billingErrors.fiscalCityState}</p>
                    )}
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="billing-fiscal-cp"
                      className="block text-[11px] font-medium text-[#616161]"
                    >
                      Código postal fiscal
                    </label>
                    <input
                      id="billing-fiscal-cp"
                      type="text"
                      inputMode="numeric"
                      maxLength={5}
                      value={billingForm.fiscalPostalCode ?? ""}
                      onChange={(e) =>
                        setBillingForm((p) => ({
                          ...p,
                          fiscalPostalCode: e.target.value.replace(/\D/g, "").slice(0, 5),
                        }))
                      }
                      className="w-full h-9 rounded-lg border border-[#ded6c8] bg-white px-3 text-xs text-[#1f2f37] focus:border-[#304854] focus:outline-none"
                    />
                    {billingErrors.fiscalPostalCode && (
                      <p className="text-[11px] text-[#c82014]">{billingErrors.fiscalPostalCode}</p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {billingFeedback && (
              <div
                role={billingFeedback.type === "error" ? "alert" : "status"}
                className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px] ${
                  billingFeedback.type === "success"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                    : "border-rose-200 bg-rose-50 text-rose-900"
                }`}
              >
                {billingFeedback.type === "success" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-700 mt-0.5" />
                )}
                <span>{billingFeedback.message}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="submit"
                disabled={isSavingBilling || !canEditBillingProfile}
                title={
                  canEditBillingProfile
                    ? undefined
                    : "Se requiere permiso de edición para guardar datos fiscales."
                }
                className="inline-flex h-10 items-center justify-center rounded-lg bg-[#304854] px-5 text-xs font-bold text-white hover:bg-[#243741] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {isSavingBilling ? "Validando..." : "Guardar datos"}
              </button>
              <span className="text-[11px] text-[#707070]">
                Captura fiscal independiente (sin emisión automática de CFDI).
              </span>
            </div>
            </fieldset>
          </form>
        </section>
      </div>

      {/* Fila 2: Movimientos de la cuenta | Ajustes de prueba (solo Insulae) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <section
          className={`overflow-hidden rounded-xl border border-[#e6dfd2] bg-white shadow-xs ${
            !canManageTrialSettings ? "lg:col-span-2" : ""
          }`}
        >
          <div className="bg-[#304854] px-5 py-3 text-white flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold tracking-wide">Movimientos de la cuenta</h2>
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-[#d0b685]">
              Histórico inmutable
            </span>
          </div>

          <div className="p-5 space-y-4">
            {snapshot.movements.length === 0 ? (
              <div className="rounded-xl border border-[#ece5d8] bg-[#fdfcfa] px-4 py-7 text-center text-xs text-[#707070]">
                Sin movimientos.
              </div>
            ) : (
              <>
                {/* Tabla en escritorio */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#ece5d8] text-[10px] font-bold uppercase tracking-wider text-[#707070]">
                        <th className="py-2 pr-3">Fecha</th>
                        <th className="py-2 pr-3">Concepto</th>
                        <th className="py-2 pr-3 text-right">Importe</th>
                        <th className="py-2 pr-3 text-center">Estado</th>
                        <th className="py-2 pr-3">Método</th>
                        <th className="py-2 pr-3">Folio / Ref.</th>
                        <th className="py-2 text-right">Recibo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#f1ece2]">
                      {snapshot.movements.map((mov) => {
                        const statusMeta = MOVEMENT_STATUS_META[mov.status];
                        return (
                          <tr key={mov.id}>
                            <td className="py-2.5 pr-3 whitespace-nowrap">
                              {formatIsoDateEsMx(mov.occurredAtIso.slice(0, 10))}
                            </td>
                            <td className="py-2.5 pr-3 font-medium">
                              {mov.concept}
                              {mov.isDemo && (
                                <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-800">
                                  Demo
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">
                              {formatMxnCents(mov.amountCents)}
                            </td>
                            <td className="py-2.5 pr-3 text-center">
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusMeta.badgeClass}`}
                              >
                                {statusMeta.label}
                              </span>
                            </td>
                            <td className="py-2.5 pr-3 text-[#616161]">{mov.paymentMethodSummary}</td>
                            <td className="py-2.5 pr-3 font-mono text-[11px]">{mov.reference}</td>
                            <td className="py-2.5 text-right">
                              {mov.status === "PAID" && mov.receiptFolio ? (
                                <button
                                  type="button"
                                  onClick={() => handleOpenMovementReceipt(mov)}
                                  className="inline-flex items-center gap-1 rounded-md border border-[#d9ceb8] px-2.5 py-1 text-[11px] font-bold text-[#304854] hover:bg-[#f8f5ef] cursor-pointer"
                                >
                                  <Receipt className="h-3 w-3" />
                                  Ver
                                </button>
                              ) : (
                                <span className="text-[#9b9b9b]">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Tarjetas en móvil */}
                <div className="space-y-2.5 md:hidden">
                  {snapshot.movements.map((mov) => {
                    const statusMeta = MOVEMENT_STATUS_META[mov.status];
                    return (
                      <div
                        key={mov.id}
                        className="rounded-xl border border-[#ece5d8] bg-[#fdfcfa] p-3 space-y-2 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-bold text-[#1f2f37]">{mov.concept}</p>
                            <p className="text-[11px] text-[#707070]">
                              {formatIsoDateEsMx(mov.occurredAtIso.slice(0, 10))} · {mov.reference}
                            </p>
                          </div>
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusMeta.badgeClass}`}
                          >
                            {statusMeta.label}
                          </span>
                        </div>
                        <div className="flex items-center justify-between pt-1 border-t border-[#ede8de]">
                          <span className="font-bold tabular-nums">
                            {formatMxnCents(mov.amountCents)}
                          </span>
                          {mov.status === "PAID" && mov.receiptFolio ? (
                            <button
                              type="button"
                              onClick={() => handleOpenMovementReceipt(mov)}
                              className="inline-flex items-center gap-1 rounded-md border border-[#d9ceb8] bg-white px-2.5 py-1 text-[11px] font-bold text-[#304854]"
                            >
                              <Receipt className="h-3 w-3" />
                              Recibo
                            </button>
                          ) : (
                            <span className="text-[11px] text-[#707070]">{mov.paymentMethodSummary}</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[#f1ece2]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#707070] mr-1">
                  Estados futuros:
                </span>
                {(Object.keys(MOVEMENT_STATUS_META) as MovementStatus[]).map((statusKey) => (
                  <span
                    key={statusKey}
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${MOVEMENT_STATUS_META[statusKey].badgeClass}`}
                  >
                    {MOVEMENT_STATUS_META[statusKey].label}
                  </span>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setActiveReceipt(snapshot.demoReceiptSample)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#d9ceb8] bg-white px-3 py-1.5 text-[11px] font-bold text-[#304854] hover:bg-[#f8f5ef] transition-colors cursor-pointer"
              >
                <Receipt className="h-3.5 w-3.5 text-[#b59457]" aria-hidden="true" />
                Ver plantilla de recibo (Demostración)
              </button>
            </div>
          </div>
        </section>

        {/* Ajustes de prueba (exclusivo personal interno INSULAE ADMIN) */}
        {canManageTrialSettings && (
          <section className="overflow-hidden rounded-xl border border-[#e6dfd2] bg-white shadow-xs">
            <div className="bg-[#304854] px-5 py-3 text-white flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold tracking-wide">Ajustes de prueba (solo Insulae)</h2>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-[#d0b685]">
                Uso interno mock
              </span>
            </div>

            <div className="p-5 space-y-4">
              <div className="space-y-2.5 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-12 items-center gap-2">
                  <span className="sm:col-span-5 text-[#707070]">Inicio de la prueba</span>
                  <span className="sm:col-span-7 font-bold text-[#1f2f37] tabular-nums">
                    {formatIsoDateEsMx(snapshot.trialConfiguration.startDateIso)}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-12 items-center gap-2">
                  <span className="sm:col-span-5 text-[#707070]">Días de prueba</span>
                  <span className="sm:col-span-7 font-bold text-[#1f2f37] tabular-nums">
                    {snapshot.trialConfiguration.trialDays}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-12 items-center gap-2">
                  <span className="sm:col-span-5 text-[#707070]">Fin de la prueba</span>
                  <span className="sm:col-span-7 font-bold text-[#1f2f37] tabular-nums">
                    {formatIsoDateEsMx(snapshot.trialConfiguration.endDateIso)}
                  </span>
                </div>
              </div>

              {!isEditingTrial ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setTrialStartInput(snapshot.trialConfiguration.startDateIso);
                      setTrialDaysInput(String(snapshot.trialConfiguration.trialDays));
                      setTrialFeedback(null);
                      setIsEditingTrial(true);
                    }}
                    className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#d9ceb8] bg-white px-3.5 text-xs font-bold text-[#1f2f37] hover:bg-[#f8f5ef] transition-colors cursor-pointer"
                  >
                    <Tag className="h-3.5 w-3.5 text-[#304854]" aria-hidden="true" />
                    Cambiar fechas
                  </button>

                  {snapshot.trialConfiguration.updatedByName && (
                    <span className="text-[11px] text-[#707070]">
                      Último ajuste mock por{" "}
                      <strong className="text-[#304854]">
                        {snapshot.trialConfiguration.updatedByName}
                      </strong>
                    </span>
                  )}
                </div>
              ) : (
                <form
                  onSubmit={handleSaveTrialSettings}
                  className="rounded-xl border border-[#e6dfd2] bg-[#faf7f1] p-4 space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label
                        htmlFor="trial-start-date"
                        className="block text-[11px] font-semibold text-[#424242]"
                      >
                        Fecha de inicio (America/Mexico_City)
                      </label>
                      <input
                        id="trial-start-date"
                        type="date"
                        required
                        value={trialStartInput}
                        onChange={(e) => setTrialStartInput(e.target.value)}
                        className="w-full h-9 rounded-lg border border-[#ded6c8] bg-white px-2.5 text-xs text-[#1f2f37] focus:border-[#304854] focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="trial-days-count"
                        className="block text-[11px] font-semibold text-[#424242]"
                      >
                        Días de prueba (1 - 365)
                      </label>
                      <input
                        id="trial-days-count"
                        type="number"
                        min={1}
                        max={365}
                        required
                        value={trialDaysInput}
                        onChange={(e) => setTrialDaysInput(e.target.value)}
                        className="w-full h-9 rounded-lg border border-[#ded6c8] bg-white px-2.5 text-xs text-[#1f2f37] focus:border-[#304854] focus:outline-none"
                      />
                    </div>
                  </div>

                  <p className="text-[11px] text-[#424242]">
                    Fecha calculada de vencimiento:{" "}
                    <strong className="text-[#304854]">
                      {previewTrialEnd ? formatIsoDateEsMx(previewTrialEnd) : "Fecha o duración inválida"}
                    </strong>
                  </p>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="submit"
                      disabled={isSavingTrial || !previewTrialEnd}
                      className="inline-flex h-9 items-center justify-center rounded-lg bg-[#304854] px-4 text-xs font-bold text-white hover:bg-[#243741] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {isSavingTrial ? "Guardando..." : "Aplicar ajuste de prueba"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingTrial(false)}
                      className="inline-flex h-9 items-center justify-center rounded-lg border border-[#ded6c8] bg-white px-3.5 text-xs font-semibold text-[#424242] hover:bg-[#f2ede3] transition-colors cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              )}

              {trialFeedback && (
                <div
                  role={trialFeedback.type === "error" ? "alert" : "status"}
                  className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-[11px] ${
                    trialFeedback.type === "success"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                      : "border-rose-200 bg-rose-50 text-rose-900"
                  }`}
                >
                  {trialFeedback.type === "success" ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0 text-rose-700 mt-0.5" />
                  )}
                  <span>{trialFeedback.message}</span>
                </div>
              )}

              {snapshot.trialHistory.length > 0 && (
                <div className="pt-2 border-t border-[#f1ece2] space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#707070]">
                    Trazabilidad de ajustes (mock)
                  </p>
                  <ul className="space-y-1 text-[11px] text-[#616161]">
                    {snapshot.trialHistory.slice(0, 3).map((entry) => (
                      <li key={entry.id}>
                        {entry.adjustedByName} ajustó a {formatIsoDateEsMx(entry.newStartDateIso)} +{" "}
                        {entry.newTrialDays} días (vence {formatIsoDateEsMx(entry.newEndDateIso)})
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>
        )}
      </div>

      {/* Fila 3: ¿Deseas cambiar de paquete? | Términos y condiciones */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* Cambio de paquete */}
        <section className="overflow-hidden rounded-xl border border-[#e6dfd2] bg-white shadow-xs">
          <div className="bg-[#304854] px-5 py-3 text-white">
            <h2 className="text-xs font-bold tracking-wide">¿Deseas cambiar de paquete?</h2>
          </div>

          <div className="p-5 space-y-4">
            <p className="text-xs text-[#616161]">
              Conoce lo que incluye cada paquete y contrátalo en insulae.mx.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {PACKAGE_VISUAL_SPECS.map((spec) => {
                const tierSummary = catalog.packages[spec.code];
                return (
                  <button
                    key={spec.code}
                    type="button"
                    onClick={() => setInspectedPackageCode(spec.code)}
                    className={`group text-left rounded-xl border border-[#e6dfd2] bg-white p-4 shadow-2xs hover:border-[#304854]/45 hover:shadow-xs transition-all cursor-pointer flex flex-col justify-between gap-3 ${spec.topBarClass}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1" aria-hidden="true">
                        {Array.from({ length: spec.diamonds }).map((_, idx) => (
                          <span key={idx} className={`text-xs leading-none ${spec.diamondClass}`}>
                            ◆
                          </span>
                        ))}
                      </div>
                      <ArrowUpRight
                        className="h-3.5 w-3.5 text-[#707070] group-hover:text-[#304854] transition-colors"
                        aria-hidden="true"
                      />
                    </div>

                    <div className="space-y-0.5">
                      <p className="text-sm font-bold text-[#1f2f37]">{spec.name}</p>
                      <p className="text-[11px] font-medium text-[#707070] group-hover:text-[#304854]">
                        Ver paquete · {tierSummary.operationalIncluded} módulos
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            <p className="text-[11px] text-[#707070] leading-snug">
              La contratación o cambio efectivo de paquete se habilitará cuando se configure el enlace comercial oficial y la pasarela de pago. Seleccionar un paquete aquí no modifica permisos ni asignaciones del condominio.
            </p>
          </div>
        </section>

        {/* Términos y condiciones */}
        <section className="overflow-hidden rounded-xl border border-[#e6dfd2] bg-white shadow-xs">
          <div className="bg-[#304854] px-5 py-3 text-white">
            <h2 className="text-xs font-bold tracking-wide">Términos y condiciones</h2>
          </div>

          <div className="p-5 space-y-4">
            <p className="text-xs text-[#616161]">
              Consulta los documentos legales de Insulae.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <a
                href={LEGAL_URLS.terms}
                target="_blank"
                rel="noopener noreferrer"
                className="group rounded-xl border border-[#e6dfd2] bg-white p-4 shadow-2xs hover:border-[#304854]/45 hover:shadow-xs transition-all flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#304854] text-white">
                    <FileText className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <ArrowUpRight
                    className="h-3.5 w-3.5 text-[#707070] group-hover:text-[#304854]"
                    aria-hidden="true"
                  />
                </div>
                <div>
                  <p className="text-xs font-bold text-[#1f2f37]">Términos y condiciones</p>
                  <p className="text-[11px] text-[#707070] mt-0.5">Leer en insulae.mx</p>
                </div>
              </a>

              <a
                href={LEGAL_URLS.privacy}
                target="_blank"
                rel="noopener noreferrer"
                className="group rounded-xl border border-[#e6dfd2] bg-white p-4 shadow-2xs hover:border-[#304854]/45 hover:shadow-xs transition-all flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-700 text-white">
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <ArrowUpRight
                    className="h-3.5 w-3.5 text-[#707070] group-hover:text-[#304854]"
                    aria-hidden="true"
                  />
                </div>
                <div>
                  <p className="text-xs font-bold text-[#1f2f37]">Aviso de privacidad</p>
                  <p className="text-[11px] text-[#707070] mt-0.5">Leer en insulae.mx</p>
                </div>
              </a>
            </div>
          </div>
        </section>
      </div>

      {/* Modal: Vista previa del Recibo de Pago */}
      {activeReceipt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Recibo de pago"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
        >
          <div className="relative w-full max-w-2xl rounded-2xl bg-[#f8f5ef] p-4 sm:p-6 shadow-2xl border border-[#e6dfd2] max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-3 mb-4 print:hidden">
              <span className="text-xs font-bold uppercase tracking-wider text-[#304854]">
                Plantilla de Recibo de Pago
              </span>
              <button
                type="button"
                onClick={() => setActiveReceipt(null)}
                aria-label="Cerrar recibo"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#ded6c8] bg-white text-[#424242] hover:bg-[#f2ede3] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <PaymentReceiptTemplate receipt={activeReceipt} />
          </div>
        </div>
      )}

      {/* Modal: Consulta del contenido del paquete desde el catálogo comercial centralizado */}
      {inspectedPackage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Detalle del paquete ${inspectedPackage.definition.name}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
        >
          <div className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl border border-[#e6dfd2] overflow-hidden max-h-[90vh] flex flex-col">
            <div className="bg-[#304854] px-5 py-4 text-white flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#d0b685]">
                  {inspectedPackage.definition.cumulativeLabel}
                </p>
                <h3 className="text-lg font-bold tracking-tight">
                  Paquete {inspectedPackage.definition.name}
                </h3>
                <p className="text-xs text-white/80 mt-0.5">
                  {inspectedPackage.definition.tagline}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedPackageCode(null)}
                aria-label="Cerrar detalle del paquete"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-700">
                  {inspectedPackage.operationalIncluded} módulos operativos
                </span>
                {inspectedPackage.definition.kind === "CUMULATIVE" &&
                  (inspectedPackage.definition.rank ?? 1) > 1 && (
                  <span className="rounded-full border border-[#ded6c8] bg-[#f8f5ef] px-3 py-1 text-[11px] font-semibold text-[#304854]">
                    {inspectedPackage.exclusiveTotal} exclusivos · {inspectedPackage.inheritedTotal} heredados
                  </span>
                )}
                {inspectedPackage.futureIncluded > 0 && (
                  <span className="rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-600">
                    +{inspectedPackage.futureIncluded} próximos (no disponibles aún)
                  </span>
                )}
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] text-amber-950">
                Consulta comercial informativa proveniente del catálogo centralizado. La URL directa de contratación en <code className="font-mono">insulae.mx</code> y el cambio automático de paquete están pendientes de habilitarse con la pasarela real.
              </div>

              <div className="space-y-3">
                {inspectedPackage.sections.map((sec) => (
                  <div key={sec.section} className="rounded-xl border border-[#ece5d8] overflow-hidden">
                    <div className="bg-[#f8f5ef] px-3.5 py-2 text-[10px] font-extrabold uppercase tracking-wider text-[#304854] border-b border-[#ece5d8]">
                      {sec.section}
                    </div>
                    <ul className="divide-y divide-[#f4efe5]">
                      {sec.groups.flatMap((grp) =>
                        grp.items.map((entry) => (
                          <li
                            key={entry.module.id}
                            className="px-3.5 py-2 flex items-center justify-between gap-2"
                          >
                            <div>
                              <span className="font-semibold text-[#1f2f37]">
                                {entry.module.displayName}
                              </span>
                              {grp.groupName && (
                                <span className="ml-2 text-[10px] text-[#707070]">
                                  ({grp.groupName})
                                </span>
                              )}
                            </div>
                            {!entry.module.isImplemented ? (
                              <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 shrink-0">
                                Próximamente
                              </span>
                            ) : (
                              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 shrink-0">
                                {entry.origin === "exclusive" &&
                                inspectedPackage.definition.kind === "CUMULATIVE" &&
                                (inspectedPackage.definition.rank ?? 1) > 1
                                  ? entry.originLabel
                                  : "Incluido"}
                              </span>
                            )}
                          </li>
                        )),
                      )}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
