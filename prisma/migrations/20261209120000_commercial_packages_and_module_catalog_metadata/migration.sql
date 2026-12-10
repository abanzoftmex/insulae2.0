-- Fase 1A (INSULAE): Esquema comercial aditivo (Package, Condominium.packageId, ModuleCatalog metadata)
-- y clonado idempotente de RolePermission hacia nuevos módulos granulares.
-- NOTA: No activa enforcement comercial (packageEnforcementEnabled = false) ni asigna paquetes en BD reales.

-- 1. Tabla Package (niveles acumulativos: 1=Básico, 2=Pro, 3=Premium)
CREATE TABLE IF NOT EXISTS "Package" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Package_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Package_code_key" ON "Package"("code");
CREATE UNIQUE INDEX IF NOT EXISTS "Package_rank_key" ON "Package"("rank");
CREATE INDEX IF NOT EXISTS "Package_isActive_rank_idx" ON "Package"("isActive", "rank");

-- 2. Campos comerciales aditivos en Condominium
ALTER TABLE "Condominium"
    ADD COLUMN IF NOT EXISTS "packageId" TEXT,
    ADD COLUMN IF NOT EXISTS "packageEnforcementEnabled" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "Condominium_packageId_idx" ON "Condominium"("packageId");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'Condominium_packageId_fkey'
    ) THEN
        ALTER TABLE "Condominium"
            ADD CONSTRAINT "Condominium_packageId_fkey"
            FOREIGN KEY ("packageId") REFERENCES "Package"("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

-- 3. Metadatos comerciales y de catálogo en ModuleCatalog (sin alterar id ni name existentes)
ALTER TABLE "ModuleCatalog"
    ADD COLUMN IF NOT EXISTS "code" TEXT,
    ADD COLUMN IF NOT EXISTS "displayName" TEXT,
    ADD COLUMN IF NOT EXISTS "section" TEXT,
    ADD COLUMN IF NOT EXISTS "groupName" TEXT,
    ADD COLUMN IF NOT EXISTS "sortOrder" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "minPackageRank" INTEGER,
    ADD COLUMN IF NOT EXISTS "isGlobal" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS "isImplemented" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS "isDeprecated" BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS "ModuleCatalog_code_key" ON "ModuleCatalog"("code");
CREATE INDEX IF NOT EXISTS "ModuleCatalog_section_sortOrder_idx" ON "ModuleCatalog"("section", "sortOrder");
CREATE INDEX IF NOT EXISTS "ModuleCatalog_isGlobal_minPackageRank_idx" ON "ModuleCatalog"("isGlobal", "minPackageRank");
CREATE INDEX IF NOT EXISTS "ModuleCatalog_isImplemented_isActive_idx" ON "ModuleCatalog"("isImplemented", "isActive");

-- 4. Sembrado idempotente de los 3 paquetes acumulativos
INSERT INTO "Package" ("id", "code", "name", "rank", "isActive", "createdAt", "updatedAt")
VALUES
    (gen_random_uuid()::text, 'BASIC', 'Básico', 1, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'PRO', 'Pro', 2, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'PREMIUM', 'Premium', 3, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO UPDATE
SET
    "name" = EXCLUDED."name",
    "rank" = EXCLUDED."rank",
    "isActive" = true,
    "updatedAt" = CURRENT_TIMESTAMP;

-- 5. Clasificación de los 36 módulos existentes en ModuleCatalog (conservando id y name intactos)
-- 5a. Módulos comerciales (Básico = 1, Premium = 3)
WITH metadata(existing_name, code, display_name, section, group_name, sort_order, min_rank, is_global) AS (
    VALUES
        -- DESARROLLO INMOBILIARIO
        ('Reporte condominio', 'desarrollo.reporte_uso_suelo', 'Reporte uso de suelo', 'DESARROLLO INMOBILIARIO', 'Administración-Condominio', 10, 1, false),
        ('Condominio', 'desarrollo.condominio_config', 'Configuración (datos generales del condominio)', 'DESARROLLO INMOBILIARIO', 'Administración-Condominio', 20, 1, false),
        ('Estructura condominal', 'desarrollo.estructura_condominal', 'Estructura Condominal (organigrama)', 'DESARROLLO INMOBILIARIO', 'Administración-Condominio', 30, 1, false),
        ('Generar estructura condominal', 'desarrollo.estructura_generar', 'Estructura Condominal - Generar estructura', 'DESARROLLO INMOBILIARIO', 'Administración-Condominio', 40, NULL::integer, true),
        ('Areas privativas', 'desarrollo.areas_listado', 'Listado (inventario de áreas)', 'DESARROLLO INMOBILIARIO', 'Áreas privativas y comunes', 50, 1, false),
        ('Arrendar', 'desarrollo.areas_arrendar', 'Listado - Arrendar', 'DESARROLLO INMOBILIARIO', 'Áreas privativas y comunes', 70, NULL::integer, true),
        ('Áreas Privativas para caseta de seguridad', 'desarrollo.inventario_seguridad', 'Inventario de seguridad', 'DESARROLLO INMOBILIARIO', 'Áreas privativas y comunes', 80, 1, false),
        ('Barrios', 'desarrollo.inventario_zonas', 'Inventario de zonas', 'DESARROLLO INMOBILIARIO', 'Áreas privativas y comunes', 90, 1, false),
        ('Usos de suelo', 'desarrollo.inventario_usos_suelo', 'Inventario de usos de suelo', 'DESARROLLO INMOBILIARIO', 'Áreas privativas y comunes', 100, 1, false),
        -- GESTIÓN
        ('Directorio', 'gestion.directorio_personas', 'Directorio de Personas', 'GESTIÓN', NULL, 110, 1, false),
        ('Contactos', 'gestion.directorio_sitios', 'Directorio de sitios', 'GESTIÓN', NULL, 130, 1, false),
        ('Reglamentos', 'gestion.reglamentos_documentos', 'Reglamentos y Documentos', 'GESTIÓN', NULL, 140, 1, false),
        ('Tickets', 'gestion.tickets', 'Tickets', 'GESTIÓN', 'Solicitudes y reportes', 150, 1, false),
        ('Departamentos tickets', 'gestion.tickets_departamentos', 'Departamentos', 'GESTIÓN', 'Solicitudes y reportes', 160, 1, false),
        ('Notificaciones', 'gestion.notificaciones', 'Notificaciones', 'GESTIÓN', 'Solicitudes y reportes', 170, 1, false),
        ('Categorías notificaciones', 'gestion.notificaciones_categorias', 'Categorías', 'GESTIÓN', 'Solicitudes y reportes', 180, 1, false),
        ('Áreas comunes', 'gestion.areas_comunes_reservas', 'Reservaciones de áreas comunes', 'GESTIÓN', 'Calendario de actividades', 190, 1, false),
        -- FINANCIERO
        ('Resumen financiero', 'financiero.resumen', 'Resumen', 'FINANCIERO', NULL, 210, 1, false),
        ('Otros ingresos', 'financiero.ingresos_estructura', 'Estructura', 'FINANCIERO', 'Ingresos', 240, 1, false),
        ('Cobros masivos', 'financiero.cobros_masivos', 'Cobros Masivos', 'FINANCIERO', 'Ingresos', 250, 1, false),
        ('Catálogo de sanciones', 'financiero.sanciones', 'Sanciones', 'FINANCIERO', 'Ingresos', 260, 1, false),
        ('Gastos', 'financiero.egresos_gastos', 'Gastos', 'FINANCIERO', 'Egresos', 270, 1, false),
        ('Categorías gastos', 'financiero.egresos_categorias', 'Gastos - Categorías de gastos', 'FINANCIERO', 'Egresos', 280, NULL::integer, true),
        ('Presupuesto', 'financiero.egresos_presupuestos', 'Presupuestos', 'FINANCIERO', 'Egresos', 290, 1, false),
        ('Agregar varios presupuesto', 'financiero.egresos_presupuestos_masivo', 'Presupuestos - Agregar varios presupuestos', 'FINANCIERO', 'Egresos', 300, NULL::integer, true),
        ('Estructura Presupuesto', 'financiero.egresos_estructura', 'Estructura Presupuestal', 'FINANCIERO', 'Egresos', 310, 1, false),
        ('Cobros', 'financiero.cobranza_ordinarias', 'Cuotas Ordinarias', 'FINANCIERO', 'Cobranza', 340, 1, false),
        ('Cobros historico', 'financiero.cobranza_historico', 'Histórico de cobros', 'FINANCIERO', 'Cobranza', 360, NULL::integer, true),
        ('Cambio de fecha en histórico de pagos', 'financiero.cobranza_cambio_fecha', 'Histórico - Cambio de fecha de pago', 'FINANCIERO', 'Cobranza', 370, NULL::integer, true),
        ('Sincronización Luca', 'financiero.sincronizacion_luca', 'Sincronización Luca', 'FINANCIERO', NULL, 375, NULL::integer, true),
        -- CONVOCATORIAS (GOBERNANZA)
        ('Convocatorias', 'gobernanza.convocatorias', 'Convocatorias', 'CONVOCATORIAS (GOBERNANZA)', NULL, 410, 1, false),
        ('Convocatorias condómino', 'gobernanza.mis_convocatorias', 'Mis convocatorias', 'CONVOCATORIAS (GOBERNANZA)', NULL, 440, 1, false),
        -- CONTROL DE ACCESOS
        ('Guardias', 'accesos.configuracion_qr', 'Configuración de accesos QR', 'CONTROL DE ACCESOS', NULL, 450, 3, false),
        ('Entradas y salidas', 'accesos.reporte_accesos', 'Reporte de accesos', 'CONTROL DE ACCESOS', NULL, 460, 3, false),
        ('ENTRADA QR', 'accesos.entrada_qr_autonomo', 'Acceso autónomo QR (autorregistro)', 'CONTROL DE ACCESOS', NULL, 470, 3, false),
        -- CONFIGURACIÓN DEL USUARIO
        ('Roles', 'usuario.roles', 'Configuración de roles (usuarios)', 'CONFIGURACIÓN DEL USUARIO', NULL, 480, 1, false)
)
UPDATE "ModuleCatalog" m
SET
    "code" = meta.code,
    "displayName" = meta.display_name,
    "section" = meta.section,
    "groupName" = meta.group_name,
    "sortOrder" = meta.sort_order,
    "minPackageRank" = meta.min_rank,
    "isGlobal" = meta.is_global,
    "isImplemented" = true,
    "isDeprecated" = false,
    "updatedAt" = CURRENT_TIMESTAMP
FROM metadata meta
WHERE m."name" = meta.existing_name;

-- 6. Inserción idempotente de 7 módulos granulares operativos + 5 módulos futuros ("Próximamente")
INSERT INTO "ModuleCatalog" (
    "id", "code", "name", "displayName", "section", "groupName", "sortOrder",
    "minPackageRank", "isGlobal", "isImplemented", "isDeprecated", "isActive", "createdAt", "updatedAt"
)
VALUES
    -- 7 nuevos módulos granulares operativos (isImplemented = true)
    (gen_random_uuid()::text, 'financiero.estadisticas', 'Estadísticas', 'Estadísticas', 'FINANCIERO', NULL, 220, 1, false, true, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'financiero.ingresos_listado', 'Ingresos - Listado', 'Listado', 'FINANCIERO', 'Ingresos', 230, 1, false, true, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'financiero.almacen_movimientos', 'Almacén - Entradas y salidas', 'Entradas y salidas', 'FINANCIERO', 'Control de activos (compras y almacén)', 320, 2, false, true, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'financiero.almacen_vales', 'Almacén - Vale de entradas y salidas', 'Vale de entradas y salidas', 'FINANCIERO', 'Control de activos (compras y almacén)', 330, 2, false, true, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'financiero.cobranza_extraordinarias', 'Cuotas Extraordinarias', 'Cuotas Extraordinarias', 'FINANCIERO', 'Cobranza', 350, 1, false, true, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'gobernanza.asambleas', 'Asambleas', 'Asambleas', 'CONVOCATORIAS (GOBERNANZA)', 'Convocatorias', 420, 1, false, true, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'gobernanza.reuniones_trabajo', 'Reuniones de trabajo', 'Reuniones de trabajo', 'CONVOCATORIAS (GOBERNANZA)', 'Convocatorias', 430, 1, false, true, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    -- 5 módulos futuros (isImplemented = false -> "Próximamente", no operativos)
    (gen_random_uuid()::text, 'gestion.lista_pendientes', 'Lista de pendientes', 'Lista de pendientes', 'GESTIÓN', 'Calendario de actividades', 200, 1, false, false, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'asistencia.entradas', 'Asistencia - Entradas', 'Entradas', 'CONTROL DE ASISTENCIA (LFT ART. 132)', NULL, 380, 3, false, false, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'asistencia.salidas', 'Asistencia - Salidas', 'Salidas', 'CONTROL DE ASISTENCIA (LFT ART. 132)', NULL, 390, 3, false, false, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'asistencia.reportes', 'Asistencia - Reportes', 'Reportes', 'CONTROL DE ASISTENCIA (LFT ART. 132)', NULL, 400, 3, false, false, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    (gen_random_uuid()::text, 'usuario.facturacion', 'Administración de pagos (facturación)', 'Administración de pagos (facturación)', 'CONFIGURACIÓN DEL USUARIO', NULL, 490, 1, false, false, false, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;

-- 7. Clonado idempotente de RolePermission (solo roles activos con legacyIdGral = 0, excluyendo Solo Minisitio/Condómino,
--    y solo filas de origen con RolePermission.isActive = true; nunca sobrescribe personalizaciones existentes)
WITH clone_map(source_name, target_code) AS (
    VALUES
        ('Reporte condominio', 'financiero.estadisticas'),
        ('Cobros', 'financiero.ingresos_listado'),
        ('Cobros', 'financiero.cobranza_extraordinarias'),
        ('Gastos', 'financiero.almacen_movimientos'),
        ('Gastos', 'financiero.almacen_vales'),
        ('Convocatorias', 'gobernanza.asambleas'),
        ('Convocatorias', 'gobernanza.reuniones_trabajo')
)
INSERT INTO "RolePermission" (
    "id", "roleId", "moduleId", "canCreate", "canUpdate", "canRead", "canDelete", "isActive", "createdAt", "updatedAt"
)
SELECT
    gen_random_uuid()::text,
    rp."roleId",
    target_mod."id",
    rp."canCreate",
    CASE
        WHEN LOWER(TRIM(r."name")) = 'master'
         AND cm.target_code IN (
             'gobernanza.asambleas',
             'gobernanza.reuniones_trabajo'
         )
        THEN false
        ELSE rp."canUpdate"
    END,
    rp."canRead",
    rp."canDelete",
    rp."isActive",
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM clone_map cm
INNER JOIN "ModuleCatalog" src_mod ON src_mod."name" = cm.source_name AND src_mod."isActive" = true
INNER JOIN "ModuleCatalog" target_mod ON target_mod."code" = cm.target_code AND target_mod."isActive" = true
INNER JOIN "RolePermission" rp ON rp."moduleId" = src_mod."id" AND rp."isActive" = true
INNER JOIN "Role" r ON r."id" = rp."roleId"
WHERE r."isActive" = true
  AND r."legacyIdGral" = 0
  AND LOWER(TRIM(r."name")) NOT IN ('solo minisitio', 'condomino', 'condómino')
ON CONFLICT ("roleId", "moduleId") DO NOTHING;
