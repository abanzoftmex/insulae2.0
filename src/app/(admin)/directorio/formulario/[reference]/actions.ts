"use server";
import { revalidatePath } from "next/cache";
import { assertPermission } from "@/shared/application/auth/guards";
import { MODULES } from "@/shared/application/auth/modules";
import {
  getPermissionsForUser,
  getUserPermissions,
  hasEntradaQrPermission,
  hasPermission,
  readAdminSession,
} from "@/shared/application/auth/permissions";
import {
  accessControlRepository,
  type DirectoryQrCredentialView,
  type RegisteredEntryConfirmation,
} from "@/modules/access-control";

import { updateDirectoryContactUseCase } from "@/modules/directory";
import type { DirectoryContactUpdatePayload } from "@/modules/directory/domain/directory";
import { prisma } from "@/shared/infrastructure/db/prisma";
import { appOrigin } from "@/shared/infrastructure/app-origin";
import { buildProvisionalPasswordEmailHtml } from "@/shared/infrastructure/email/auth-email-templates";
import { resolveFooterLogoAsset } from "@/shared/infrastructure/email/email-footer-asset";
import crypto from "crypto";

function cleanUserId(id: string): string {
  let decoded = id.trim();
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // ignore
  }
  if (decoded.includes(":commerce:")) {
    return decoded.split(":commerce:")[0] ?? decoded;
  }
  return decoded.split(":")[0] ?? decoded;
}

export async function saveDirectoryContactAction(id: string, data: DirectoryContactUpdatePayload) {
  try {
    await assertPermission(MODULES.DIRECTORIO, "canUpdate");
    const targetId = cleanUserId(id);
    const res = await updateDirectoryContactUseCase.execute({ id: targetId, data });
    revalidatePath("/directorio");
    revalidatePath(`/directorio/formulario/${encodeURIComponent(id)}`);
    return { ok: true, message: "Contacto actualizado correctamente.", idVq: res.idVq };
  } catch (error) {
    console.error("[saveDirectoryContactAction] failed", error);
    return {
      ok: false,
      message: error instanceof Error ? error.message : "No se pudo actualizar el contacto.",
    };
  }
}

function hashSHA256(text: string): string {
  return crypto.createHash("sha256").update(text).digest("hex");
}

export async function updatePasswordAction(id: string, passwordPlain: string) {
  try {
    await assertPermission(MODULES.DIRECTORIO, "canUpdate");
    const targetId = cleanUserId(id);
    await prisma.user.update({
      where: { id: targetId },
      data: { passwordHash: hashSHA256(passwordPlain) },
    });
    return { ok: true, message: "Contraseña actualizada correctamente." };
  } catch (error) {
    console.error("[updatePasswordAction] failed", error);
    return { ok: false, message: "No se pudo actualizar la contraseña." };
  }
}

function generateRandomPassword(length = 8): string {
  const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$";
  let password = "";
  for (let i = 0; i < length; i++) {
    const randomIndex = crypto.randomInt(0, chars.length);
    password += chars[randomIndex];
  }
  return password;
}

