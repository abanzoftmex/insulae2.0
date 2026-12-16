import type {
  BillingOverviewSnapshot,
  BillingProfile,
  BillingProfileInput,
  TrialAdjustmentAuditEntry,
  TrialConfiguration,
} from "../domain/billing.types";
import type { IBillingRepository } from "../domain/billing.repository";
import {
  buildDemoPaymentReceiptSample,
  deriveSubscriptionSummary,
  getTodayIsoMexicoCity,
  validateBillingProfileInput,
} from "../domain/billing-rules";

export interface GetBillingOverviewInput {
  condominiumId: string;
  condominiumName: string;
  contractedPackageCode: string | null;
  contractedPackageName: string | null;
  packageEnforcementEnabled: boolean;
}

export class GetBillingOverviewUseCase {
  constructor(private readonly repository: IBillingRepository) {}

  async execute(input: GetBillingOverviewInput): Promise<BillingOverviewSnapshot> {
    const [trialConfiguration, trialHistory, paymentMethod, billingProfile, movements] =
      await Promise.all([
        this.repository.getTrialConfiguration(input.condominiumId),
        this.repository.listTrialAdjustmentHistory(input.condominiumId),
        this.repository.getDefaultPaymentMethod(input.condominiumId),
        this.repository.getBillingProfile(input.condominiumId),
        this.repository.listMovements(input.condominiumId),
      ]);

    const nowIso = getTodayIsoMexicoCity();
    const summary = deriveSubscriptionSummary({
      nowIso,
      trial: trialConfiguration,
      contractedPackageName: input.contractedPackageName,
    });

    return {
      condominiumId: input.condominiumId,
      condominiumName: input.condominiumName,
      contractedPackageCode: input.contractedPackageCode,
      contractedPackageName: input.contractedPackageName,
      packageEnforcementEnabled: input.packageEnforcementEnabled,
      summary,
      trialConfiguration,
      trialHistory,
      paymentMethod,
      billingProfile,
      movements,
      demoReceiptSample: buildDemoPaymentReceiptSample(input.condominiumName, billingProfile),
    };
  }
}

export class SaveBillingProfileUseCase {
  constructor(private readonly repository: IBillingRepository) {}

  async execute(params: {
    condominiumId: string;
    actorUserId: string;
    input: BillingProfileInput;
  }): Promise<
    | { ok: true; profile: BillingProfile }
    | { ok: false; fieldErrors: Record<string, string>; message: string }
  > {
    const validation = validateBillingProfileInput(params.input);
    if (!validation.ok) {
      return validation;
    }

    const profile = await this.repository.saveBillingProfile(
      params.condominiumId,
      validation.data,
      params.actorUserId,
    );
    return { ok: true, profile };
  }
}

export class UpdateTrialSettingsUseCase {
  constructor(private readonly repository: IBillingRepository) {}

  async execute(params: {
    condominiumId: string;
    actorUserId: string;
    actorName: string;
    startDateIso: string;
    trialDays: number;
    contractedPackageName: string | null;
  }): Promise<{
    configuration: TrialConfiguration;
    auditEntry: TrialAdjustmentAuditEntry;
    summary: BillingOverviewSnapshot["summary"];
  }> {
    const result = await this.repository.updateTrialConfiguration({
      condominiumId: params.condominiumId,
      startDateIso: params.startDateIso,
      trialDays: params.trialDays,
      actorUserId: params.actorUserId,
      actorName: params.actorName,
    });

    const summary = deriveSubscriptionSummary({
      nowIso: getTodayIsoMexicoCity(),
      trial: result.configuration,
      contractedPackageName: params.contractedPackageName,
    });

    return {
      ...result,
      summary,
    };
  }
}
