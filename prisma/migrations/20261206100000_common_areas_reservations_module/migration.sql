-- Módulo integral de Áreas comunes, solicitudes y calendario de reservas.
-- Migración aditiva, no destructiva e idempotente.
-- No crea áreas comunes, aforos, tarifas ni reservas ficticias.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'CommonAreaRequestStatus') THEN
    CREATE TYPE "CommonAreaRequestStatus" AS ENUM ('PENDIENTE', 'APROBADA', 'RECHAZADA', 'CANCELADA', 'FINALIZADA');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'CommonAreaPaymentStatus') THEN
    CREATE TYPE "CommonAreaPaymentStatus" AS ENUM ('PAGADO', 'PENDIENTE', 'RECHAZADO');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'CommonAreaRefundStatus') THEN
    CREATE TYPE "CommonAreaRefundStatus" AS ENUM ('OK', 'PENDIENTE', 'NO_APLICABLE');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'CommonAreaRequestSource') THEN
    CREATE TYPE "CommonAreaRequestSource" AS ENUM ('ADMIN', 'MINISITIO');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "CommonAreaAuthRole" (
  "id" TEXT NOT NULL,
  "condominiumId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CommonAreaAuthRole_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "CommonAreaAuthRole_condominiumId_name_key" ON "CommonAreaAuthRole"("condominiumId", "name");
CREATE INDEX IF NOT EXISTS "CommonAreaAuthRole_condominiumId_isActive_idx" ON "CommonAreaAuthRole"("condominiumId", "isActive");

CREATE TABLE IF NOT EXISTS "CommonAreaUsageType" (
  "id" TEXT NOT NULL,
  "condominiumId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CommonAreaUsageType_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "CommonAreaUsageType_condominiumId_name_key" ON "CommonAreaUsageType"("condominiumId", "name");
CREATE INDEX IF NOT EXISTS "CommonAreaUsageType_condominiumId_isActive_idx" ON "CommonAreaUsageType"("condominiumId", "isActive");

CREATE TABLE IF NOT EXISTS "CommonAreaCatalog" (
  "id" TEXT NOT NULL,
  "condominiumId" TEXT NOT NULL,
  "locationName" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "defaultAuthRoleId" TEXT,
  "maxCapacity" INTEGER,
  "feeAmount" DECIMAL(12,2),
  "depositAmount" DECIMAL(12,2),
  "allowedStartTime" TEXT,
  "allowedEndTime" TEXT,
  "usageRules" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CommonAreaCatalog_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "CommonAreaCatalog_condominiumId_locationName_name_key" ON "CommonAreaCatalog"("condominiumId", "locationName", "name");
CREATE INDEX IF NOT EXISTS "CommonAreaCatalog_condominiumId_isActive_idx" ON "CommonAreaCatalog"("condominiumId", "isActive");
CREATE INDEX IF NOT EXISTS "CommonAreaCatalog_condominiumId_locationName_idx" ON "CommonAreaCatalog"("condominiumId", "locationName");

CREATE TABLE IF NOT EXISTS "CommonAreaFolioSequence" (
  "id" TEXT NOT NULL,
  "condominiumId" TEXT NOT NULL,
  "lastNumber" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CommonAreaFolioSequence_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "CommonAreaFolioSequence_condominiumId_key" ON "CommonAreaFolioSequence"("condominiumId");

CREATE TABLE IF NOT EXISTS "CommonAreaRequest" (
  "id" TEXT NOT NULL,
  "condominiumId" TEXT NOT NULL,
  "folio" TEXT NOT NULL,
  "source" "CommonAreaRequestSource" NOT NULL DEFAULT 'ADMIN',
  "idempotencyKey" TEXT,
  "commonAreaId" TEXT NOT NULL,
  "locationSnapshot" TEXT NOT NULL,
  "commonAreaNameSnapshot" TEXT NOT NULL,
  "usageTypeId" TEXT,
  "usageTypeSnapshot" TEXT,
  "privateAreaId" TEXT,
  "privateAreaSnapshot" TEXT,
  "requesterUserId" TEXT,
  "requesterName" TEXT NOT NULL,
  "requesterContact" TEXT,
  "requestDate" TIMESTAMP(3) NOT NULL,
  "usageDate" TIMESTAMP(3) NOT NULL,
  "startTime" TEXT NOT NULL,
  "endTime" TEXT NOT NULL,
  "attendeesCount" INTEGER,
  "status" "CommonAreaRequestStatus" NOT NULL DEFAULT 'PENDIENTE',
  "authRoleId" TEXT,
  "authRoleSnapshot" TEXT,
  "reviewDate" TIMESTAMP(3),
  "residentNotes" TEXT,
  "adminNotes" TEXT,
  "costAmount" DECIMAL(12,2),
  "paymentStatus" "CommonAreaPaymentStatus" NOT NULL DEFAULT 'PENDIENTE',
  "depositAmount" DECIMAL(12,2),
  "refundStatus" "CommonAreaRefundStatus" NOT NULL DEFAULT 'NO_APLICABLE',
  "createdByUserId" TEXT,
  "updatedByUserId" TEXT,
  "reviewedByUserId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CommonAreaRequest_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "CommonAreaRequest_condominiumId_folio_key" ON "CommonAreaRequest"("condominiumId", "folio");
CREATE UNIQUE INDEX IF NOT EXISTS "CommonAreaRequest_condominiumId_idempotencyKey_key" ON "CommonAreaRequest"("condominiumId", "idempotencyKey");
CREATE INDEX IF NOT EXISTS "CommonAreaRequest_condominiumId_usageDate_idx" ON "CommonAreaRequest"("condominiumId", "usageDate");
CREATE INDEX IF NOT EXISTS "CommonAreaRequest_condominiumId_commonAreaId_usageDate_status_idx" ON "CommonAreaRequest"("condominiumId", "commonAreaId", "usageDate", "status");
CREATE INDEX IF NOT EXISTS "CommonAreaRequest_condominiumId_requesterUserId_idx" ON "CommonAreaRequest"("condominiumId", "requesterUserId");
CREATE INDEX IF NOT EXISTS "CommonAreaRequest_condominiumId_status_idx" ON "CommonAreaRequest"("condominiumId", "status");

CREATE TABLE IF NOT EXISTS "CommonAreaRequestAuditLog" (
  "id" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "actorUserId" TEXT,
  "actorName" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "changesJson" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CommonAreaRequestAuditLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "CommonAreaRequestAuditLog_requestId_createdAt_idx" ON "CommonAreaRequestAuditLog"("requestId", "createdAt" DESC);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CommonAreaAuthRole_condominiumId_fkey') THEN
    ALTER TABLE "CommonAreaAuthRole" ADD CONSTRAINT "CommonAreaAuthRole_condominiumId_fkey" FOREIGN KEY ("condominiumId") REFERENCES "Condominium"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CommonAreaUsageType_condominiumId_fkey') THEN
    ALTER TABLE "CommonAreaUsageType" ADD CONSTRAINT "CommonAreaUsageType_condominiumId_fkey" FOREIGN KEY ("condominiumId") REFERENCES "Condominium"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CommonAreaCatalog_condominiumId_fkey') THEN
    ALTER TABLE "CommonAreaCatalog" ADD CONSTRAINT "CommonAreaCatalog_condominiumId_fkey" FOREIGN KEY ("condominiumId") REFERENCES "Condominium"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CommonAreaCatalog_defaultAuthRoleId_fkey') THEN
    ALTER TABLE "CommonAreaCatalog" ADD CONSTRAINT "CommonAreaCatalog_defaultAuthRoleId_fkey" FOREIGN KEY ("defaultAuthRoleId") REFERENCES "CommonAreaAuthRole"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CommonAreaFolioSequence_condominiumId_fkey') THEN
    ALTER TABLE "CommonAreaFolioSequence" ADD CONSTRAINT "CommonAreaFolioSequence_condominiumId_fkey" FOREIGN KEY ("condominiumId") REFERENCES "Condominium"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CommonAreaRequest_condominiumId_fkey') THEN
    ALTER TABLE "CommonAreaRequest" ADD CONSTRAINT "CommonAreaRequest_condominiumId_fkey" FOREIGN KEY ("condominiumId") REFERENCES "Condominium"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CommonAreaRequest_commonAreaId_fkey') THEN
    ALTER TABLE "CommonAreaRequest" ADD CONSTRAINT "CommonAreaRequest_commonAreaId_fkey" FOREIGN KEY ("commonAreaId") REFERENCES "CommonAreaCatalog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CommonAreaRequest_usageTypeId_fkey') THEN
    ALTER TABLE "CommonAreaRequest" ADD CONSTRAINT "CommonAreaRequest_usageTypeId_fkey" FOREIGN KEY ("usageTypeId") REFERENCES "CommonAreaUsageType"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CommonAreaRequest_privateAreaId_fkey') THEN
    ALTER TABLE "CommonAreaRequest" ADD CONSTRAINT "CommonAreaRequest_privateAreaId_fkey" FOREIGN KEY ("privateAreaId") REFERENCES "PrivateArea"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CommonAreaRequest_requesterUserId_fkey') THEN
    ALTER TABLE "CommonAreaRequest" ADD CONSTRAINT "CommonAreaRequest_requesterUserId_fkey" FOREIGN KEY ("requesterUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CommonAreaRequest_authRoleId_fkey') THEN
    ALTER TABLE "CommonAreaRequest" ADD CONSTRAINT "CommonAreaRequest_authRoleId_fkey" FOREIGN KEY ("authRoleId") REFERENCES "CommonAreaAuthRole"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CommonAreaRequestAuditLog_requestId_fkey') THEN
    ALTER TABLE "CommonAreaRequestAuditLog" ADD CONSTRAINT "CommonAreaRequestAuditLog_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "CommonAreaRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CommonAreaRequestAuditLog_actorUserId_fkey') THEN
    ALTER TABLE "CommonAreaRequestAuditLog" ADD CONSTRAINT "CommonAreaRequestAuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Registrar módulo "Áreas comunes" en ModuleCatalog y otorgar permisos completos al rol Master
INSERT INTO "ModuleCatalog" ("id", "legacyId", "name", "isActive", "createdAt", "updatedAt")
SELECT gen_random_uuid(), NULL, 'Áreas comunes', true, NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM "ModuleCatalog" WHERE "name" = 'Áreas comunes');

INSERT INTO "RolePermission" ("id", "roleId", "moduleId", "canCreate", "canUpdate", "canRead", "canDelete", "isActive", "createdAt", "updatedAt")
SELECT gen_random_uuid(), r."id", m."id", true, true, true, true, true, NOW(), NOW()
FROM "Role" r
CROSS JOIN "ModuleCatalog" m
WHERE r."name" = 'Master'
  AND r."legacyIdGral" = 0
  AND r."isActive" = true
  AND m."name" = 'Áreas comunes'
  AND m."isActive" = true
ON CONFLICT ("roleId", "moduleId") DO UPDATE
SET "canCreate" = true, "canUpdate" = true, "canRead" = true, "canDelete" = true,
    "isActive" = true, "updatedAt" = NOW();

-- Opciones sugeridas iniciales de Roles de autorización y Tipos de uso por condominio activo
INSERT INTO "CommonAreaAuthRole" ("id", "condominiumId", "name", "isActive", "sortOrder", "createdAt", "updatedAt")
SELECT gen_random_uuid(), c."id", v."name", true, v."sortOrder", NOW(), NOW()
FROM "Condominium" c
CROSS JOIN (VALUES
  ('Administración', 1),
  ('Comité', 2),
  ('Mesa directiva', 3)
) AS v("name", "sortOrder")
WHERE c."isActive" = true
ON CONFLICT ("condominiumId", "name") DO NOTHING;

INSERT INTO "CommonAreaUsageType" ("id", "condominiumId", "name", "isActive", "sortOrder", "createdAt", "updatedAt")
SELECT gen_random_uuid(), c."id", v."name", true, v."sortOrder", NOW(), NOW()
FROM "Condominium" c
CROSS JOIN (VALUES
  ('Reunión', 1),
  ('Evento familiar', 2),
  ('Actividad deportiva', 3),
  ('Clase', 4),
  ('Mantenimiento', 5),
  ('Otro', 6)
) AS v("name", "sortOrder")
WHERE c."isActive" = true
ON CONFLICT ("condominiumId", "name") DO NOTHING;