export async function generateTemporaryPasswordAction(id: string) {
  try {
    await assertPermission(MODULES.DIRECTORIO, "canUpdate");
    const targetId = cleanUserId(id);
    const user = await prisma.user.findUnique({
      where: { id: targetId },
      include: {
        condominium: true,
      },
    });

    if (!user) {
      return { ok: false, message: "Usuario no encontrado." };
    }

    const emailRecipient = user.email || user.personalEmail || user.businessEmail;
    if (!emailRecipient || emailRecipient.trim() === "") {
      return { ok: false, message: "El usuario no tiene ningún correo electrónico configurado." };
    }

    const tempPassword = generateRandomPassword(8);
    const passwordHash = hashSHA256(tempPassword);

    await prisma.user.update({
      where: { id },
      data: { passwordHash },
    });

    const condominiumName = user.condominium?.name || "Val'Quirico";
    const subject = `Contraseña provisional - Condominio ${condominiumName}`;
    
    const origin = await appOrigin();
    const recipientName = [user.firstName, user.lastName].filter(Boolean).join(" ");
    const footerLogo = resolveFooterLogoAsset(origin);
    const emailBody = buildProvisionalPasswordEmailHtml({
      recipientName,
      tempPassword,
      condominiumName,
      loginUrl: `${origin}/login`,
      logoUrl: `${origin}/brand/valquirico-logo-light.png`,
      appBaseUrl: origin,
      footerLogoSrc: footerLogo.footerLogoSrc,
    });

    const resendApiKey = process.env.RESEND_API_KEY;
    if (!resendApiKey) {
      console.warn("[generateTemporaryPasswordAction] RESEND_API_KEY no configurado. Loggeando contraseña provisional en consola:", tempPassword);
      return {
        ok: true,
        message: `Contraseña provisional generada: "${tempPassword}". (El envío por correo está deshabilitado en desarrollo porque la variable RESEND_API_KEY no está configurada).`,
        password: tempPassword,
      };
    }

    const { Resend } = await import("resend");
    const resend = new Resend(resendApiKey);

    const fromSender =
      process.env.ADMIN_MAIL_FROM ||
      `Condominio ${condominiumName} <finanzas@info.valquirico.com>`;

    const { error } = await resend.emails.send({
      from: fromSender,
      to: emailRecipient,
      subject,
      html: emailBody,
      ...(footerLogo.sdkAttachment ? { attachments: [footerLogo.sdkAttachment] } : {}),
    });

    if (error) {
      console.error("[generateTemporaryPasswordAction] Resend error:", error);
      return { ok: false, message: `Error al enviar correo: ${error.message}` };
    }

    return {
      ok: true,
      message: `Contraseña provisional enviada a ${emailRecipient} correctamente.`,
      password: tempPassword,
    };
  } catch (error) {
    console.error("[generateTemporaryPasswordAction] failed", error);
    return { ok: false, message: "No se pudo generar ni enviar la contraseña provisional." };
  }
}

const defaultTypes = [
  { code: "8-01", description: "Condómino" },
  { code: "8-02", description: "Conyuge" },
  { code: "8-03", description: "Hijos" },
  { code: "8-04", description: "Familiares" },
  { code: "8-05", description: "Personal a cargo" },
  { code: "8-06", description: "Visitas" },
  { code: "8-80", description: "Autorización para arrendar" },
  { code: "8-70", description: "Arrendatario" },
  { code: "8-71", description: "Conyuge" },
  { code: "8-72", description: "Hijos" },
  { code: "8-73", description: "Familiares" },
  { code: "8-74", description: "Personal a cargo" },
  { code: "8-75", description: "Visitas" },
  { code: "8-76", description: "Mascotas" },
  { code: "8-77", description: "Autos" },
  { code: "8-88", description: "Autorización para arrendar" },
  { code: "8-61", description: "Arrendatario" },
  { code: "8-11", description: "Empleados" },
  { code: "8-12", description: "Visitas" },
];

async function ensureRegistrationTypesExist(condominiumId: string) {
  const count = await prisma.registrationType.count({
    where: { condominiumId, isActive: true },
  });
  if (count === 0) {
    await prisma.registrationType.createMany({
      data: defaultTypes.map((t) => ({
        condominiumId,
        code: t.code,
        description: t.description,
      })),
    });
  }
}

export async function getRegistrationTypesAction(condominiumId: string) {
  try {
    await assertPermission(MODULES.DIRECTORIO, "canRead");
    await ensureRegistrationTypesExist(condominiumId);
    const items = await prisma.registrationType.findMany({
      where: { condominiumId, isActive: true },
      orderBy: { code: "asc" },
    });
    return { ok: true, data: items };
  } catch (error) {
    console.error("[getRegistrationTypesAction] failed", error);
    return { ok: false, data: [] };
  }
}

export async function addRegistrationTypeAction(condominiumId: string, description: string) {
  try {
    await assertPermission(MODULES.DIRECTORIO, "canCreate");
    await ensureRegistrationTypesExist(condominiumId);
    const existing = await prisma.registrationType.findMany({
      where: { condominiumId, isActive: true },
      select: { code: true },
    });
    const existingCodes = new Set(existing.map((e) => e.code));

    let index = 1;
    let nextCode = "";
    while (true) {
      nextCode = `8-${String(index).padStart(2, "0")}`;
      if (!existingCodes.has(nextCode)) {
        break;
      }
      index++;
    }

    const newItem = await prisma.registrationType.create({
      data: {
        condominiumId,
        code: nextCode,
        description,
      },
    });

    return { ok: true, data: newItem };
  } catch (error) {
    console.error("[addRegistrationTypeAction] failed", error);
    return { ok: false, message: "No se pudo agregar la descripción." };
  }
}

