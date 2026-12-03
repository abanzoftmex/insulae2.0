-- CreateTable: GeneralAccessQr
CREATE TABLE IF NOT EXISTS "GeneralAccessQr" (
  "id" TEXT NOT NULL,
  "condominiumId" TEXT NOT NULL,
  "accessPointCode" TEXT NOT NULL,
  "accessPointName" TEXT NOT NULL,
  "qrToken" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "generatedByUserId" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "GeneralAccessQr_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "GeneralAccessQr_qrToken_key" ON "GeneralAccessQr"("qrToken");
CREATE UNIQUE INDEX IF NOT EXISTS "GeneralAccessQr_tokenHash_key" ON "GeneralAccessQr"("tokenHash");
CREATE UNIQUE INDEX IF NOT EXISTS "GeneralAccessQr_condominiumId_accessPointCode_key" ON "GeneralAccessQr"("condominiumId", "accessPointCode");
CREATE INDEX IF NOT EXISTS "GeneralAccessQr_condominiumId_isActive_idx" ON "GeneralAccessQr"("condominiumId", "isActive");

-- AlterTable: AccessEntryLog (non-destructive audit fields for general QR autonomous entries)
ALTER TABLE "AccessEntryLog"
  ADD COLUMN IF NOT EXISTS "generalAccessQrId" TEXT,
  ADD COLUMN IF NOT EXISTS "accessMethod" TEXT NOT NULL DEFAULT 'QR_PERSONAL_GUARDIA',
  ADD COLUMN IF NOT EXISTS "accessPointLabel" TEXT NOT NULL DEFAULT 'Val''Quirico';

CREATE INDEX IF NOT EXISTS "AccessEntryLog_generalAccessQrId_idx" ON "AccessEntryLog"("generalAccessQrId");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GeneralAccessQr_condominiumId_fkey') THEN
    ALTER TABLE "GeneralAccessQr"
      ADD CONSTRAINT "GeneralAccessQr_condominiumId_fkey"
      FOREIGN KEY ("condominiumId") REFERENCES "Condominium"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'GeneralAccessQr_generatedByUserId_fkey') THEN
    ALTER TABLE "GeneralAccessQr"
      ADD CONSTRAINT "GeneralAccessQr_generatedByUserId_fkey"
      FOREIGN KEY ("generatedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AccessEntryLog_generalAccessQrId_fkey') THEN
    ALTER TABLE "AccessEntryLog"
      ADD CONSTRAINT "AccessEntryLog_generalAccessQrId_fkey"
      FOREIGN KEY ("generalAccessQrId") REFERENCES "GeneralAccessQr"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Registrar permiso explícito "ENTRADA QR" en ModuleCatalog sin concederlo automáticamente a ningún rol
INSERT INTO "ModuleCatalog" ("id", "legacyId", "name", "isActive", "createdAt", "updatedAt")
SELECT gen_random_uuid(), NULL, 'ENTRADA QR', true, NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "ModuleCatalog" WHERE "name" = 'ENTRADA QR');
