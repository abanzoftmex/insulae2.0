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
    <div className="space-y-5 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <PageBackBadge className="shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h1 className="text-2xl sm:text-[26px] font-bold text-[#1f2f37] tracking-tight leading-tight">
              Catálogo de roles
            </h1>
            <p className="text-xs text-[#6b7280]">
              {condominium.name} · Roles y permisos de usuarios del sistema
            </p>
          </div>
        </div>

        <div className="inline-flex items-center rounded-xl border border-[#e2e6eb] bg-[#eceff2] p-1 self-start md:self-center shrink-0">
          <Link
            href="/listado-roles"
            className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-white text-[#1f2f37] shadow-2xs"
          >
            Roles y permisos
          </Link>
          <Link
            href="/paquetes-comerciales"
            className="px-4 py-1.5 rounded-lg text-xs font-medium text-[#5b6470] hover:text-[#1f2f37] transition-colors"
          >
            Paquetes comerciales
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