export async function updateRegistrationTypeAction(id: string, description: string) {
  try {
    await assertPermission(MODULES.DIRECTORIO, "canUpdate");
    await prisma.registrationType.update({
      where: { id },
      data: { description },
    });
    return { ok: true };
  } catch (error) {
    console.error("[updateRegistrationTypeAction] failed", error);
    return { ok: false, message: "No se pudo actualizar la descripción." };
  }
}

export async function deleteRegistrationTypeAction(id: string) {
  try {
    await assertPermission(MODULES.DIRECTORIO, "canDelete");
    await prisma.registrationType.update({
      where: { id },
      data: { isActive: false },
    });
    return { ok: true };
  } catch (error) {
    console.error("[deleteRegistrationTypeAction] failed", error);
    return { ok: false, message: "No se pudo eliminar la descripción." };
  }
}

export async function createNestedUserAction(
  parentId: string,
  data: {
    firstName: string;
    lastNamePaterno?: string;
    lastNameMaterno?: string;
    curp?: string;
    personalPhone?: string;
    personalEmail?: string;
    birthDate?: string;
    gender?: string;
    registrationTypeCode: string;
    registrationTypeDesc: string;
    apolfap?: string;
  }
) {
  try {
    await assertPermission(MODULES.DIRECTORIO, "canCreate");
    const parent = await prisma.user.findUnique({
      where: { id: parentId },
      select: { idVq: true, apolfap: true, condominiumId: true }
    });

    if (!parent) {
      return { ok: false, message: "No se encontró el usuario principal." };
    }

    const parentIdVq = parent.idVq || "#000";
    const code = data.registrationTypeCode || "8-99";

    // Query active siblings (children of this parent)
    const siblings = await prisma.user.findMany({
      where: {
        parentId,
        isActive: true,
      },
      select: { idVq: true, registrationTypeCode: true }
    });

    const prefix = `${parentIdVq}-${code}-`;
    const usedSuffixes = new Set<number>();
    for (const sib of siblings) {
      if (sib.idVq && sib.idVq.startsWith(prefix)) {
        const suffixStr = sib.idVq.substring(prefix.length);
        const val = parseInt(suffixStr, 10);
        if (!isNaN(val)) {
          usedSuffixes.add(val);
        }
      }
    }

    let nextSuffix = 1;
    while (usedSuffixes.has(nextSuffix)) {
      nextSuffix++;
    }

    const generatedIdVq = `${parentIdVq}-${code}-${nextSuffix}`;

    const targetApol = (data.apolfap || parent.apolfap || "").trim();
    let computedChildEmail = null;
    if (targetApol && generatedIdVq) {
      computedChildEmail = `ID-${targetApol}${generatedIdVq.trim()}`;
    }

    const newChild = await prisma.user.create({
      data: {
        condominiumId: parent.condominiumId,
        parentId,
        idVq: generatedIdVq,
        apolfap: targetApol || null,
        userType: "INDIVIDUAL",
        firstName: data.firstName || null,
        lastName: `${data.lastNamePaterno || ""} ${data.lastNameMaterno || ""}`.trim() || null,
        lastNamePaterno: data.lastNamePaterno || null,
        lastNameMaterno: data.lastNameMaterno || null,
        curp: data.curp || null,
        personalPhone: data.personalPhone || null,
        personalEmail: data.personalEmail || null,
        birthDate: data.birthDate ? new Date(data.birthDate) : null,
        gender: data.gender || null,
        registrationTypeCode: data.registrationTypeCode || null,
        registrationTypeDesc: data.registrationTypeDesc || null,
        email: computedChildEmail,
        isActive: true,
      }
    });

    return { ok: true, message: "Usuario anidado creado con éxito.", data: newChild };
  } catch (error) {
    console.error("[createNestedUserAction] failed", error);
    return { ok: false, message: "No se pudo crear el usuario anidado." };
  }
}

