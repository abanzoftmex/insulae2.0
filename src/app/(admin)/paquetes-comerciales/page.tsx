import type { Metadata } from "next";
import Link from "next/link";
import { requirePageAccess } from "@/shared/application/auth/guards";
import { MODULES } from "@/shared/application/auth/modules";
import { prisma } from "@/shared/infrastructure/db/prisma";
import { PrismaRoleRepository } from "@/modules/role/infrastructure/prisma-role.repository";
import { GetModulesUseCase } from "@/modules/role/application/role.use-cases";
import { buildCommercialPackagesCatalogView } from "@/shared/application/auth/commercial-packages-catalog";
import { PageBackBadge } from "@/components/ui/page-back-badge";
import { Badge } from "@/components/ui/badge";
import { CommercialPackagesWorkbench } from "./components/commercial-packages-workbench";

export const metadata: Metadata = {
  title: "Paquetes Comerciales | Insulae 2.0",
  description:
    "Consulta de módulos incluidos por paquete comercial (Básico, Pro, Premium, Control de accesos y Forum).",
};

export const dynamic = "force-dynamic";

export default async function PaquetesComercialesPage() {
  await requirePageAccess(MODULES.ROLES, "canRead");

  const condominium = await prisma.condominium.findFirst({
    where: { isActive: true },
    select: {
      id: true,
      name: true,
      packageEnforcementEnabled: true,
      package: { select: { name: true } },
    },
  });

  if (!condominium) {
    return <div className="p-8">No se encontró el condominio activo.</div>;
  }

  const repository = new PrismaRoleRepository(prisma);
  const modulesUseCase = new GetModulesUseCase(repository);
  const modules = await modulesUseCase.execute();
  const catalog = buildCommercialPackagesCatalogView(modules);

  return (
    <div className="space-y-4 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-brand">
        <div className="flex items-start gap-3">
          <PageBackBadge className="mt-1.5 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <h1 className="text-3xl font-bold text-brand tracking-tighter uppercase">
              Paquetes Comerciales
            </h1>
            <Badge variant="brand" className="w-fit rounded-full px-4 py-2 text-[10px] tracking-widest">
              Catálogo Comercial · Básico · Pro · Premium · Control de accesos · Forum
            </Badge>
            <p className="text-ink-soft/80 text-[11px] font-bold uppercase tracking-tight">
              {condominium.name} · Consulta de módulos incluidos por paquete y su correspondencia con el menú.
            </p>
          </div>
        </div>

        {/* Navegación rápida entre Roles y Paquetes Comerciales */}
        <div className="inline-flex items-center rounded-full border border-line bg-white p-1 shadow-xs self-start md:self-end shrink-0">
          <Link
            href="/listado-roles"
            className="px-4 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-widest text-ink-soft hover:text-brand transition-colors"
          >
            Roles y Permisos
          </Link>
          <Link
            href="/paquetes-comerciales"
            className="px-4 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-widest bg-brand text-white shadow-xs"
          >
            Paquetes Comerciales
          </Link>
        </div>
      </div>

      <CommercialPackagesWorkbench
        catalog={catalog}
        condominiumName={condominium.name}
        assignedPackageName={condominium.package?.name ?? null}
        packageEnforcementEnabled={condominium.packageEnforcementEnabled}
      />
    </div>
  );
}
