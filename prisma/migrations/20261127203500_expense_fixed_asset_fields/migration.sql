-- Ampliación de egresos: indicador de activo fijo y número de inventario.
-- Migración aditiva, no destructiva e idempotente.
-- Los registros históricos permanecen con isFixedAsset = false e inventoryNumber = NULL.

ALTER TABLE "Expense"
    ADD COLUMN IF NOT EXISTS "isFixedAsset" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS "inventoryNumber" TEXT;