export async function deleteNestedUserAction(id: string) {
  try {
    await assertPermission(MODULES.DIRECTORIO, "canDelete");
    await prisma.user.update({
      where: { id },
      data: { isActive: false }
    });
    return { ok: true, message: "Usuario anidado eliminado correctamente." };
  } catch (error) {
    console.error("[deleteNestedUserAction] failed", error);
    return { ok: false, message: "No se pudo eliminar el usuario anidado." };
  }
}

export async function unlinkCommerceFromPersonAction(userCommerceId: string) {
  try {
    await assertPermission(MODULES.DIRECTORIO, "canUpdate");
    await prisma.userCommerce.update({
      where: { id: userCommerceId },
      data: { isActive: false }
    });
    return { ok: true, message: "Comercio desvinculado de la persona correctamente." };
  } catch (error) {
    console.error("[unlinkCommerceFromPersonAction] failed", error);
    return { ok: false, message: "No se pudo desvincular el comercio." };
  }
}

export interface SaveCommerceInput {
  userId: string;
  userCommerceId?: string | null;
  commerceId?: string | null;
  name: string;
  businessName?: string | null;
  rfc?: string | null;
  phone?: string | null;
  email?: string | null;
  administrativeContactUserId?: string | null;
  operativeContactUserId?: string | null;
}

export async function saveCommerceForPersonAction(data: SaveCommerceInput) {
  try {
    await assertPermission(MODULES.DIRECTORIO, "canUpdate");
    const targetUserId = cleanUserId(data.userId);

    const user = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { condominiumId: true }
    });

    if (!user) {
      return { ok: false, message: "Usuario no encontrado." };
    }

    const trimmedName = data.name.trim();
    if (!trimmedName) {
      return { ok: false, message: "El nombre comercial es obligatorio." };
    }

    let targetCommerceId = data.commerceId ?? null;

    // 1. If commerceId exists, update the Commerce entity
    if (targetCommerceId) {
      await prisma.commerce.update({
        where: { id: targetCommerceId },
        data: {
          name: trimmedName,
          businessName: data.businessName?.trim() || null,
          rfc: data.rfc?.trim() || null,
          phone: data.phone?.trim() || null,
          email: data.email?.trim() || null,
          administrativeContactUserId: data.administrativeContactUserId || null,
          operativeContactUserId: data.operativeContactUserId || null,
        }
      });
    } else {
      // Check if commerce already exists with this name
      const existing = await prisma.commerce.findFirst({
        where: {
          condominiumId: user.condominiumId,
          name: { equals: trimmedName, mode: "insensitive" }
        }
      });

      if (existing) {
        targetCommerceId = existing.id;
        await prisma.commerce.update({
          where: { id: existing.id },
          data: {
            businessName: data.businessName?.trim() || existing.businessName,
            rfc: data.rfc?.trim() || existing.rfc,
            phone: data.phone?.trim() || existing.phone,
            email: data.email?.trim() || existing.email,
            administrativeContactUserId: data.administrativeContactUserId !== undefined 
              ? data.administrativeContactUserId 
              : existing.administrativeContactUserId,
            operativeContactUserId: data.operativeContactUserId !== undefined 
              ? data.operativeContactUserId 
              : existing.operativeContactUserId,
          }
        });
      } else {
        const newCommerce = await prisma.commerce.create({
          data: {
            condominiumId: user.condominiumId,
            name: trimmedName,
            businessName: data.businessName?.trim() || null,
            rfc: data.rfc?.trim() || null,
            phone: data.phone?.trim() || null,
            email: data.email?.trim() || null,
            administrativeContactUserId: data.administrativeContactUserId || null,
            operativeContactUserId: data.operativeContactUserId || null,
            isActive: true,
          }
        });
        targetCommerceId = newCommerce.id;
      }
    }

    // 2. Link or update UserCommerce
    if (data.userCommerceId) {
      await prisma.userCommerce.update({
        where: { id: data.userCommerceId },
        data: {
          commerceName: trimmedName,
          commerceId: targetCommerceId,
          isActive: true,
        }
      });
    } else {
      // Find if UserCommerce already exists for this user and commerce
      const existingUC = await prisma.userCommerce.findFirst({
        where: {
          userId: targetUserId,
          OR: [
            { commerceId: targetCommerceId },
            { commerceName: { equals: trimmedName, mode: "insensitive" } }
          ]
        }
      });

      if (existingUC) {
        await prisma.userCommerce.update({
          where: { id: existingUC.id },
          data: {
            commerceName: trimmedName,
            commerceId: targetCommerceId,
            isActive: true,
          }
        });
      } else {
        const count = await prisma.userCommerce.count({ where: { userId: targetUserId } });
        await prisma.userCommerce.create({
          data: {
            condominiumId: user.condominiumId,
            userId: targetUserId,
            commerceId: targetCommerceId,
            commerceName: trimmedName,
            sortOrder: count + 1,
            isActive: true,
          }
        });
      }
    }

    return { ok: true, message: "Comercio guardado y vinculado correctamente." };
  } catch (error) {
    console.error("[saveCommerceForPersonAction] failed", error);
    return { ok: false, message: "No se pudo guardar el comercio." };
  }
}

