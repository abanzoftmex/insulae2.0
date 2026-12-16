import crypto from "node:crypto";
import type {
  AccountMovement,
  BillingProfile,
  BillingProfileInput,
  TokenizedPaymentMethod,
  TrialAdjustmentAuditEntry,
  TrialConfiguration,
} from "../domain/billing.types";
import type {
  IBillingRepository,
  UpdateTrialConfigurationInput,
} from "../domain/billing.repository";
import {
  calculateTrialEndDate,
  getTodayIsoMexicoCity,
} from "../domain/billing-rules";

interface MockCondominiumBillingStore {
  trial: TrialConfiguration;
  trialHistory: TrialAdjustmentAuditEntry[];
  billingProfile: BillingProfile | null;
  paymentMethod: TokenizedPaymentMethod | null;
  movements: AccountMovement[];
}

const DEFAULT_TRIAL_DAYS = 15;

const globalForMockBilling = globalThis as unknown as {
  insulaeMockBillingStore?: Map<string, MockCondominiumBillingStore>;
};

function getGlobalStore(): Map<string, MockCondominiumBillingStore> {
  if (!globalForMockBilling.insulaeMockBillingStore) {
    globalForMockBilling.insulaeMockBillingStore = new Map();
  }
  return globalForMockBilling.insulaeMockBillingStore;
}

function assertValidCondominiumId(condominiumId: string): string {
  if (typeof condominiumId !== "string" || condominiumId.trim().length === 0) {
    throw new Error("Identificador de condominio inválido o ausente.");
  }
  return condominiumId.trim();
}

function getOrCreateCondominiumStore(rawCondominiumId: string): MockCondominiumBillingStore {
  const condominiumId = assertValidCondominiumId(rawCondominiumId);
  const store = getGlobalStore();
  const existing = store.get(condominiumId);
  if (existing) return existing;

  const todayIso = getTodayIsoMexicoCity();
  const endDateIso = calculateTrialEndDate(todayIso, DEFAULT_TRIAL_DAYS);
  const initial: MockCondominiumBillingStore = {
    trial: {
      condominiumId,
      startDateIso: todayIso,
      trialDays: DEFAULT_TRIAL_DAYS,
      endDateIso,
      isMockConfiguration: true,
      updatedAtIso: new Date().toISOString(),
      updatedByUserId: null,
      updatedByName: null,
    },
    trialHistory: [],
    billingProfile: null,
    paymentMethod: null,
    // Estado inicial obligatorio: sin movimientos ficticios que parezcan cobros reales.
    movements: [],
  };
  store.set(condominiumId, initial);
  return initial;
}

/**
 * Repositorio MOCK en memoria aislado por `condominiumId`.
 * No realiza escrituras en Neon ni almacena datos de tarjetas (PAN/CVV).
 */
export class MockBillingRepository implements IBillingRepository {
  async getTrialConfiguration(condominiumId: string): Promise<TrialConfiguration> {
    return { ...getOrCreateCondominiumStore(condominiumId).trial };
  }

  async updateTrialConfiguration(input: UpdateTrialConfigurationInput): Promise<{
    configuration: TrialConfiguration;
    auditEntry: TrialAdjustmentAuditEntry;
  }> {
    const condominiumId = assertValidCondominiumId(input.condominiumId);
    const endDateIso = calculateTrialEndDate(input.startDateIso, input.trialDays);
    const store = getOrCreateCondominiumStore(condominiumId);
    const previous = store.trial;
    const nowTimestamp = new Date().toISOString();

    const updated: TrialConfiguration = {
      condominiumId,
      startDateIso: input.startDateIso.trim(),
      trialDays: input.trialDays,
      endDateIso,
      isMockConfiguration: true,
      updatedAtIso: nowTimestamp,
      updatedByUserId: input.actorUserId,
      updatedByName: input.actorName,
    };

    const auditEntry: TrialAdjustmentAuditEntry = {
      id: crypto.randomUUID(),
      condominiumId,
      previousStartDateIso: previous.startDateIso,
      previousTrialDays: previous.trialDays,
      newStartDateIso: updated.startDateIso,
      newTrialDays: updated.trialDays,
      newEndDateIso: updated.endDateIso,
      adjustedByUserId: input.actorUserId,
      adjustedByName: input.actorName,
      adjustedAtIso: nowTimestamp,
      isMockAdjustment: true,
    };

    store.trial = updated;
    store.trialHistory = [auditEntry, ...store.trialHistory].slice(0, 20);

    return {
      configuration: { ...updated },
      auditEntry: { ...auditEntry },
    };
  }

  async listTrialAdjustmentHistory(condominiumId: string): Promise<TrialAdjustmentAuditEntry[]> {
    return getOrCreateCondominiumStore(condominiumId).trialHistory.map((item) => ({ ...item }));
  }

  async getBillingProfile(condominiumId: string): Promise<BillingProfile | null> {
    const profile = getOrCreateCondominiumStore(condominiumId).billingProfile;
    return profile ? { ...profile } : null;
  }

  async saveBillingProfile(
    rawCondominiumId: string,
    input: BillingProfileInput,
    actorUserId: string,
  ): Promise<BillingProfile> {
    const condominiumId = assertValidCondominiumId(rawCondominiumId);
    const store = getOrCreateCondominiumStore(condominiumId);
    const saved: BillingProfile = {
      ...input,
      condominiumId,
      updatedAtIso: new Date().toISOString(),
      updatedByUserId: actorUserId,
      isMockSaved: true,
    };
    store.billingProfile = saved;
    return { ...saved };
  }

  async getDefaultPaymentMethod(condominiumId: string): Promise<TokenizedPaymentMethod | null> {
    const method = getOrCreateCondominiumStore(condominiumId).paymentMethod;
    return method ? { ...method } : null;
  }

  async listMovements(condominiumId: string): Promise<AccountMovement[]> {
    return getOrCreateCondominiumStore(condominiumId).movements.map((m) => ({ ...m }));
  }
}

export function resetMockBillingStoreForTests(condominiumId?: string): void {
  const store = getGlobalStore();
  if (condominiumId) {
    store.delete(condominiumId);
  } else {
    store.clear();
  }
}
