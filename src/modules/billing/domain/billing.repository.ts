import type {
  AccountMovement,
  BillingProfile,
  BillingProfileInput,
  TokenizedPaymentMethod,
  TrialAdjustmentAuditEntry,
  TrialConfiguration,
} from "./billing.types";

export interface UpdateTrialConfigurationInput {
  condominiumId: string;
  startDateIso: string;
  trialDays: number;
  actorUserId: string;
  actorName: string;
}

/**
 * Contrato desacoplado de persistencia para Facturación y Suscripciones.
 * Esta interfaz permite reemplazar el repositorio mock en memoria por una
 * implementación Prisma + pasarela externa tokenizada en fases futuras.
 */
export interface IBillingRepository {
  getTrialConfiguration(condominiumId: string): Promise<TrialConfiguration>;
  updateTrialConfiguration(input: UpdateTrialConfigurationInput): Promise<{
    configuration: TrialConfiguration;
    auditEntry: TrialAdjustmentAuditEntry;
  }>;
  listTrialAdjustmentHistory(condominiumId: string): Promise<TrialAdjustmentAuditEntry[]>;
  getBillingProfile(condominiumId: string): Promise<BillingProfile | null>;
  saveBillingProfile(
    condominiumId: string,
    input: BillingProfileInput,
    actorUserId: string,
  ): Promise<BillingProfile>;
  getDefaultPaymentMethod(condominiumId: string): Promise<TokenizedPaymentMethod | null>;
  listMovements(condominiumId: string): Promise<AccountMovement[]>;
}
