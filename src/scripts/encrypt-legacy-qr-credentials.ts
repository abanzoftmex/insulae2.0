import "dotenv/config";
import { prisma } from "@/shared/infrastructure/db/prisma";
import {
  decryptStoredQrTokenWithMetadata,
  encryptQrTokenForStorage,
  hashQrToken,
} from "@/modules/access-control";

/**
 * Script idempotente para cifrar/re-cifrar credenciales QR en `UserQrCredential`
 * (tanto legacy `IVQ1.*` en texto plano como `enc1.*` cifradas con una clave anterior)
 * usando la clave primaria actual (`QR_ENCRYPTION_SECRET`), sin alterar el token
 * subyacente, ni `tokenHash`, ni el estado de validez del QR.
 *
 * Uso:
 *   Dry-run (solo lectura): npx tsx --tsconfig tsconfig.json src/scripts/encrypt-legacy-qr-credentials.ts
 *   Aplicar cambios:        npx tsx --tsconfig tsconfig.json src/scripts/encrypt-legacy-qr-credentials.ts --apply
 */
async function main() {
  const apply = process.argv.includes("--apply");

  const credentials = await prisma.userQrCredential.findMany({
    select: {
      id: true,
      qrToken: true,
      tokenHash: true,
      isActive: true,
    },
  });

  let legacyPlaintextCount = 0;
  let previousKeyEncryptedCount = 0;
  let alreadyCurrentKeyCount = 0;
  let updatedCount = 0;

  for (const cred of credentials) {
    const isPlain = cred.qrToken.trim().startsWith("IVQ1.");
    const { plainToken, needsReencryption } = decryptStoredQrTokenWithMetadata(cred.qrToken);

    // Salvaguarda de integridad: el token descifrado debe corresponder exactamente al tokenHash almacenado
    if (hashQrToken(plainToken) !== cred.tokenHash) {
      throw new Error(
        `Inconsistencia de hash detectada en UserQrCredential.id=${cred.id}. Operación detenida.`,
      );
    }

    if (!needsReencryption) {
      alreadyCurrentKeyCount += 1;
      continue;
    }

    if (isPlain) {
      legacyPlaintextCount += 1;
    } else {
      previousKeyEncryptedCount += 1;
    }

    if (apply) {
      const reencrypted = encryptQrTokenForStorage(plainToken);
      await prisma.userQrCredential.update({
        where: { id: cred.id },
        data: { qrToken: reencrypted },
      });
      updatedCount += 1;
    }
  }

  console.log(
    JSON.stringify(
      {
        apply,
        totalCredentials: credentials.length,
        legacyPlaintextCount,
        previousKeyEncryptedCount,
        alreadyCurrentKeyCount,
        updatedCount,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
