-- Fase 2: Módulo de Inventario de Compras - Almacén (WarehouseSequence, WarehouseItem, WarehouseMovement).
-- Migración aditiva, no destructiva e idempotente.

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'WarehouseMovementType') THEN
        CREATE TYPE "WarehouseMovementType" AS ENUM ('ENTRADA', 'SALIDA', 'BAJA');
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "WarehouseSequence" (
    "id" TEXT NOT NULL,
    "condominiumId" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "lastNumber" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WarehouseSequence_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "WarehouseSequence_condominiumId_prefix_key"
    ON "WarehouseSequence"("condominiumId", "prefix");

CREATE TABLE IF NOT EXISTS "WarehouseItem" (
    "id" TEXT NOT NULL,
    "condominiumId" TEXT NOT NULL,
    "expenseId" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "supplier" TEXT,
    "entryDate" TIMESTAMP(3),
    "requestedBy" TEXT,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unit" TEXT NOT NULL DEFAULT 'Pieza',
    "minStock" INTEGER NOT NULL DEFAULT 0,
    "depreciation" DECIMAL(5,4) NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WarehouseItem_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "WarehouseItem_expenseId_key"
    ON "WarehouseItem"("expenseId");

CREATE UNIQUE INDEX IF NOT EXISTS "WarehouseItem_condominiumId_sku_key"
    ON "WarehouseItem"("condominiumId", "sku");

CREATE INDEX IF NOT EXISTS "WarehouseItem_condominiumId_isActive_idx"
    ON "WarehouseItem"("condominiumId", "isActive");

CREATE TABLE IF NOT EXISTS "WarehouseMovement" (
    "id" TEXT NOT NULL,
    "condominiumId" TEXT NOT NULL,
    "warehouseItemId" TEXT NOT NULL,
    "folio" TEXT NOT NULL,
    "type" "WarehouseMovementType" NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "areaOrProject" TEXT,
    "responsible" TEXT,
    "goodQty" INTEGER NOT NULL DEFAULT 0,
    "regularQty" INTEGER NOT NULL DEFAULT 0,
    "lostQty" INTEGER NOT NULL DEFAULT 0,
    "damagedQty" INTEGER NOT NULL DEFAULT 0,
    "totalQty" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WarehouseMovement_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "WarehouseMovement_condominiumId_folio_key"
    ON "WarehouseMovement"("condominiumId", "folio");

CREATE INDEX IF NOT EXISTS "WarehouseMovement_condominiumId_date_idx"
    ON "WarehouseMovement"("condominiumId", "date" DESC);

CREATE INDEX IF NOT EXISTS "WarehouseMovement_warehouseItemId_type_idx"
    ON "WarehouseMovement"("warehouseItemId", "type");

CREATE INDEX IF NOT EXISTS "WarehouseMovement_condominiumId_responsible_idx"
    ON "WarehouseMovement"("condominiumId", "responsible");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WarehouseSequence_condominiumId_fkey') THEN
        ALTER TABLE "WarehouseSequence"
            ADD CONSTRAINT "WarehouseSequence_condominiumId_fkey"
            FOREIGN KEY ("condominiumId") REFERENCES "Condominium"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WarehouseItem_condominiumId_fkey') THEN
        ALTER TABLE "WarehouseItem"
            ADD CONSTRAINT "WarehouseItem_condominiumId_fkey"
            FOREIGN KEY ("condominiumId") REFERENCES "Condominium"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WarehouseItem_expenseId_fkey') THEN
        ALTER TABLE "WarehouseItem"
            ADD CONSTRAINT "WarehouseItem_expenseId_fkey"
            FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WarehouseMovement_condominiumId_fkey') THEN
        ALTER TABLE "WarehouseMovement"
            ADD CONSTRAINT "WarehouseMovement_condominiumId_fkey"
            FOREIGN KEY ("condominiumId") REFERENCES "Condominium"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WarehouseMovement_warehouseItemId_fkey') THEN
        ALTER TABLE "WarehouseMovement"
            ADD CONSTRAINT "WarehouseMovement_warehouseItemId_fkey"
            FOREIGN KEY ("warehouseItemId") REFERENCES "WarehouseItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;
