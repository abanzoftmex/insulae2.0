import { requirePageAccess } from "@/shared/application/auth/guards";
import { MODULES } from "@/shared/application/auth/modules";
import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/shared/infrastructure/db/prisma";
import { getExpenseUseCase } from "@/modules/expense";
import { ExpenseWorkbench } from "./components/expense-workbench";
import { Badge } from "@/components/ui/badge";
import { PageBackBadge } from "@/components/ui/page-back-badge";

export const metadata: Metadata = {
  title: "Egresos | Insulae 2.0",
  description: "Control de gastos, mantenimiento y administración del condominio.",
};

export const dynamic = "force-dynamic";

import { getUserPermissions, hasPermission } from "@/shared/application/auth/permissions";

export default async function ListadoGastosPage() {
  await requirePageAccess(MODULES.GASTOS);

  const permissions = await getUserPermissions();
  const canCreate = hasPermission(permissions, MODULES.GASTOS, "canCreate");
  const canUpdate = hasPermission(permissions, MODULES.GASTOS, "canUpdate");
  const canDelete = hasPermission(permissions, MODULES.GASTOS, "canDelete");

  const condominium = await prisma.condominium.findFirst({
    where: { isActive: true },
    select: { id: true, slug: true, name: true },
  });

  if (!condominium) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-ink-soft">
        <h2 className="text-lg font-bold uppercase tracking-tight">Sin condominio activo</h2>
        <p className="text-sm">No se encontró un condominio activo configurado.</p>
      </div>
    );
  }

  const [expenses, budgetConcepts] = await Promise.all([
    getExpenseUseCase.findAll({ condominiumId: condominium.id }),
    prisma.budgetExpenseConcept.findMany({
      where: { condominiumId: condominium.id, isActive: true },
      orderBy: [{ budgetGroup: "asc" }, { name: "asc" }],
      select: { id: true, name: true, budgetGroup: true },
    }),
  ]);

  return (
    <div className="space-y-4 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-brand">
        <div className="flex items-start gap-3">
          <PageBackBadge className="mt-1.5 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex items-center gap-3">
              <h1 className="text-3xl font-bold text-brand tracking-tighter uppercase">Egresos</h1>
              {!canUpdate && !canCreate && (
                <Badge variant="outline" className="rounded-full px-3 py-1 text-[10px] font-bold tracking-widest bg-ink-soft/10 text-ink-soft border-line">
                  Modo Solo Lectura
                </Badge>
              )}
            </div>
            <Badge variant="brand" className="w-fit rounded-full px-4 py-2 text-[10px] tracking-widest">Finanzas</Badge>
            <p className="text-ink-soft/80 text-[11px] font-bold uppercase tracking-tight">
              {condominium.name} · Auditoría y control de flujo de salida.
            </p>
          </div>
        </div>

        {/* Pestañas Egresos / Almacén */}
        <div className="inline-flex items-center rounded-full border border-line bg-white p-1 shadow-xs self-start md:self-end shrink-0">
          <Link
            href="/listado-gastos"
            className="px-4 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-widest bg-brand text-white shadow-xs"
          >
            Egresos
          </Link>
          <Link
            href="/listado-gastos/almacen"
            className="px-4 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-widest text-ink-soft hover:text-brand transition-colors"
          >
            Almacén
          </Link>
        </div>
      </div>

      <ExpenseWorkbench
        initialExpenses={expenses}
        budgetConcepts={budgetConcepts}
        condominiumSlug={condominium.slug}
        projectId={condominium.id}
        canCreate={canCreate}
        canUpdate={canUpdate}
        canDelete={canDelete}
      />
    </div>
  );
}
