import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getUserAuthorization, readAdminSession } from "@/shared/application/auth/permissions";
import {
  resolveWarehouseViewAccess,
  sanitizeWarehouseDashboardForAccess,
} from "@/shared/application/auth/granular-view-access";
import { prisma } from "@/shared/infrastructure/db/prisma";
import { getWarehouseDashboard } from "@/modules/warehouse";
import { Badge } from "@/components/ui/badge";
import { PageBackBadge } from "@/components/ui/page-back-badge";
import { WarehouseWorkbench } from "./components/warehouse-workbench";

export const metadata: Metadata = {
  title: "Almacén | Insulae 2.0",
  description: "Inventario de compras, entradas, salidas, bajas y formato de vale de Almacén.",
};

export const dynamic = "force-dynamic";

export default async function AlmacenPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string | string[] }>;
}) {
  const session = await readAdminSession();
  if (!session) redirect("/login");

  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const authorization = await getUserAuthorization();
  const access = resolveWarehouseViewAccess(authorization, resolvedSearchParams?.tab);
  if (!access.allowed) {
    redirect(`/acceso-denegado?modulo=${encodeURIComponent(access.deniedModuleLabel ?? "Almacén")}`);
  }

  const initialTab = access.initialTab;
  const canCreate = access.canCreateMovements;
  const canUpdate = access.canUpdateMovements;

  const condominium = await prisma.condominium.findFirst({
    where: { isActive: true },
    select: { id: true, name: true },
  });

  if (!condominium) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-ink-soft">
        <h2 className="text-lg font-bold uppercase tracking-tight">Sin condominio activo</h2>
        <p className="text-sm">No se encontró un condominio activo configurado.</p>
      </div>
    );
  }

  const rawDashboard = await getWarehouseDashboard(condominium.id, condominium.name);
  const dashboard = sanitizeWarehouseDashboardForAccess(rawDashboard, access);

  return (
    <div className="space-y-4 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-brand print:hidden">
        <div className="flex items-start gap-3">
          <PageBackBadge className="mt-1.5 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex items-center gap-3">
              <h1 className="text-3xl font-bold text-brand tracking-tighter uppercase">
                Almacén
              </h1>
              {!canUpdate && !canCreate && (
                <Badge variant="outline" className="rounded-full px-3 py-1 text-[10px] font-bold tracking-widest bg-ink-soft/10 text-ink-soft border-line">
                  Modo Solo Lectura
                </Badge>
              )}
            </div>
            <Badge variant="brand" className="w-fit rounded-full px-4 py-2 text-[10px] tracking-widest">
              Inventario de Compras · Entradas y Salidas
            </Badge>
            <p className="text-ink-soft/80 text-[11px] font-bold uppercase tracking-tight">
              {condominium.name} · Sincronizado automáticamente desde Egresos marcados como Activo fijo.
            </p>
          </div>
        </div>

        {/* Pestañas Egresos / Almacén */}
        <div className="inline-flex items-center rounded-full border border-line bg-white p-1 shadow-xs self-start md:self-end shrink-0">
          <Link
            href="/listado-gastos"
            className="px-4 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-widest text-ink-soft hover:text-brand transition-colors"
          >
            Egresos
          </Link>
          <Link
            href="/listado-gastos/almacen"
            className="px-4 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-widest bg-brand text-white shadow-xs"
          >
            Almacén
          </Link>
        </div>
      </div>

      <WarehouseWorkbench
        data={dashboard}
        canCreate={canCreate}
        canUpdate={canUpdate}
        initialTab={initialTab}
        allowedTabs={access.allowedTabs}
      />
    </div>
  );
}
