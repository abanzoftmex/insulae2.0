export type SubscriptionStatus =
  | "TRIAL_ACTIVE"
  | "TRIAL_EXPIRING_SOON"
  | "TRIAL_EXPIRED"
  | "SUBSCRIPTION_ACTIVE"
  | "SUBSCRIPTION_SUSPENDED"
  | "NO_PACKAGE";

export type MovementStatus =
  | "PENDING"
  | "PAID"
  | "REJECTED"
  | "CANCELLED"
  | "REFUNDED";

export interface TrialConfiguration {
  condominiumId: string;
  startDateIso: string;
  trialDays: number;
  endDateIso: string;
  isMockConfiguration: true;
  updatedAtIso: string;
  updatedByUserId: string | null;
  updatedByName: string | null;
}

export interface TrialAdjustmentAuditEntry {
  id: string;
  condominiumId: string;
  previousStartDateIso: string;
  previousTrialDays: number;
  newStartDateIso: string;
  newTrialDays: number;
  newEndDateIso: string;
  adjustedByUserId: string;
  adjustedByName: string;
  adjustedAtIso: string;
  isMockAdjustment: true;
}

export interface SubscriptionSummaryCard {
  label: string;
  value: string;
  detail: string;
  highlighted?: boolean;
}

export interface SubscriptionSummary {
  status: SubscriptionStatus;
  bannerTone: "info" | "warning" | "danger" | "success" | "neutral";
  bannerMessage: string;
  cards: {
    status: SubscriptionSummaryCard;
    package: SubscriptionSummaryCard;
    startsAt: SubscriptionSummaryCard;
    endsAt: SubscriptionSummaryCard;
  };
  remainingDays: number | null;
}

/**
 * Modelo futuro de método de pago tokenizado.
 * Por diseño y seguridad PCI, NUNCA almacena PAN completo ni CVV/CVC.
 */
export interface TokenizedPaymentMethod {
  id: string;
  condominiumId: string;
  provider: "PENDING_GATEWAY" | "EXTERNAL_TOKENIZED_PROVIDER";
  providerPaymentMethodId: string;
  holderName: string;
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
  isDefault: boolean;
  createdAtIso: string;
}

export interface BillingProfileInput {
  contactName: string;
  rfc: string;
  invoiceEmail: string;
  businessName: string;
  taxRegimeCode: string;
  cfdiUseCode: string;
  streetAddress: string;
  cityState: string;
  postalCode: string;
  sameFiscalAddress: boolean;
  fiscalStreetAddress?: string;
  fiscalCityState?: string;
  fiscalPostalCode?: string;
}

export interface BillingProfile extends BillingProfileInput {
  condominiumId: string;
  updatedAtIso: string;
  updatedByUserId: string | null;
  isMockSaved: true;
}

/**
 * Registro financiero histórico inmutable.
 * En implementación real, los movimientos confirmados nunca se editan ni eliminan:
 * cualquier corrección se realiza mediante movimientos compensatorios.
 */
export interface AccountMovement {
  id: string;
  condominiumId: string;
  occurredAtIso: string;
  concept: string;
  amountCents: number;
  currency: "MXN";
  status: MovementStatus;
  paymentMethodSummary: string;
  reference: string;
  baseDocument: string;
  receiptFolio: string | null;
  compensatesMovementId?: string | null;
  isDemo?: boolean;
}

export interface ReceiptIssuerInfo {
  brandName: string;
  tagline: string;
  logoPath: string;
  footerLine: string;
}

export interface PaymentReceipt {
  folio: string;
  issuedAtIso: string;
  issuedAtFormatted: string;
  receivedFrom: string;
  amountCents: number;
  currency: "MXN";
  amountFormatted: string;
  concept: string;
  reference: string;
  baseDocument: string;
  paymentMethodLabel: string;
  billingRecipientLabel: string;
  billingEmailNote: string | null;
  fiscalDisclaimer: string;
  issuer: ReceiptIssuerInfo;
  isDemo: boolean;
}

export interface BillingOverviewSnapshot {
  condominiumId: string;
  condominiumName: string;
  contractedPackageCode: string | null;
  contractedPackageName: string | null;
  packageEnforcementEnabled: boolean;
  summary: SubscriptionSummary;
  trialConfiguration: TrialConfiguration;
  trialHistory: TrialAdjustmentAuditEntry[];
  paymentMethod: TokenizedPaymentMethod | null;
  billingProfile: BillingProfile | null;
  movements: AccountMovement[];
  demoReceiptSample: PaymentReceipt;
}
