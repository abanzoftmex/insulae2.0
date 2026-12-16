"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/shared/infrastructure/db/prisma";
import { getUserAuthorization, readAdminSession } from "@/shared/application/auth/permissions";
import {
  MockBillingRepository,
  SaveBillingProfileUseCase,
  UpdateTrialSettingsUseCase,
  buildDemoPaymentReceiptSample,
  canAccessBillingModule,
  canEditBillingProfile,
  canManageInsulaeTrialSettings,
  type BillingProfile,
  type BillingProfileInput,
  type PaymentReceipt,
  type SubscriptionSummary,
  type TrialAdjustmentAuditEntry,
  type TrialConfiguration,
} from "@/modules/billing";

const repository = new MockBillingRepository();

export type SaveBillingProfileActionResult =
  | {
      success: true;
      profile: BillingProfile;
      demoReceiptSample: PaymentReceipt;
    }
  | {
      success: false;
      error: string;
      fieldErrors?: Record<string, string>;
    };

export async function saveBillingProfileMockAction(
  input: BillingProfileInput,
): Promise<SaveBillingProfileActionResult> {
  try {
    const [session, authorization] = await Promise.all([
      readAdminSession(),
      getUserAuthorization(),
    ]);
    if (
      !session ||
      !authorization ||
      !canAccessBillingModule(authorization) ||
      !canEditBillingProfile(authorization)
    ) {
      return {
        success: false,
        error: "No tienes permiso de edición para modificar los datos de facturación de este condominio.",
      };
    }

    const condominiumId = authorization.condominiumId?.trim();
    if (!condominiumId) {
      return {
        success: false,
        error: "No se encontró un condominio válido asociado a tu sesión.",
      };
    }

    const useCase = new SaveBillingProfileUseCase(repository);
    const result = await useCase.execute({
      condominiumId,
      actorUserId: authorization.userId,
      input,
    });

    if (!result.ok) {
      return {
        success: false,
        error: result.message,
        fieldErrors: result.fieldErrors,
      };
    }

    const condominium = await prisma.condominium.findUnique({
      where: { id: condominiumId },
      select: { name: true },
    });

    const demoReceiptSample = buildDemoPaymentReceiptSample(
      condominium?.name ?? "Condominio",
      result.profile,
    );

    revalidatePath("/administracion-pagos");

    return {
      success: true,
      profile: result.profile,
      demoReceiptSample,
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "No se pudieron guardar los datos de facturación de demostración.",
    };
  }
}

export type UpdateTrialSettingsActionResult =
  | {
      success: true;
      configuration: TrialConfiguration;
      auditEntry: TrialAdjustmentAuditEntry;
      summary: SubscriptionSummary;
    }
  | {
      success: false;
      error: string;
    };

export async function updateTrialSettingsAction(input: {
  startDateIso: string;
  trialDays: number;
}): Promise<UpdateTrialSettingsActionResult> {
  try {
    const [session, authorization] = await Promise.all([
      readAdminSession(),
      getUserAuthorization(),
    ]);

    if (!session || !authorization || !canAccessBillingModule(authorization)) {
      return {
        success: false,
        error: "Sesión no válida o sin acceso al módulo de facturación.",
      };
    }

    // Validación estricta en servidor: nunca confiar en banderas del cliente.
    if (!canManageInsulaeTrialSettings(authorization)) {
      return {
        success: false,
        error:
          "Solo el personal administrativo interno de INSULAE puede modificar los ajustes de prueba.",
      };
    }

    const condominiumId = authorization.condominiumId?.trim();
    if (!condominiumId) {
      return {
        success: false,
        error: "No se encontró un condominio válido asociado a tu sesión.",
      };
    }

    if (!input || typeof input.startDateIso !== "string") {
      return {
        success: false,
        error: "La fecha de inicio de la prueba no es válida.",
      };
    }

    const condominium = await prisma.condominium.findUnique({
      where: { id: condominiumId },
      select: {
        package: { select: { name: true, isActive: true } },
      },
    });
    const contractedPackageName = condominium?.package?.isActive
      ? condominium.package.name
      : null;

    const parsedDays = Number(input.trialDays);
    const useCase = new UpdateTrialSettingsUseCase(repository);
    const result = await useCase.execute({
      condominiumId,
      actorUserId: authorization.userId,
      actorName: session.name || "Administrador INSULAE",
      startDateIso: input.startDateIso,
      trialDays: parsedDays,
      contractedPackageName,
    });

    revalidatePath("/administracion-pagos");

    return {
      success: true,
      configuration: result.configuration,
      auditEntry: result.auditEntry,
      summary: result.summary,
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "No se pudo actualizar la configuración de prueba.",
    };
  }
}
