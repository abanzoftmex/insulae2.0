import crypto from "node:crypto";

const QR_TOKEN_PREFIX = "IVQ1.";
const GENERAL_QR_TOKEN_PREFIX = "IVQG1.";
const ENCRYPTED_QR_PREFIX = "enc1.";
const SCAN_CONFIRM_PURPOSE = "qr-entry-1";
const SCAN_CONFIRM_TTL_SECONDS = 60 * 5; // 5 minutos para confirmar la lectura
const DEFAULT_DEV_SECRET = "dev-admin-session-secret-change-me";

function getSecret(): string {
  return process.env.ADMIN_SESSION_SECRET || process.env.NEXTAUTH_SECRET || DEFAULT_DEV_SECRET;
}

function deriveAesKeyFromSecret(secret: string): Buffer {
  return crypto.createHash("sha256").update(`insulae-qr-enc-v1:${secret}`).digest();
}

/**
 * Clave primaria dedicada para cifrado de credenciales QR.
 * Prioriza `QR_ENCRYPTION_SECRET` (independiente de los secretos de sesión) y solo
 * recurre a `ADMIN_SESSION_SECRET` / `NEXTAUTH_SECRET` si aún no se configuró.
 */
function getPrimaryQrEncryptionSecret(): string {
  const dedicated = process.env.QR_ENCRYPTION_SECRET?.trim();
  if (dedicated) return dedicated;
  const adminSecret = process.env.ADMIN_SESSION_SECRET?.trim();
  if (adminSecret) return adminSecret;
  const nextAuthSecret = process.env.NEXTAUTH_SECRET?.trim();
  if (nextAuthSecret) return nextAuthSecret;
  return DEFAULT_DEV_SECRET;
}

/**
 * Anillo ordenado de claves válidas para descifrado durante una rotación controlada:
 * 1) Clave primaria actual (`QR_ENCRYPTION_SECRET` o fallback activo).
 * 2) Claves anteriores explícitas en `QR_ENCRYPTION_PREVIOUS_SECRETS` (separadas por coma).
 * 3) Secretos de sesión (`ADMIN_SESSION_SECRET`, `NEXTAUTH_SECRET`, dev fallback) para transición sin cortes.
 */
function getQrDecryptionKeys(): Buffer[] {
  const previousList = (process.env.QR_ENCRYPTION_PREVIOUS_SECRETS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const orderedSecrets = [
    getPrimaryQrEncryptionSecret(),
    ...previousList,
    process.env.ADMIN_SESSION_SECRET?.trim() ?? "",
    process.env.NEXTAUTH_SECRET?.trim() ?? "",
    DEFAULT_DEV_SECRET,
  ].filter(Boolean);

  const uniqueSecrets = Array.from(new Set(orderedSecrets));
  return uniqueSecrets.map(deriveAesKeyFromSecret);
}

/**
 * Cifra el token opaco del QR en reposo con AES-256-GCM usando la clave primaria actual.
 */
export function encryptQrTokenForStorage(plainQrToken: string): string {
  const key = deriveAesKeyFromSecret(getPrimaryQrEncryptionSecret());
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plainQrToken.trim(), "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${ENCRYPTED_QR_PREFIX}${iv.toString("base64url")}.${authTag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export interface DecryptedQrTokenResult {
  plainToken: string;
  needsReencryption: boolean;
}

/**
 * Descifra el token almacenado en `UserQrCredential.qrToken` probando primero la clave primaria
 * y luego las claves de rotación/transición. Indica si requiere re-cifrado con la clave primaria.
 */
export function decryptStoredQrTokenWithMetadata(storedValue: string): DecryptedQrTokenResult {
  const trimmed = storedValue.trim();
  if (trimmed.startsWith(QR_TOKEN_PREFIX) || trimmed.startsWith(GENERAL_QR_TOKEN_PREFIX)) {
    return { plainToken: trimmed, needsReencryption: true };
  }
  if (!trimmed.startsWith(ENCRYPTED_QR_PREFIX)) {
    throw new Error("Formato de credencial QR almacenada no reconocido.");
  }

  const parts = trimmed.slice(ENCRYPTED_QR_PREFIX.length).split(".");
  if (parts.length !== 3) {
    throw new Error("Estructura de credencial QR cifrada inválida.");
  }

  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, "base64url");
  const authTag = Buffer.from(tagB64, "base64url");
  const ciphertext = Buffer.from(dataB64, "base64url");

  const keys = getQrDecryptionKeys();
  for (let i = 0; i < keys.length; i++) {
    try {
      const decipher = crypto.createDecipheriv("aes-256-gcm", keys[i], iv);
      decipher.setAuthTag(authTag);
      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
      return { plainToken: decrypted, needsReencryption: i > 0 };
    } catch {
      // Probar siguiente clave del anillo de rotación
    }
  }

  throw new Error("No fue posible descifrar la credencial QR con las claves configuradas.");
}

