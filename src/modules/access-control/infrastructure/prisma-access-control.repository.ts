import { Prisma } from "@prisma/client";
import { PROJECT_SCOPE } from "@/config/project-scope";
import { prisma } from "@/shared/infrastructure/db/prisma";
import {
  ACCESS_METHODS,
  GENERAL_ACCESS_POINT,
  type AccessEntryHistoryFilters,
  type AccessEntryHistoryPage,
  type DirectoryQrCredentialView,
  type GeneralAccessQrView,
  type RegisteredEntryConfirmation,
  type ScannedPersonSnapshot,
} from "../domain/access-control";
import {
  decryptStoredQrTokenWithMetadata,
  deriveAutonomousScanNonce,
  encryptQrTokenForStorage,
  generateGeneralAccessQrToken,
  generateOpaqueQrToken,
  hashQrToken,
  isWellFormedGeneralQrToken,
  isWellFormedQrToken,
  signScanConfirmationToken,
  verifyScanConfirmationToken,
} from "./qr-crypto";

const PG_ACCENTED_CHARS = "áéíóúüñàèìòùâêîôûäëïöüç";
const PG_PLAIN_CHARS = "aeiouunaeiouaeiouaeiouc";

function normalizeSearchText(value?: string | null): string {
  if (!value) return "";
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function buildPersonFullName(user: {
  firstName?: string | null;
  lastName?: string | null;
  lastNamePaterno?: string | null;
  lastNameMaterno?: string | null;
  businessName?: string | null;
  commercialName?: string | null;
}): string {
  const first = (user.firstName ?? "").trim();
  const paterno = (user.lastNamePaterno ?? "").trim();
  const materno = (user.lastNameMaterno ?? "").trim();
  const last = (user.lastName ?? "").trim();

  let fullName = "";
  if (paterno || materno) {
    fullName = [first, paterno, materno].filter(Boolean).join(" ").trim();
  } else {
    fullName = [first, last].filter(Boolean).join(" ").trim();
  }

  if (fullName) return fullName;

  const business = (user.businessName ?? "").trim();
  if (business) return business;

  const commercial = (user.commercialName ?? "").trim();
  if (commercial) return commercial;

  return "Sin información";
}

function formatPersonTypeLabel(userType: string | null | undefined): string {
  if (!userType) return "Sin información";
  if (userType === "LEGAL_ENTITY") return "Persona moral";
  if (userType === "INDIVIDUAL") return "Persona física";
  if (userType === "S_A") return "Sin actividad";
  if (userType === "ADMIN") return "Administrador";
  return "Persona física";
}

interface ResolvedDirectoryPersonSnapshot {
  userId: string;
  condominiumId: string;
  fullName: string;
  directoryRefLabel: string | null;
  personTypeLabel: string;
  registrationTypeLabel: string;
  apolfapLabel: string;
  primaryPrivateAreaId: string | null;
  emailLabel: string;
  phoneLabel: string;
}

export class PrismaAccessControlRepository {
  private async resolveActiveCondominium(): Promise<{ id: string; name: string } | null> {
    return (
      (await prisma.condominium.findFirst({
        where: { isActive: true, slug: PROJECT_SCOPE.condominiumCode },
        select: { id: true, name: true },
      })) ??
      (await prisma.condominium.findFirst({
        where: { isActive: true },
        orderBy: { updatedAt: "desc" },
        select: { id: true, name: true },
      }))
    );
  }

  private async unwrapAndMigrateQrTokenIfNeeded(record: {
    id: string;
    qrToken: string;
    isActive: boolean;
    revokedAt: Date | null;
  }): Promise<string> {
    const { plainToken, needsReencryption } = decryptStoredQrTokenWithMetadata(record.qrToken);
    if (needsReencryption && record.isActive && record.revokedAt === null) {
      const reencrypted = encryptQrTokenForStorage(plainToken);
      await prisma.userQrCredential
        .update({
          where: { id: record.id },
          data: { qrToken: reencrypted },
        })
        .catch((err) => {
          console.warn("[AccessControl] No se pudo re-cifrar credencial QR en lectura:", err);
        });
    }
    return plainToken;
  }

  async getQrCredentialForUser(userId: string): Promise<DirectoryQrCredentialView | null> {
    const record = await prisma.userQrCredential.findUnique({
      where: { userId },
      select: {
        id: true,
        qrToken: true,
        isActive: true,
        generatedAt: true,
        revokedAt: true,
      },
    });

    if (!record) return null;

    const isActive = record.isActive && record.revokedAt === null;
    let qrToken = "";
    if (isActive) {
      try {
        qrToken = await this.unwrapAndMigrateQrTokenIfNeeded(record);
      } catch (err) {
        console.warn(
          `[AccessControl] No se pudo descifrar credencial QR personal (${record.id}) con las claves configuradas:`,
          err instanceof Error ? err.message : err,
        );
        return null;
      }
    }

    return {
      credentialId: record.id,
      qrToken,
      isActive,
      generatedAt: record.generatedAt.toISOString(),
      revokedAt: record.revokedAt ? record.revokedAt.toISOString() : null,
    };
  }

  async getOrCreateQrCredentialForUser(params: {
    userId: string;
    actorUserId?: string | null;
    forceRegenerate?: boolean;
  }): Promise<DirectoryQrCredentialView> {
    const user = await prisma.user.findUnique({
      where: { id: params.userId },
      select: { id: true, condominiumId: true, isActive: true },
    });

    if (!user || !user.isActive) {
      throw new Error("La persona no existe o no se encuentra activa en el directorio.");
    }

    const existing = await prisma.userQrCredential.findUnique({
      where: { userId: user.id },
      select: {
        id: true,
        qrToken: true,
        isActive: true,
        generatedAt: true,
        revokedAt: true,
      },
    });

    if (existing && existing.isActive && existing.revokedAt === null && !params.forceRegenerate) {
      const qrToken = await this.unwrapAndMigrateQrTokenIfNeeded(existing);
      return {
        credentialId: existing.id,
        qrToken,
        isActive: true,
        generatedAt: existing.generatedAt.toISOString(),
        revokedAt: null,
      };
    }

    const plainQrToken = generateOpaqueQrToken();
    const encryptedQrToken = encryptQrTokenForStorage(plainQrToken);
    const tokenHash = hashQrToken(plainQrToken);
    const now = new Date();

    const saved = await prisma.userQrCredential.upsert({
      where: { userId: user.id },
      create: {
        condominiumId: user.condominiumId,
        userId: user.id,
        qrToken: encryptedQrToken,
        tokenHash,
        isActive: true,
        generatedAt: now,
        generatedByUserId: params.actorUserId ?? null,
        revokedAt: null,
        revokedReason: null,
      },
      update: {
        qrToken: encryptedQrToken,
        tokenHash,
        isActive: true,
        generatedAt: now,
        generatedByUserId: params.actorUserId ?? null,
        revokedAt: null,
        revokedReason: null,
      },
      select: {
        id: true,
        qrToken: true,
        isActive: true,
        generatedAt: true,
        revokedAt: true,
      },
    });

    return {
      credentialId: saved.id,
      qrToken: plainQrToken,
      isActive: saved.isActive && saved.revokedAt === null,
      generatedAt: saved.generatedAt.toISOString(),
      revokedAt: saved.revokedAt ? saved.revokedAt.toISOString() : null,
    };
  }

  async revokeQrCredentialForUser(params: {
    userId: string;
    reason?: string;
  }): Promise<DirectoryQrCredentialView | null> {
    const existing = await prisma.userQrCredential.findUnique({
      where: { userId: params.userId },
      select: { id: true },
    });

    if (!existing) return null;

    const updated = await prisma.userQrCredential.update({
      where: { userId: params.userId },
      data: {
        isActive: false,
        revokedAt: new Date(),
        revokedReason: params.reason?.trim() || "Revocado manualmente",
      },
      select: {
        id: true,
        qrToken: true,
        isActive: true,
        generatedAt: true,
        revokedAt: true,
      },
    });

    return {
      credentialId: updated.id,
      qrToken: "",
      isActive: false,
      generatedAt: updated.generatedAt.toISOString(),
      revokedAt: updated.revokedAt ? updated.revokedAt.toISOString() : null,
    };
  }

  private async resolvePersonSnapshot(userId: string): Promise<ResolvedDirectoryPersonSnapshot | null> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        condominiumId: true,
        isActive: true,
        userType: true,
        firstName: true,
        lastName: true,
        lastNamePaterno: true,
        lastNameMaterno: true,
        businessName: true,
        commercialName: true,
        email: true,
        personalEmail: true,
        businessEmail: true,
        phone: true,
        personalPhone: true,
        businessPhone: true,
        apolfap: true,
        idVq: true,
        registrationTypeCode: true,
        registrationTypeDesc: true,
        parent: {
          select: {
            apolfap: true,
            assignments: {
              where: { isActive: true, privateArea: { isActive: true } },
              orderBy: [{ privateArea: { sortOrder: "asc" } }, { privateArea: { name: "asc" } }],
              select: {
                privateArea: { select: { id: true, name: true } },
              },
            },
          },
        },
        assignments: {
          where: { isActive: true, privateArea: { isActive: true } },
          orderBy: [{ privateArea: { sortOrder: "asc" } }, { privateArea: { name: "asc" } }],
          select: {
            roleName: true,
            privateArea: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
    });

    if (!user || !user.isActive) return null;

    const fullName = buildPersonFullName(user);
    const personTypeLabel = formatPersonTypeLabel(user.userType);

    // Tipo de registro
    const regCode = (user.registrationTypeCode ?? "").trim();
    let regDesc = (user.registrationTypeDesc ?? "").trim();

    if (regCode && !regDesc) {
      const regCatalog = await prisma.registrationType.findFirst({
        where: { condominiumId: user.condominiumId, code: regCode, isActive: true },
        select: { description: true },
      });
      if (regCatalog) {
        regDesc = regCatalog.description.trim();
      }
    }

    let registrationTypeLabel = "Sin información";
    if (regDesc && regCode) {
      registrationTypeLabel = `${regDesc} (${regCode})`;
    } else if (regDesc) {
      registrationTypeLabel = regDesc;
    } else if (regCode) {
      registrationTypeLabel = regCode;
    } else if (user.assignments.length > 0) {
      registrationTypeLabel = "Condómino (8-01)";
    }

    // APOL/FAPA a la que pertenece (resuelta desde asignaciones vigentes y perfil)
    const uniqueAreas: Array<{ id: string | null; name: string }> = [];
    const seenAreaNames = new Set<string>();

    const registerArea = (id: string | null, rawName: string | null | undefined) => {
      const trimmed = (rawName ?? "").trim();
      if (!trimmed) return;
      const key = trimmed.toUpperCase();
      if (!seenAreaNames.has(key)) {
        seenAreaNames.add(key);
        uniqueAreas.push({ id, name: trimmed });
      }
    };

    for (const assignment of user.assignments) {
      registerArea(assignment.privateArea.id, assignment.privateArea.name);
    }

    if (uniqueAreas.length === 0 && user.apolfap) {
      const matchedArea = await prisma.privateArea.findFirst({
        where: {
          condominiumId: user.condominiumId,
          isActive: true,
          name: { equals: user.apolfap.trim(), mode: "insensitive" },
        },
        select: { id: true, name: true },
      });
      if (matchedArea) {
        registerArea(matchedArea.id, matchedArea.name);
      } else {
        registerArea(null, user.apolfap);
      }
    }

    if (uniqueAreas.length === 0 && user.parent) {
      for (const parentAssignment of user.parent.assignments) {
        registerArea(parentAssignment.privateArea.id, parentAssignment.privateArea.name);
      }
      if (uniqueAreas.length === 0 && user.parent.apolfap) {
        registerArea(null, user.parent.apolfap);
      }
    }

    let apolfapLabel = "Sin información";
    let primaryPrivateAreaId: string | null = null;
    if (uniqueAreas.length > 0) {
      const preferredName = (user.apolfap ?? "").trim().toUpperCase();
      const preferred =
        uniqueAreas.find((a) => a.name.toUpperCase() === preferredName) ?? uniqueAreas[0];
      primaryPrivateAreaId = preferred.id;
      apolfapLabel =
        uniqueAreas.length === 1
          ? preferred.name
          : [preferred.name, ...uniqueAreas.filter((a) => a !== preferred).map((a) => a.name)].join(", ");
    }

    // Correo electrónico (evitar IDs sintéticos sin '@')
    const candidateEmails = [user.personalEmail, user.email, user.businessEmail]
      .map((e) => (e ?? "").trim())
      .filter((e) => e.length > 0 && e.includes("@"));
    const emailLabel = candidateEmails[0] ?? "Sin información";

    // Teléfono
    const candidatePhones = [user.personalPhone, user.phone, user.businessPhone]
      .map((p) => (p ?? "").trim())
      .filter((p) => p.length > 0);
    const phoneLabel = candidatePhones[0] ?? "Sin información";

    return {
      userId: user.id,
      condominiumId: user.condominiumId,
      fullName,
      directoryRefLabel: (user.idVq ?? "").trim() || null,
      personTypeLabel,
      registrationTypeLabel,
      apolfapLabel,
      primaryPrivateAreaId,
      emailLabel,
      phoneLabel,
    };
  }

  async verifyQrTokenForGuard(params: {
    rawQrToken: string;
    guardUserId: string;
  }): Promise<ScannedPersonSnapshot> {
    if (isWellFormedGeneralQrToken(params.rawQrToken)) {
      throw new Error(
        "Este código corresponde al QR general de acceso. Para el escáner de guardias debes escanear el QR personal del usuario.",
      );
    }

    if (!isWellFormedQrToken(params.rawQrToken)) {
      throw new Error("El código QR leído no tiene un formato válido del sistema Insulae.");
    }

    const tokenHash = hashQrToken(params.rawQrToken);
    const credential = await prisma.userQrCredential.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        condominiumId: true,
        userId: true,
        isActive: true,
        revokedAt: true,
      },
    });

    if (!credential) {
      throw new Error("El código QR no corresponde a ninguna persona registrada.");
    }

    if (!credential.isActive || credential.revokedAt !== null) {
      throw new Error("Este código QR fue revocado o invalidado y no permite registrar entradas.");
    }

    const snapshot = await this.resolvePersonSnapshot(credential.userId);
    if (!snapshot) {
      throw new Error("La persona asociada a este código QR no se encuentra activa en el directorio.");
    }

    const scanSessionToken = signScanConfirmationToken({
      credentialId: credential.id,
      userId: snapshot.userId,
      condominiumId: snapshot.condominiumId,
      guardUserId: params.guardUserId,
    });

    return {
      fullName: snapshot.fullName,
      directoryRefLabel: snapshot.directoryRefLabel,
      personTypeLabel: snapshot.personTypeLabel,
      registrationTypeLabel: snapshot.registrationTypeLabel,
      apolfapLabel: snapshot.apolfapLabel,
      emailLabel: snapshot.emailLabel,
      phoneLabel: snapshot.phoneLabel,
      scanSessionToken,
    };
  }

  async registerEntryFromVerifiedScan(params: {
    scanSessionToken: string;
    guardUserId: string;
    guardSessionName?: string | null;
  }): Promise<RegisteredEntryConfirmation> {
    const tokenPayload = verifyScanConfirmationToken(params.scanSessionToken);
    if (!tokenPayload || tokenPayload.guardUserId !== params.guardUserId) {
      throw new Error("La lectura de QR expiró o no es válida. Por favor escanea el código nuevamente.");
    }

    // 1. Verificar idempotencia por nonce (doble clic o reintento de red con el mismo token de lectura)
    const existingByNonce = await prisma.accessEntryLog.findUnique({
      where: { scanNonce: tokenPayload.nonce },
    });

    if (existingByNonce) {
      return {
        entryId: existingByNonce.id,
        enteredAt: existingByNonce.enteredAt.toISOString(),
        personFullName: existingByNonce.personFullName,
        personTypeLabel: existingByNonce.personTypeLabel,
        registrationTypeLabel: existingByNonce.registrationTypeLabel,
        apolfapSnapshot: existingByNonce.apolfapSnapshot,
        guardFullName: existingByNonce.guardFullName,
        accessMethod: existingByNonce.accessMethod,
        accessPointLabel: existingByNonce.accessPointLabel,
        wasDuplicatePrevented: true,
      };
    }

    // 2. Revalidar credencial QR y estado activo de la persona en el momento exacto de registrar
    const [credential, guardUser, snapshot] = await Promise.all([
      prisma.userQrCredential.findUnique({
        where: { id: tokenPayload.credentialId },
        select: {
          id: true,
          userId: true,
          condominiumId: true,
          isActive: true,
          revokedAt: true,
        },
      }),
      prisma.user.findUnique({
        where: { id: params.guardUserId },
        select: {
          id: true,
          isActive: true,
          firstName: true,
          lastName: true,
          lastNamePaterno: true,
          lastNameMaterno: true,
          businessName: true,
          commercialName: true,
        },
      }),
      this.resolvePersonSnapshot(tokenPayload.userId),
    ]);

    if (
      !credential ||
      credential.userId !== tokenPayload.userId ||
      credential.condominiumId !== tokenPayload.condominiumId ||
      !credential.isActive ||
      credential.revokedAt !== null
    ) {
      throw new Error("El código QR ya no es válido o fue revocado. No se registró la entrada.");
    }

    if (!snapshot) {
      throw new Error("La persona identificada ya no se encuentra activa en el directorio.");
    }

    if (!guardUser || !guardUser.isActive) {
      throw new Error("La cuenta del guardia no se encuentra activa.");
    }

    const resolvedGuardName = buildPersonFullName(guardUser);
    const guardFullName =
      resolvedGuardName !== "Sin información"
        ? resolvedGuardName
        : params.guardSessionName?.trim() || "Guardia en turno";

    // 3. Ventana corta anti-rebote (10 segundos) para la misma persona, evitando duplicados involuntarios
    const duplicateWindowStart = new Date(Date.now() - 10_000);
    const recentDuplicate = await prisma.accessEntryLog.findFirst({
      where: {
        condominiumId: snapshot.condominiumId,
        userId: snapshot.userId,
        enteredAt: { gte: duplicateWindowStart },
      },
      orderBy: { enteredAt: "desc" },
    });

    if (recentDuplicate) {
      return {
        entryId: recentDuplicate.id,
        enteredAt: recentDuplicate.enteredAt.toISOString(),
        personFullName: recentDuplicate.personFullName,
        personTypeLabel: recentDuplicate.personTypeLabel,
        registrationTypeLabel: recentDuplicate.registrationTypeLabel,
        apolfapSnapshot: recentDuplicate.apolfapSnapshot,
        guardFullName: recentDuplicate.guardFullName,
        accessMethod: recentDuplicate.accessMethod,
        accessPointLabel: recentDuplicate.accessPointLabel,
        wasDuplicatePrevented: true,
      };
    }

    const now = new Date();
    try {
      const created = await prisma.accessEntryLog.create({
        data: {
          condominiumId: snapshot.condominiumId,
          userId: snapshot.userId,
          qrCredentialId: credential.id,
          guardUserId: guardUser.id,
          privateAreaId: snapshot.primaryPrivateAreaId,
          enteredAt: now,
          scanNonce: tokenPayload.nonce,
          personFullName: snapshot.fullName,
          personTypeLabel: snapshot.personTypeLabel,
          registrationTypeLabel: snapshot.registrationTypeLabel,
          apolfapSnapshot: snapshot.apolfapLabel,
          guardFullName,
          accessMethod: ACCESS_METHODS.QR_PERSONAL_GUARDIA,
          accessPointLabel: PROJECT_SCOPE.condominiumName,
        },
      });

      return {
        entryId: created.id,
        enteredAt: created.enteredAt.toISOString(),
        personFullName: created.personFullName,
        personTypeLabel: created.personTypeLabel,
        registrationTypeLabel: created.registrationTypeLabel,
        apolfapSnapshot: created.apolfapSnapshot,
        guardFullName: created.guardFullName,
        accessMethod: created.accessMethod,
        accessPointLabel: created.accessPointLabel,
        wasDuplicatePrevented: false,
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const concurrent = await prisma.accessEntryLog.findUnique({
          where: { scanNonce: tokenPayload.nonce },
        });
        if (concurrent) {
          return {
            entryId: concurrent.id,
            enteredAt: concurrent.enteredAt.toISOString(),
            personFullName: concurrent.personFullName,
            personTypeLabel: concurrent.personTypeLabel,
            registrationTypeLabel: concurrent.registrationTypeLabel,
            apolfapSnapshot: concurrent.apolfapSnapshot,
            guardFullName: concurrent.guardFullName,
            accessMethod: concurrent.accessMethod,
            accessPointLabel: concurrent.accessPointLabel,
            wasDuplicatePrevented: true,
          };
        }
      }
      throw error;
    }
  }

  private async unwrapAndMigrateGeneralQrTokenIfNeeded(record: {
    id: string;
    qrToken: string;
    isActive: boolean;
  }): Promise<string> {
    const { plainToken, needsReencryption } = decryptStoredQrTokenWithMetadata(record.qrToken);
    if (needsReencryption && record.isActive) {
      const reencrypted = encryptQrTokenForStorage(plainToken);
      await prisma.generalAccessQr
        .update({
          where: { id: record.id },
          data: { qrToken: reencrypted },
        })
        .catch((err) => {
          console.warn("[AccessControl] No se pudo re-cifrar QR general en lectura:", err);
        });
    }
    return plainToken;
  }

  async getGeneralAccessQr(): Promise<GeneralAccessQrView | null> {
    const condominium = await this.resolveActiveCondominium();
    if (!condominium) return null;

    const record = await prisma.generalAccessQr.findUnique({
      where: {
        condominiumId_accessPointCode: {
          condominiumId: condominium.id,
          accessPointCode: GENERAL_ACCESS_POINT.code,
        },
      },
      select: {
        id: true,
        condominiumId: true,
        accessPointCode: true,
        accessPointName: true,
        qrToken: true,
        isActive: true,
        generatedAt: true,
        updatedAt: true,
      },
    });

    if (!record || !record.isActive) return null;

    let plainToken = "";
    try {
      plainToken = await this.unwrapAndMigrateGeneralQrTokenIfNeeded(record);
    } catch (err) {
      console.warn(
        `[AccessControl] No se pudo descifrar QR general (${record.id}) con las claves configuradas:`,
        err instanceof Error ? err.message : err,
      );
      return null;
    }

    return {
      id: record.id,
      condominiumId: record.condominiumId,
      condominiumName: condominium.name,
      accessPointCode: record.accessPointCode,
      accessPointName: record.accessPointName,
      qrToken: plainToken,
      isActive: record.isActive,
      generatedAt: record.generatedAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    };
  }

  async getOrCreateGeneralAccessQr(params?: {
    actorUserId?: string | null;
    forceRegenerate?: boolean;
  }): Promise<GeneralAccessQrView> {
    const condominium = await this.resolveActiveCondominium();
    if (!condominium) {
      throw new Error("No se encontró un condominio activo para gestionar el QR general.");
    }

    const existing = await prisma.generalAccessQr.findUnique({
      where: {
        condominiumId_accessPointCode: {
          condominiumId: condominium.id,
          accessPointCode: GENERAL_ACCESS_POINT.code,
        },
      },
      select: {
        id: true,
        condominiumId: true,
        accessPointCode: true,
        accessPointName: true,
        qrToken: true,
        isActive: true,
        generatedAt: true,
        updatedAt: true,
      },
    });

    if (existing && existing.isActive && !params?.forceRegenerate) {
      try {
        const plainToken = await this.unwrapAndMigrateGeneralQrTokenIfNeeded(existing);
        return {
          id: existing.id,
          condominiumId: existing.condominiumId,
          condominiumName: condominium.name,
          accessPointCode: existing.accessPointCode,
          accessPointName: existing.accessPointName,
          qrToken: plainToken,
          isActive: true,
          generatedAt: existing.generatedAt.toISOString(),
          updatedAt: existing.updatedAt.toISOString(),
        };
      } catch (err) {
        console.warn(
          `[AccessControl] No se pudo descifrar QR general existente (${existing.id}) con las claves de este entorno:`,
          err instanceof Error ? err.message : err,
        );
        return {
          id: existing.id,
          condominiumId: existing.condominiumId,
          condominiumName: condominium.name,
          accessPointCode: existing.accessPointCode,
          accessPointName: existing.accessPointName,
          qrToken: "",
          isActive: false,
          generatedAt: existing.generatedAt.toISOString(),
          updatedAt: existing.updatedAt.toISOString(),
        };
      }
    }

    const plainQrToken = generateGeneralAccessQrToken();
    const encryptedQrToken = encryptQrTokenForStorage(plainQrToken);
    const tokenHash = hashQrToken(plainQrToken);
    const now = new Date();

    const saved = await prisma.generalAccessQr.upsert({
      where: {
        condominiumId_accessPointCode: {
          condominiumId: condominium.id,
          accessPointCode: GENERAL_ACCESS_POINT.code,
        },
      },
      create: {
        condominiumId: condominium.id,
        accessPointCode: GENERAL_ACCESS_POINT.code,
        accessPointName: GENERAL_ACCESS_POINT.name,
        qrToken: encryptedQrToken,
        tokenHash,
        isActive: true,
        generatedAt: now,
        generatedByUserId: params?.actorUserId ?? null,
      },
      update: {
        accessPointName: GENERAL_ACCESS_POINT.name,
        qrToken: encryptedQrToken,
        tokenHash,
        isActive: true,
        generatedAt: now,
        generatedByUserId: params?.actorUserId ?? null,
      },
      select: {
        id: true,
        condominiumId: true,
        accessPointCode: true,
        accessPointName: true,
        isActive: true,
        generatedAt: true,
        updatedAt: true,
      },
    });

    return {
      id: saved.id,
      condominiumId: saved.condominiumId,
      condominiumName: condominium.name,
      accessPointCode: saved.accessPointCode,
      accessPointName: saved.accessPointName,
      qrToken: plainQrToken,
      isActive: saved.isActive,
      generatedAt: saved.generatedAt.toISOString(),
      updatedAt: saved.updatedAt.toISOString(),
    };
  }

  /**
   * Registra la entrada autónoma del usuario autenticado al escanear el QR general oficial de Val'Quirico.
   * Nunca acepta un ID de persona distinto a la sesión autenticada.
   */
  async registerAutonomousGeneralQrEntry(params: {
    rawQrToken: string;
    authenticatedUserId: string;
    clientAttemptId?: string | null;
  }): Promise<RegisteredEntryConfirmation> {
    const trimmedToken = params.rawQrToken?.trim() ?? "";
    if (!isWellFormedGeneralQrToken(trimmedToken)) {
      throw new Error(
        "El código QR escaneado no corresponde al QR general oficial de acceso de Val'Quirico.",
      );
    }

    const condominium = await this.resolveActiveCondominium();
    if (!condominium) {
      throw new Error("No se encontró un condominio activo configurado.");
    }

    const tokenHash = hashQrToken(trimmedToken);
    const generalQr = await prisma.generalAccessQr.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        condominiumId: true,
        accessPointCode: true,
        accessPointName: true,
        isActive: true,
      },
    });

    if (
      !generalQr ||
      !generalQr.isActive ||
      generalQr.condominiumId !== condominium.id ||
      generalQr.accessPointCode !== GENERAL_ACCESS_POINT.code
    ) {
      throw new Error(
        "El código QR leído no es el QR general oficial vigente para el punto de acceso de Val'Quirico.",
      );
    }

    const snapshot = await this.resolvePersonSnapshot(params.authenticatedUserId);
    if (!snapshot) {
      throw new Error("Tu cuenta no se encuentra activa en el directorio.");
    }

    if (snapshot.condominiumId !== generalQr.condominiumId) {
      throw new Error("Tu cuenta no pertenece al condominio configurado para este punto de acceso.");
    }

    const scanNonce = deriveAutonomousScanNonce({
      userId: snapshot.userId,
      generalQrId: generalQr.id,
      clientAttemptId: params.clientAttemptId,
    });

    // 1. Idempotencia exacta por nonce de intento
    const existingByNonce = await prisma.accessEntryLog.findUnique({
      where: { scanNonce },
    });
    if (existingByNonce) {
      return {
        entryId: existingByNonce.id,
        enteredAt: existingByNonce.enteredAt.toISOString(),
        personFullName: existingByNonce.personFullName,
        personTypeLabel: existingByNonce.personTypeLabel,
        registrationTypeLabel: existingByNonce.registrationTypeLabel,
        apolfapSnapshot: existingByNonce.apolfapSnapshot,
        guardFullName: existingByNonce.guardFullName,
        accessMethod: existingByNonce.accessMethod,
        accessPointLabel: existingByNonce.accessPointLabel,
        wasDuplicatePrevented: true,
      };
    }

    // 2. Ventana anti-rebote (30 segundos) para evitar múltiples registros accidentales del mismo usuario
    const duplicateWindowStart = new Date(Date.now() - 30_000);
    const recentDuplicate = await prisma.accessEntryLog.findFirst({
      where: {
        condominiumId: snapshot.condominiumId,
        userId: snapshot.userId,
        generalAccessQrId: generalQr.id,
        enteredAt: { gte: duplicateWindowStart },
      },
      orderBy: { enteredAt: "desc" },
    });

    if (recentDuplicate) {
      return {
        entryId: recentDuplicate.id,
        enteredAt: recentDuplicate.enteredAt.toISOString(),
        personFullName: recentDuplicate.personFullName,
        personTypeLabel: recentDuplicate.personTypeLabel,
        registrationTypeLabel: recentDuplicate.registrationTypeLabel,
        apolfapSnapshot: recentDuplicate.apolfapSnapshot,
        guardFullName: recentDuplicate.guardFullName,
        accessMethod: recentDuplicate.accessMethod,
        accessPointLabel: recentDuplicate.accessPointLabel,
        wasDuplicatePrevented: true,
      };
    }

    const now = new Date();
    try {
      const created = await prisma.accessEntryLog.create({
        data: {
          condominiumId: snapshot.condominiumId,
          userId: snapshot.userId,
          qrCredentialId: null,
          generalAccessQrId: generalQr.id,
          guardUserId: snapshot.userId,
          privateAreaId: snapshot.primaryPrivateAreaId,
          enteredAt: now,
          scanNonce,
          personFullName: snapshot.fullName,
          personTypeLabel: snapshot.personTypeLabel,
          registrationTypeLabel: snapshot.registrationTypeLabel,
          apolfapSnapshot: snapshot.apolfapLabel,
          guardFullName: "Registro autónomo (QR general)",
          accessMethod: ACCESS_METHODS.QR_GENERAL_AUTONOMO,
          accessPointLabel: generalQr.accessPointName,
        },
      });

      return {
        entryId: created.id,
        enteredAt: created.enteredAt.toISOString(),
        personFullName: created.personFullName,
        personTypeLabel: created.personTypeLabel,
        registrationTypeLabel: created.registrationTypeLabel,
        apolfapSnapshot: created.apolfapSnapshot,
        guardFullName: created.guardFullName,
        accessMethod: created.accessMethod,
        accessPointLabel: created.accessPointLabel,
        wasDuplicatePrevented: false,
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const concurrent = await prisma.accessEntryLog.findUnique({
          where: { scanNonce },
        });
        if (concurrent) {
          return {
            entryId: concurrent.id,
            enteredAt: concurrent.enteredAt.toISOString(),
            personFullName: concurrent.personFullName,
            personTypeLabel: concurrent.personTypeLabel,
            registrationTypeLabel: concurrent.registrationTypeLabel,
            apolfapSnapshot: concurrent.apolfapSnapshot,
            guardFullName: concurrent.guardFullName,
            accessMethod: concurrent.accessMethod,
            accessPointLabel: concurrent.accessPointLabel,
            wasDuplicatePrevented: true,
          };
        }
      }
      throw error;
    }
  }

  async getAccessEntryHistory(
    filters: AccessEntryHistoryFilters,
  ): Promise<AccessEntryHistoryPage | null> {
    const condominium = await this.resolveActiveCondominium();
    if (!condominium) return null;

    const normalizedQuery = normalizeSearchText(filters.query);
    const tokens = normalizedQuery.split(/\s+/).filter(Boolean);

    const whereConditions: Prisma.Sql[] = [
      Prisma.sql`e."condominiumId" = ${condominium.id}`,
    ];

    for (const token of tokens) {
      const pattern = `%${escapeLikePattern(token)}%`;
      whereConditions.push(
        Prisma.sql`(
          translate(lower(coalesce(e."personFullName", '')), ${PG_ACCENTED_CHARS}, ${PG_PLAIN_CHARS}) LIKE ${pattern} ESCAPE '\\'
          OR translate(lower(coalesce(e."apolfapSnapshot", '')), ${PG_ACCENTED_CHARS}, ${PG_PLAIN_CHARS}) LIKE ${pattern} ESCAPE '\\'
          OR translate(lower(coalesce(e."guardFullName", '')), ${PG_ACCENTED_CHARS}, ${PG_PLAIN_CHARS}) LIKE ${pattern} ESCAPE '\\'
          OR translate(lower(coalesce(e."accessPointLabel", '')), ${PG_ACCENTED_CHARS}, ${PG_PLAIN_CHARS}) LIKE ${pattern} ESCAPE '\\'
        )`,
      );
    }

    if (filters.dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(filters.dateFrom.trim())) {
      const start = new Date(`${filters.dateFrom.trim()}T00:00:00.000-06:00`);
      if (!Number.isNaN(start.getTime())) {
        whereConditions.push(Prisma.sql`e."enteredAt" >= ${start}`);
      }
    }

    if (filters.dateTo && /^\d{4}-\d{2}-\d{2}$/.test(filters.dateTo.trim())) {
      const end = new Date(`${filters.dateTo.trim()}T23:59:59.999-06:00`);
      if (!Number.isNaN(end.getTime())) {
        whereConditions.push(Prisma.sql`e."enteredAt" <= ${end}`);
      }
    }

    const whereSql = Prisma.join(whereConditions, " AND ");

    // inicio del día en hora local de México (UTC-6)
    const now = new Date();
    const mxNow = new Date(now.getTime() - 6 * 60 * 60 * 1000);
    const mxDateStr = mxNow.toISOString().slice(0, 10);
    const todayStart = new Date(`${mxDateStr}T00:00:00.000-06:00`);

    const [countRows, kpiRows] = await Promise.all([
      prisma.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`
        SELECT COUNT(*)::bigint AS count
        FROM "AccessEntryLog" e
        WHERE ${whereSql}
      `),
      prisma.$queryRaw<
        Array<{ totalEntries: bigint; todayEntries: bigint; uniquePeopleCount: bigint }>
      >(Prisma.sql`
        SELECT
          COUNT(*)::bigint AS "totalEntries",
          COUNT(*) FILTER (WHERE "enteredAt" >= ${todayStart})::bigint AS "todayEntries",
          COUNT(DISTINCT "userId")::bigint AS "uniquePeopleCount"
        FROM "AccessEntryLog"
        WHERE "condominiumId" = ${condominium.id}
      `),
    ]);

    const totalRows = Number(countRows[0]?.count ?? 0);
    const pageSize = Math.max(1, Math.min(filters.pageSize || 50, 200));
    const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
    const page = Math.min(Math.max(1, filters.page || 1), totalPages);
    const offset = (page - 1) * pageSize;

    const rows =
      totalRows === 0
        ? []
        : await prisma.$queryRaw<
            Array<{
              id: string;
              enteredAt: Date;
              personFullName: string;
              personTypeLabel: string;
              registrationTypeLabel: string;
              apolfapSnapshot: string;
              guardFullName: string;
              accessMethod: string;
              accessPointLabel: string;
            }>
          >(Prisma.sql`
            SELECT
              e."id",
              e."enteredAt",
              e."personFullName",
              e."personTypeLabel",
              e."registrationTypeLabel",
              e."apolfapSnapshot",
              e."guardFullName",
              e."accessMethod",
              e."accessPointLabel"
            FROM "AccessEntryLog" e
            WHERE ${whereSql}
            ORDER BY e."enteredAt" DESC, e."id" DESC
            LIMIT ${pageSize} OFFSET ${offset}
          `);

    const kpi = kpiRows[0];

    return {
      condominiumId: condominium.id,
      condominiumName: condominium.name,
      totalEntries: Number(kpi?.totalEntries ?? 0),
      todayEntries: Number(kpi?.todayEntries ?? 0),
      uniquePeopleCount: Number(kpi?.uniquePeopleCount ?? 0),
      rows: rows.map((r) => ({
        id: r.id,
        enteredAt: new Date(r.enteredAt),
        personFullName: r.personFullName,
        personTypeLabel: r.personTypeLabel,
        registrationTypeLabel: r.registrationTypeLabel,
        apolfapSnapshot: r.apolfapSnapshot,
        guardFullName: r.guardFullName,
        accessMethod: r.accessMethod,
        accessPointLabel: r.accessPointLabel,
      })),
      pagination: {
        page,
        pageSize,
        totalRows,
        totalPages,
        hasPrev: page > 1,
        hasNext: page < totalPages,
      },
    };
  }
}

export const accessControlRepository = new PrismaAccessControlRepository();