export async function registerGeneralQrEntryAction(
  rawQrToken: string,
  clientAttemptId?: string,
): Promise<{
  ok: boolean;
  message: string;
  entry?: RegisteredEntryConfirmation;
}> {
  try {
    const session = await readAdminSession();
    if (!session) {
      return {
        ok: false,
        message: "Debes iniciar sesión para registrar tu entrada.",
      };
    }

    // Validación obligatoria en backend directamente contra base de datos en cada intento
    const permissions = await getPermissionsForUser(session.userId);
    if (!hasEntradaQrPermission(permissions)) {
      return {
        ok: false,
        message:
          "No cuentas con el permiso ENTRADA QR activo para registrar tu entrada.",
      };
    }

    const entry = await accessControlRepository.registerAutonomousGeneralQrEntry({
      rawQrToken,
      authenticatedUserId: session.userId,
      clientAttemptId,
    });

    revalidatePath("/entradas-y-salidas");
    return {
      ok: true,
      message: "Acceso registrado",
      entry,
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "No fue posible registrar la entrada.",
    };
  }
}

export async function generatePersonQrCredentialAction(
  reference: string,
  forceRegenerate = false,
): Promise<{
  ok: boolean;
  message: string;
  credential?: DirectoryQrCredentialView;
}> {
  try {
    const session = await readAdminSession();
    if (!session) {
      return { ok: false, message: "Sesión no válida." };
    }

    const targetId = cleanUserId(reference);
    const permissions = await getUserPermissions();
    const canUpdateDirectory = hasPermission(permissions, MODULES.DIRECTORIO, "canUpdate");
    const isOwnProfile = session.userId === targetId;

    if (!canUpdateDirectory && !isOwnProfile) {
      return {
        ok: false,
        message: "No tienes permiso para generar el código QR de esta persona.",
      };
    }

    const credential = await accessControlRepository.getOrCreateQrCredentialForUser({
      userId: targetId,
      actorUserId: session.userId,
      forceRegenerate: canUpdateDirectory ? forceRegenerate : false,
    });

    revalidatePath(`/directorio/formulario/${encodeURIComponent(reference)}`);
    return {
      ok: true,
      message: "Código QR generado correctamente.",
      credential,
    };
  } catch (error) {
    console.error("[generatePersonQrCredentialAction] failed", error);
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "No se pudo generar el código QR.",
    };
  }
}

export async function revokePersonQrCredentialAction(
  reference: string,
): Promise<{
  ok: boolean;
  message: string;
  credential?: DirectoryQrCredentialView | null;
}> {
  try {
    await assertPermission(MODULES.DIRECTORIO, "canUpdate");
    const targetId = cleanUserId(reference);
    const credential = await accessControlRepository.revokeQrCredentialForUser({
      userId: targetId,
      reason: "Invalidado desde expediente maestro",
    });

    revalidatePath(`/directorio/formulario/${encodeURIComponent(reference)}`);
    return {
      ok: true,
      message: "Código QR invalidado correctamente.",
      credential,
    };
  } catch (error) {
    console.error("[revokePersonQrCredentialAction] failed", error);
    return {
      ok: false,
      message:
        error instanceof Error ? error.message : "No se pudo invalidar el código QR.",
    };
  }
}



