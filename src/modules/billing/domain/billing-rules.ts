import type {
  AccountMovement,
  BillingProfile,
  BillingProfileInput,
  PaymentReceipt,
  ReceiptIssuerInfo,
  SubscriptionSummary,
  TrialConfiguration,
} from "./billing.types";
import { isValidSatRegimenFiscal, isValidSatUsoCfdi } from "./sat-catalogs";

export const BILLING_TIME_ZONE = "America/Mexico_City";

export const CONFIRMED_INSULAE_ISSUER: ReceiptIssuerInfo = {
  brandName: "INSULAE",
  tagline: "GESTIÓN CONDOMINAL",
  logoPath: "/images/logo_insulae.svg",
  footerLine: "INSULAE · Gestión Condominal",
};

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const RFC_SAT_RE = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const POSTAL_CODE_RE = /^\d{5}$/;

export function getTodayIsoMexicoCity(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: BILLING_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  return `${year}-${month}-${day}`;
}

export function isValidIsoDate(isoDate: string): boolean {
  const match = ISO_DATE_RE.exec(isoDate.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

function parseIsoDateToUtcMs(isoDate: string): number {
  const trimmed = isoDate.trim();
  if (!isValidIsoDate(trimmed)) {
    throw new Error(`Fecha inválida (se esperaba YYYY-MM-DD): ${isoDate}`);
  }
  const [y, m, d] = trimmed.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  if (!Number.isInteger(days)) {
    throw new Error("La cantidad de días debe ser un número entero.");
  }
  const baseMs = parseIsoDateToUtcMs(isoDate);
  const result = new Date(baseMs + days * 86_400_000);
  const y = result.getUTCFullYear();
  const m = String(result.getUTCMonth() + 1).padStart(2, "0");
  const d = String(result.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function diffIsoDatesInDays(fromIso: string, toIso: string): number {
  const fromMs = parseIsoDateToUtcMs(fromIso);
  const toMs = parseIsoDateToUtcMs(toIso);
  return Math.round((toMs - fromMs) / 86_400_000);
}

export function formatIsoDateEsMx(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) return "—";
  const [y, m, d] = isoDate.trim().split("-");
  return `${d}/${m}/${y}`;
}

export function calculateTrialEndDate(startDateIso: string, trialDays: number): string {
  if (!isValidIsoDate(startDateIso)) {
    throw new Error("La fecha de inicio de la prueba no es válida.");
  }
  if (!Number.isInteger(trialDays) || trialDays < 1 || trialDays > 365) {
    throw new Error("Los días de prueba deben ser un entero entre 1 y 365.");
  }
  return addDaysToIsoDate(startDateIso.trim(), trialDays);
}

export function formatMxnCents(amountCents: number): string {
  const pesos = amountCents / 100;
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(pesos);
}

export interface DeriveSubscriptionSummaryInput {
  nowIso: string;
  trial: Pick<TrialConfiguration, "startDateIso" | "trialDays" | "endDateIso"> | null;
  contractedPackageName: string | null;
  subscriptionStatusOverride?: "ACTIVE" | "SUSPENDED" | null;
  contractedStartIso?: string | null;
  contractedEndIso?: string | null;
}

export function deriveSubscriptionSummary(
  input: DeriveSubscriptionSummaryInput,
): SubscriptionSummary {
  const {
    nowIso,
    trial,
    contractedPackageName,
    subscriptionStatusOverride,
    contractedStartIso,
    contractedEndIso,
  } = input;

  if (contractedPackageName && subscriptionStatusOverride === "SUSPENDED") {
    const startLabel = contractedStartIso ? formatIsoDateEsMx(contractedStartIso) : "—";
    const endLabel = contractedEndIso ? formatIsoDateEsMx(contractedEndIso) : "—";
    return {
      status: "SUBSCRIPTION_SUSPENDED",
      bannerTone: "danger",
      bannerMessage: `Tu paquete ${contractedPackageName} se encuentra suspendido. Actualiza tu pago para restablecer el servicio completo.`,
      cards: {
        status: { label: "ESTADO", value: "Suspendido", detail: "Requiere regularización" },
        package: { label: "PAQUETE", value: contractedPackageName, detail: "Plan contratado" },
        startsAt: { label: "INICIA", value: startLabel, detail: "Inicio del periodo" },
        endsAt: {
          label: "VENCE",
          value: endLabel,
          detail: "Acceso suspendido",
          highlighted: true,
        },
      },
      remainingDays: contractedEndIso ? diffIsoDatesInDays(nowIso, contractedEndIso) : null,
    };
  }

  if (contractedPackageName) {
    const startLabel = contractedStartIso ? formatIsoDateEsMx(contractedStartIso) : "—";
    const endLabel = contractedEndIso ? formatIsoDateEsMx(contractedEndIso) : "Sin vencimiento";
    const daysLeft = contractedEndIso ? diffIsoDatesInDays(nowIso, contractedEndIso) : null;
    const endDetail =
      daysLeft === null
        ? "Suscripción vigente"
        : daysLeft === 0
          ? "Renueva hoy"
          : daysLeft === 1
            ? "Falta 1 día"
            : daysLeft > 1
              ? `Faltan ${daysLeft} días`
              : `Venció hace ${Math.abs(daysLeft)} día(s)`;

    return {
      status: "SUBSCRIPTION_ACTIVE",
      bannerTone: "success",
      bannerMessage:
        daysLeft !== null && daysLeft >= 0
          ? `Suscripción activa al paquete ${contractedPackageName}. Próxima renovación el ${endLabel}.`
          : `Suscripción activa al paquete ${contractedPackageName}.`,
      cards: {
        status: { label: "ESTADO", value: "Paquete activo", detail: "Suscripción vigente" },
        package: { label: "PAQUETE", value: contractedPackageName, detail: "Plan contratado" },
        startsAt: { label: "INICIA", value: startLabel, detail: "Inicio de suscripción" },
        endsAt: {
          label: "VENCE",
          value: endLabel,
          detail: endDetail,
          highlighted: true,
        },
      },
      remainingDays: daysLeft,
    };
  }

  if (!trial) {
    return {
      status: "NO_PACKAGE",
      bannerTone: "neutral",
      bannerMessage:
        "Aún no tienes un paquete contratado ni una prueba gratuita activa. Conoce los paquetes disponibles para habilitar tu suscripción.",
      cards: {
        status: { label: "ESTADO", value: "Sin paquete", detail: "Sin suscripción" },
        package: { label: "PAQUETE", value: "—", detail: "Aún sin contratar" },
        startsAt: { label: "INICIA", value: "—", detail: "Sin fecha de inicio" },
        endsAt: {
          label: "VENCE",
          value: "—",
          detail: "Sin vigencia activa",
          highlighted: true,
        },
      },
      remainingDays: null,
    };
  }

  const remainingDays = diffIsoDatesInDays(nowIso, trial.endDateIso);
  const startsFormatted = formatIsoDateEsMx(trial.startDateIso);
  const endsFormatted = formatIsoDateEsMx(trial.endDateIso);

  if (remainingDays < 0) {
    return {
      status: "TRIAL_EXPIRED",
      bannerTone: "danger",
      bannerMessage: `Tu prueba gratuita de ${trial.trialDays} días venció el ${endsFormatted}. Contrata tu paquete para conservar el acceso.`,
      cards: {
        status: { label: "ESTADO", value: "Prueba vencida", detail: "Sin costo" },
        package: { label: "PAQUETE", value: "—", detail: "Aún sin contratar" },
        startsAt: { label: "INICIA", value: startsFormatted, detail: "Inicio de la prueba" },
        endsAt: {
          label: "VENCE",
          value: endsFormatted,
          detail: `Venció hace ${Math.abs(remainingDays)} día${Math.abs(remainingDays) === 1 ? "" : "s"}`,
          highlighted: true,
        },
      },
      remainingDays,
    };
  }

  if (remainingDays <= 3) {
    const remainingText =
      remainingDays === 0
        ? `Vence hoy (${endsFormatted})`
        : `Te ${remainingDays === 1 ? "queda 1 día" : `quedan ${remainingDays} días`}: vence el ${endsFormatted}`;

    return {
      status: "TRIAL_EXPIRING_SOON",
      bannerTone: "warning",
      bannerMessage: `Prueba gratuita de ${trial.trialDays} días. ${remainingText}. Contrata tu paquete antes para no perder el acceso.`,
      cards: {
        status: { label: "ESTADO", value: "Prueba por vencer", detail: "Sin costo" },
        package: { label: "PAQUETE", value: "—", detail: "Aún sin contratar" },
        startsAt: { label: "INICIA", value: startsFormatted, detail: "Inicio de la prueba" },
        endsAt: {
          label: "VENCE",
          value: endsFormatted,
          detail:
            remainingDays === 0
              ? "Vence hoy"
              : remainingDays === 1
                ? "Falta 1 día"
                : `Faltan ${remainingDays} días`,
          highlighted: true,
        },
      },
      remainingDays,
    };
  }

  return {
    status: "TRIAL_ACTIVE",
    bannerTone: "info",
    bannerMessage: `Prueba gratuita de ${trial.trialDays} días. Te quedan ${remainingDays} días: vence el ${endsFormatted}. Contrata tu paquete antes para no perder el acceso.`,
    cards: {
      status: { label: "ESTADO", value: "Prueba gratuita", detail: "Sin costo" },
      package: { label: "PAQUETE", value: "—", detail: "Aún sin contratar" },
      startsAt: { label: "INICIA", value: startsFormatted, detail: "Inicio de la prueba" },
      endsAt: {
        label: "VENCE",
        value: endsFormatted,
        detail: `Faltan ${remainingDays} días`,
        highlighted: true,
      },
    },
    remainingDays,
  };
}

function readStringField(
  record: Record<string, unknown>,
  key: string,
): { validType: true; value: string } | { validType: false; value: "" } {
  const raw = record[key];
  if (typeof raw !== "string") {
    return { validType: false, value: "" };
  }
  return { validType: true, value: raw };
}

export function validateBillingProfileInput(
  raw: unknown,
): { ok: true; data: BillingProfileInput } | { ok: false; fieldErrors: Record<string, string>; message: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ok: false,
      fieldErrors: {
        form: "Los datos de facturación enviados no tienen un formato válido.",
      },
      message: "Los datos de facturación enviados no tienen un formato válido.",
    };
  }

  const record = raw as Record<string, unknown>;
  const fieldErrors: Record<string, string> = {};

  const rawContactName = readStringField(record, "contactName");
  const rawRfc = readStringField(record, "rfc");
  const rawInvoiceEmail = readStringField(record, "invoiceEmail");
  const rawBusinessName = readStringField(record, "businessName");
  const rawTaxRegimeCode = readStringField(record, "taxRegimeCode");
  const rawCfdiUseCode = readStringField(record, "cfdiUseCode");
  const rawStreetAddress = readStringField(record, "streetAddress");
  const rawCityState = readStringField(record, "cityState");
  const rawPostalCode = readStringField(record, "postalCode");

  const contactName = rawContactName.value.trim();
  const rfc = rawRfc.value.trim().toUpperCase();
  const invoiceEmail = rawInvoiceEmail.value.trim().toLowerCase();
  const businessName = rawBusinessName.value.trim();
  const taxRegimeCode = rawTaxRegimeCode.value.trim();
  const cfdiUseCode = rawCfdiUseCode.value.trim().toUpperCase();
  const streetAddress = rawStreetAddress.value.trim();
  const cityState = rawCityState.value.trim();
  const postalCode = rawPostalCode.value.trim();
  const sameFiscalAddress =
    typeof record.sameFiscalAddress === "boolean" ? record.sameFiscalAddress : false;

  const rawFiscalStreet = readStringField(record, "fiscalStreetAddress");
  const rawFiscalCity = readStringField(record, "fiscalCityState");
  const rawFiscalPostal = readStringField(record, "fiscalPostalCode");
  const fiscalStreetAddress = rawFiscalStreet.value.trim();
  const fiscalCityState = rawFiscalCity.value.trim();
  const fiscalPostalCode = rawFiscalPostal.value.trim();

  if (!rawContactName.validType || contactName.length < 3) {
    fieldErrors.contactName = "Ingresa el nombre completo del usuario o contacto.";
  }
  if (!rawRfc.validType || !RFC_SAT_RE.test(rfc)) {
    fieldErrors.rfc = "Ingresa un RFC válido de 12 o 13 caracteres (SAT).";
  }
  if (!rawInvoiceEmail.validType || !EMAIL_RE.test(invoiceEmail)) {
    fieldErrors.invoiceEmail = "Ingresa un correo electrónico válido para facturas.";
  }
  if (!rawBusinessName.validType || businessName.length < 3) {
    fieldErrors.businessName = "Ingresa la razón social tal como aparece en la constancia fiscal.";
  }
  if (!rawTaxRegimeCode.validType || !isValidSatRegimenFiscal(taxRegimeCode)) {
    fieldErrors.taxRegimeCode = "Selecciona un régimen fiscal válido del catálogo SAT.";
  }
  if (!rawCfdiUseCode.validType || !isValidSatUsoCfdi(cfdiUseCode)) {
    fieldErrors.cfdiUseCode = "Selecciona un uso del CFDI válido del catálogo SAT.";
  }
  if (!rawStreetAddress.validType || streetAddress.length < 5) {
    fieldErrors.streetAddress = "Ingresa calle, número y colonia.";
  }
  if (!rawCityState.validType || cityState.length < 3) {
    fieldErrors.cityState = "Ingresa la ciudad y el estado.";
  }
  if (!rawPostalCode.validType || !POSTAL_CODE_RE.test(postalCode)) {
    fieldErrors.postalCode = "El código postal debe tener exactamente 5 dígitos.";
  }

  if (!sameFiscalAddress) {
    if (!rawFiscalStreet.validType || fiscalStreetAddress.length < 5) {
      fieldErrors.fiscalStreetAddress = "Ingresa la calle, número y colonia del domicilio fiscal.";
    }
    if (!rawFiscalCity.validType || fiscalCityState.length < 3) {
      fieldErrors.fiscalCityState = "Ingresa la ciudad y estado del domicilio fiscal.";
    }
    if (!rawFiscalPostal.validType || !POSTAL_CODE_RE.test(fiscalPostalCode)) {
      fieldErrors.fiscalPostalCode = "El código postal fiscal debe tener 5 dígitos.";
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    const firstMsg = Object.values(fieldErrors)[0];
    return {
      ok: false,
      fieldErrors,
      message: firstMsg,
    };
  }

  return {
    ok: true,
    data: {
      contactName,
      rfc,
      invoiceEmail,
      businessName,
      taxRegimeCode,
      cfdiUseCode,
      streetAddress,
      cityState,
      postalCode,
      sameFiscalAddress,
      fiscalStreetAddress: sameFiscalAddress ? undefined : fiscalStreetAddress,
      fiscalCityState: sameFiscalAddress ? undefined : fiscalCityState,
      fiscalPostalCode: sameFiscalAddress ? undefined : fiscalPostalCode,
    },
  };
}

export function buildPaymentReceiptFromMovement(
  movement: AccountMovement,
  condominiumName: string,
  billingProfile: BillingProfile | null,
  issuer: ReceiptIssuerInfo = CONFIRMED_INSULAE_ISSUER,
): PaymentReceipt {
  if (movement.status !== "PAID") {
    throw new Error("Solo se puede generar un recibo a partir de un movimiento con estado Pagado.");
  }
  if (!Number.isFinite(movement.amountCents) || movement.amountCents <= 0) {
    throw new Error("El importe del movimiento debe ser mayor a cero.");
  }
  if (!movement.receiptFolio) {
    throw new Error("El movimiento aún no tiene un folio de recibo asignado.");
  }

  const recipientName = billingProfile?.businessName || condominiumName;
  const billingRecipientLabel = billingProfile?.rfc
    ? `${recipientName} · RFC ${billingProfile.rfc}`
    : `${recipientName} · Datos fiscales pendientes`;

  return {
    folio: movement.receiptFolio,
    issuedAtIso: movement.occurredAtIso,
    issuedAtFormatted: formatIsoDateEsMx(movement.occurredAtIso.slice(0, 10)),
    receivedFrom: recipientName,
    amountCents: movement.amountCents,
    currency: movement.currency,
    amountFormatted: formatMxnCents(movement.amountCents),
    concept: movement.concept,
    reference: movement.reference,
    baseDocument: movement.baseDocument,
    paymentMethodLabel: movement.paymentMethodSummary,
    billingRecipientLabel,
    billingEmailNote: billingProfile?.invoiceEmail
      ? `Este recibo confirma la recepción del pago. No es un comprobante fiscal (CFDI); la factura se emite por separado y se envía a ${billingProfile.invoiceEmail}.`
      : null,
    fiscalDisclaimer:
      "Este recibo confirma la recepción del pago. No es un comprobante fiscal (CFDI); la factura se emite por separado.",
    issuer,
    isDemo: Boolean(movement.isDemo),
  };
}

export function buildDemoPaymentReceiptSample(
  condominiumName: string,
  billingProfile: BillingProfile | null,
): PaymentReceipt {
  const todayIso = getTodayIsoMexicoCity();
  const demoMovement: AccountMovement = {
    id: "demo-movement-sample",
    condominiumId: billingProfile?.condominiumId ?? "demo",
    occurredAtIso: todayIso,
    concept: "Suscripción mensual Insulae (ejemplo de plantilla)",
    amountCents: 1_000_000,
    currency: "MXN",
    status: "PAID",
    paymentMethodSummary: "Ejemplo demostrativo · Pasarela pendiente de configuración",
    reference: "DEMO-REF-0001",
    baseDocument: "Vista previa sin cobro real",
    receiptFolio: "DEMO-REC-0001",
    isDemo: true,
  };

  return buildPaymentReceiptFromMovement(
    demoMovement,
    condominiumName,
    billingProfile,
    CONFIRMED_INSULAE_ISSUER,
  );
}
