-- CreateTable: UserQrCredential
CREATE TABLE IF NOT EXISTS "UserQrCredential" (
  "id" TEXT NOT NULL,
  "condominiumId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "qrToken" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "generatedByUserId" TEXT,
  "revokedAt" TIMESTAMP(3),
  "revokedReason" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "UserQrCredential_pkey" PRIMARY KEY ("id")
);

-- CreateTable: AccessEntryLog
CREATE TABLE IF NOT EXISTS "AccessEntryLog" (
  "id" TEXT NOT NULL,
  "condominiumId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "qrCredentialId" TEXT,
  "guardUserId" TEXT NOT NULL,
  "privateAreaId" TEXT,
  "enteredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "scanNonce" TEXT NOT NULL,
  "personFullName" TEXT NOT NULL,
  "personTypeLabel" TEXT NOT NULL,
  "registrationTypeLabel" TEXT NOT NULL,
  "apolfapSnapshot" TEXT NOT NULL,
  "guardFullName" TEXT NOT NULL,

  CONSTRAINT "AccessEntryLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "UserQrCredential_userId_key" ON "UserQrCredential"("userId");
CREATE UNIQUE INDEX IF NOT EXISTS "UserQrCredential_qrToken_key" ON "UserQrCredential"("qrToken");
CREATE UNIQUE INDEX IF NOT EXISTS "UserQrCredential_tokenHash_key" ON "UserQrCredential"("tokenHash");
CREATE INDEX IF NOT EXISTS "UserQrCredential_condominiumId_isActive_idx" ON "UserQrCredential"("condominiumId", "isActive");

CREATE UNIQUE INDEX IF NOT EXISTS "AccessEntryLog_scanNonce_key" ON "AccessEntryLog"("scanNonce");
CREATE INDEX IF NOT EXISTS "AccessEntryLog_condominiumId_enteredAt_idx" ON "AccessEntryLog"("condominiumId", "enteredAt" DESC);
CREATE INDEX IF NOT EXISTS "AccessEntryLog_condominiumId_userId_enteredAt_idx" ON "AccessEntryLog"("condominiumId", "userId", "enteredAt" DESC);
CREATE INDEX IF NOT EXISTS "AccessEntryLog_guardUserId_idx" ON "AccessEntryLog"("guardUserId");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'UserQrCredential_condominiumId_fkey') THEN
    ALTER TABLE "UserQrCredential"
      ADD CONSTRAINT "UserQrCredential_condominiumId_fkey"
      FOREIGN KEY ("condominiumId") REFERENCES "Condominium"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'UserQrCredential_userId_fkey') THEN
    ALTER TABLE "UserQrCredential"
      ADD CONSTRAINT "UserQrCredential_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'UserQrCredential_generatedByUserId_fkey') THEN
    ALTER TABLE "UserQrCredential"
      ADD CONSTRAINT "UserQrCredential_generatedByUserId_fkey"
      FOREIGN KEY ("generatedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AccessEntryLog_condominiumId_fkey') THEN
    ALTER TABLE "AccessEntryLog"
      ADD CONSTRAINT "AccessEntryLog_condominiumId_fkey"
      FOREIGN KEY ("condominiumId") REFERENCES "Condominium"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AccessEntryLog_userId_fkey') THEN
    ALTER TABLE "AccessEntryLog"
      ADD CONSTRAINT "AccessEntryLog_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AccessEntryLog_qrCredentialId_fkey') THEN
    ALTER TABLE "AccessEntryLog"
      ADD CONSTRAINT "AccessEntryLog_qrCredentialId_fkey"
      FOREIGN KEY ("qrCredentialId") REFERENCES "UserQrCredential"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AccessEntryLog_guardUserId_fkey') THEN
    ALTER TABLE "AccessEntryLog"
      ADD CONSTRAINT "AccessEntryLog_guardUserId_fkey"
      FOREIGN KEY ("guardUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AccessEntryLog_privateAreaId_fkey') THEN
    ALTER TABLE "AccessEntryLog"
      ADD CONSTRAINT "AccessEntryLog_privateAreaId_fkey"
      FOREIGN KEY ("privateAreaId") REFERENCES "PrivateArea"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Registrar módulos "Guardias" y "Entradas y salidas" en ModuleCatalog
INSERT INTO "ModuleCatalog" ("id", "legacyId", "name", "isActive", "createdAt", "updatedAt")
SELECT gen_random_uuid(), NULL, 'Guardias', true, NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "ModuleCatalog" WHERE "name" = 'Guardias');

INSERT INTO "ModuleCatalog" ("id", "legacyId", "name", "isActive", "createdAt", "updatedAt")
SELECT gen_random_uuid(), NULL, 'Entradas y salidas', true, NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "ModuleCatalog" WHERE "name" = 'Entradas y salidas');

-- Otorgar permisos completos sobre los nuevos módulos al rol Master
INSERT INTO "RolePermission" ("id", "roleId", "moduleId", "canCreate", "canUpdate", "canRead", "canDelete", "isActive", "createdAt", "updatedAt")
SELECT gen_random_uuid(), r."id", m."id", true, true, true, true, true, NOW(), NOW()
FROM "Role" r
CROSS JOIN "ModuleCatalog" m
WHERE r."name" = 'Master'
  AND r."legacyIdGral" = 0
  AND r."isActive" = true
  AND m."name" IN ('Guardias', 'Entradas y salidas')
  AND m."isActive" = true
ON CONFLICT ("roleId", "moduleId") DO UPDATE
SET "canCreate" = true, "canUpdate" = true, "canRead" = true, "canDelete" = true,
    "isActive" = true, "updatedAt" = NOW();
