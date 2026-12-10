import { requirePageAccess } from "@/shared/application/auth/guards";
import { MODULES } from "@/shared/application/auth/modules";
import { prisma } from "@/shared/infrastructure/db/prisma";
import { PrismaRoleRepository } from "@/modules/role/infrastructure/prisma-role.repository";
import { GetModulesUseCase, GetRolesUseCase } from "@/modules/role/application/role.use-cases";
import { RoleList } from "./components/role-list";
import { getUserPermissions, hasPermission } from "@/shared/application/auth/permissions";
import { redirect } from "next/navigation";
import Link from "next/link";
import { PageBackBadge } from "@/components/ui/page-back-badge";
import { Badge } from "@/components/ui/badge";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Roles | Insulae 2.0",
  description: "Gestión de roles y permisos de acceso del sistema.",
};

export const dynamic = "force-dynamic";

export default async function RolesPage() {
  await requirePageAccess(MODULES.ROLES);

  const permissions = await getUserPermissions();
  if (!hasPermission(permissions, MODULES.ROLES, "canRead")) {
    redirect("/");
  }

  const canCreate = hasPermission(permissions, MODULES.ROLES, "canCreate");
  const canUpdate = hasPermission(permissions, MODULES.ROLES, "canUpdate");
  const canDelete = hasPermission(permissions, MODULES.ROLES, "canDelete");

  const condominium = await prisma.condominium.findFirst({
    where: { isActive: true },
  });

  if (!condominium) {
    return <div className="p-8">No se encontró el condominio activo.</div>;
  }

  const repository = new PrismaRoleRepository(prisma);
  const rolesUseCase = new GetRolesUseCase(repository);
  const modulesUseCase = new GetModulesUseCase(repository);
  const [roles, modules] = await Promise.all([
    rolesUseCase.execute(condominium.id),
    modulesUseCase.execute(),
  ]);

  return (
    <div className="space-y-4 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-brand">
        <div className="flex items-start gap-3">
          <PageBackBadge className="mt-1.5 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <h1 className="text-3xl font-bold text-brand tracking-tighter uppercase">Catálogo de Roles</h1>
            <Badge variant="brand" className="w-fit rounded-full px-4 py-2 text-[10px] tracking-widest">Control de Acceso</Badge>
            <p className="text-ink-soft/80 text-[11px] font-bold uppercase tracking-tight">
              {condominium.name} · Roles y permisos de usuarios del sistema.
            </p>
          </div>
        </div>

        <div className="inline-flex items-center rounded-full border border-line bg-white p-1 shadow-xs self-start md:self-end shrink-0">
          <Link
            href="/listado-roles"
            className="px-4 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-widest bg-brand text-white shadow-xs"
          >
            Roles y Permisos
          </Link>
          <Link
            href="/paquetes-comerciales"
            className="px-4 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-widest text-ink-soft hover:text-brand transition-colors"
          >
            Paquetes Comerciales
          </Link>
        </div>
      </div>
      <RoleList 
        roles={roles} 
        modules={modules}
        condominiumId={condominium.id} 
        canCreate={canCreate}
        canUpdate={canUpdate}
        canDelete={canDelete}
      />
    </div>
  );
}