/**
 * Descifra el token almacenado en `UserQrCredential.qrToken`.
 * Mantiene compatibilidad de transición con tokens `IVQ1.*` previos sin invalidarlos.
 */
export function decryptStoredQrToken(storedValue: string): string {
  return decryptStoredQrTokenWithMetadata(storedValue).plainToken;
}

/**
 * Genera un identificador opaco de alta entropía (192 bits) para el QR.
 * No contiene ID interno del usuario ni datos personales.
 */
export function generateOpaqueQrToken(): string {
  const randomPart = crypto.randomBytes(24).toString("base64url");
  return `${QR_TOKEN_PREFIX}${randomPart}`;
}

export function hashQrToken(qrToken: string): string {
  return crypto.createHash("sha256").update(qrToken.trim()).digest("hex");
}

export function isWellFormedQrToken(raw: string | null | undefined): boolean {
  if (!raw || typeof raw !== "string") return false;
  const trimmed = raw.trim();
  return /^IVQ1\.[A-Za-z0-9_-]{32,64}$/.test(trimmed);
}

/**
 * Genera un token opaco de alta entropía (192 bits) exclusivo para el QR general de acceso.
 * Prefijo `IVQG1.` distinto al QR personal (`IVQ1.`), sin datos personales ni URLs manipulables.
 */
export function generateGeneralAccessQrToken(): string {
  const randomPart = crypto.randomBytes(24).toString("base64url");
  return `${GENERAL_QR_TOKEN_PREFIX}${randomPart}`;
}

export function isWellFormedGeneralQrToken(raw: string | null | undefined): boolean {
  if (!raw || typeof raw !== "string") return false;
  const trimmed = raw.trim();
  return /^IVQG1\.[A-Za-z0-9_-]{32,64}$/.test(trimmed);
}

/**
 * Deriva un nonce determinista por intento de escaneo autónomo para garantizar idempotencia
 * ante reintentos de red o eventos duplicados de cámara.
 */
export function deriveAutonomousScanNonce(params: {
  userId: string;
  generalQrId: string;
  clientAttemptId?: string | null;
}): string {
  const trimmedAttempt = params.clientAttemptId?.trim() ?? "";
  if (trimmedAttempt.length >= 8 && trimmedAttempt.length <= 128) {
    const digest = crypto
      .createHash("sha256")
      .update(`auto-entry-v1:${params.userId}:${params.generalQrId}:${trimmedAttempt}`)
      .digest("hex");
    return `auto_${digest.slice(0, 40)}`;
  }
  return `auto_${crypto.randomUUID()}`;
}

export interface ScanConfirmationTokenPayload {
  p: typeof SCAN_CONFIRM_PURPOSE;
  credentialId: string;
  userId: string;
  condominiumId: string;
  guardUserId: string;
  nonce: string;
  exp: number;
}

function hmacSign(body: string): string {
  return crypto.createHmac("sha256", getSecret()).update(body).digest("base64url");
}

export function signScanConfirmationToken(input: {
  credentialId: string;
  userId: string;
  condominiumId: string;
  guardUserId: string;
  nonce?: string;
}): string {
  const payload: ScanConfirmationTokenPayload = {
    p: SCAN_CONFIRM_PURPOSE,
    credentialId: input.credentialId,
    userId: input.userId,
    condominiumId: input.condominiumId,
    guardUserId: input.guardUserId,
    nonce: input.nonce ?? crypto.randomUUID(),
    exp: Math.floor(Date.now() / 1000) + SCAN_CONFIRM_TTL_SECONDS,
  };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = hmacSign(body);
  return `${body}.${sig}`;
}

export function verifyScanConfirmationToken(
  token: string | null | undefined,
): ScanConfirmationTokenPayload | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.trim().split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const expectedSig = hmacSign(body);
  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as ScanConfirmationTokenPayload;
    if (
      !decoded ||
      decoded.p !== SCAN_CONFIRM_PURPOSE ||
      typeof decoded.credentialId !== "string" ||
      typeof decoded.userId !== "string" ||
      typeof decoded.condominiumId !== "string" ||
      typeof decoded.guardUserId !== "string" ||
      typeof decoded.nonce !== "string" ||
      typeof decoded.exp !== "number"
    ) {
      return null;
    }
    if (decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}
