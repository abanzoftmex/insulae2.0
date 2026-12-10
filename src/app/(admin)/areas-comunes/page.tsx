import type { Metadata } from "next";
import { requirePageAccess } from "@/shared/application/auth/guards";
import { MODULES } from "@/shared/application/auth/modules";
import { getUserPermissions, hasPermission } from "@/shared/application/auth/permissions";
import { prisma } from "@/shared/infrastructure/db/prisma";
import { getCommonAreasAdminDashboard } from "@/modules/common-areas";
import { Badge } from "@/components/ui/badge";
import { PageBackBadge } from "@/components/ui/page-back-badge";
import { CommonAreasWorkbench } from "./components/common-areas-workbench";

export const metadata: Metadata = {
  title: "Áreas comunes | Insulae 2.0",
  description:
    "Administración de catálogos, solicitudes y calendario de reservas de áreas comunes.",
};

export const dynamic = "force-dynamic";

export default async function AreasComunesPage() {
  await requirePageAccess(MODULES.AREAS_COMUNES, "canRead");

  const permissions = await getUserPermissions();
  const canCreate = hasPermission(permissions, MODULES.AREAS_COMUNES, "canCreate");
  const canUpdate = hasPermission(permissions, MODULES.AREAS_COMUNES, "canUpdate");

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

  const dashboard = await getCommonAreasAdminDashboard(condominium.id, condominium.name);

  return (
    <div className="space-y-5 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-brand">
        <div className="flex items-start gap-3">
          <PageBackBadge className="mt-1.5 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl sm:text-3xl font-bold text-brand tracking-tighter uppercase">
                Áreas comunes
              </h1>
              {!canCreate && !canUpdate && (
                <Badge
                  variant="outline"
                  className="rounded-full px-3 py-1 text-[10px] font-bold tracking-widest bg-ink-soft/10 text-ink-soft border-line"
                >
                  Modo Solo Lectura
                </Badge>
              )}
            </div>
            <Badge
              variant="brand"
              className="w-fit rounded-full px-4 py-1.5 text-[10px] tracking-widest"
            >
              Catálogos · Solicitudes · Calendario de Reservas
            </Badge>
            <p className="text-ink-soft/80 text-[11px] font-bold uppercase tracking-tight">
              {condominium.name} · Gestión centralizada de reservaciones, control de cruces,
              aforos, pagos y solicitudes del minisitio.
            </p>
          </div>
        </div>
      </div>

      <CommonAreasWorkbench
        data={dashboard}
        canCreate={canCreate}
        canUpdate={canUpdate}
      />
    </div>
  );
}
