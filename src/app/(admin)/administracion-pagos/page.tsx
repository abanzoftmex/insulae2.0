import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { prisma } from "@/shared/infrastructure/db/prisma";
import { requirePageAccess } from "@/shared/application/auth/guards";
import { getUserAuthorization } from "@/shared/application/auth/permissions";
import { PrismaRoleRepository } from "@/modules/role/infrastructure/prisma-role.repository";
import { GetModulesUseCase } from "@/modules/role/application/role.use-cases";
import { buildCommercialPackagesCatalogView } from "@/shared/application/auth/commercial-packages-catalog";
import {
  BILLING_ACCESS_MODULES,
  GetBillingOverviewUseCase,
  MockBillingRepository,
  canAccessBillingModule,
  canEditBillingProfile,
  canManageInsulaeTrialSettings,
  sanitizeBillingOverviewForViewer,
} from "@/modules/billing";
import { BillingWorkbench } from "./components/billing-workbench";

export const metadata: Metadata = {
  title: "Administración de pagos (facturación) | Insulae 2.0",
  description:
    "Consulta y gestión del estado del paquete comercial, datos fiscales, movimientos y recibos de pago.",
};

export const dynamic = "force-dynamic";

export default async function AdministracionPagosPage() {
  await requirePageAccess(BILLING_ACCESS_MODULES, "canRead");

  const authorization = await getUserAuthorization();
  if (!authorization || !canAccessBillingModule(authorization)) {
    redirect("/acceso-denegado?modulo=Administraci%C3%B3n%20de%20pagos");
  }

  const condominium = await prisma.condominium.findUnique({
    where: { id: authorization.condominiumId },
    select: {
      id: true,
      name: true,
      packageEnforcementEnabled: true,
      package: {
        select: {
          code: true,
          name: true,
          isActive: true,
        },
      },
    },
  });

  if (!condominium) {
    return (
      <div className="p-8 text-sm text-ink-soft">
        No se encontró el condominio asociado a tu sesión activa.
      </div>
    );
  }

  const activePackage = condominium.package?.isActive ? condominium.package : null;

  const billingRepository = new MockBillingRepository();
  const billingUseCase = new GetBillingOverviewUseCase(billingRepository);
  const roleRepository = new PrismaRoleRepository(prisma);
  const modulesUseCase = new GetModulesUseCase(roleRepository);

  const [snapshot, modules] = await Promise.all([
    billingUseCase.execute({
      condominiumId: condominium.id,
      condominiumName: condominium.name,
      contractedPackageCode: activePackage?.code ?? null,
      contractedPackageName: activePackage?.name ?? null,
      packageEnforcementEnabled: Boolean(condominium.packageEnforcementEnabled),
    }),
    modulesUseCase.execute(),
  ]);

  const catalog = buildCommercialPackagesCatalogView(modules);
  const canManageTrialSettings = canManageInsulaeTrialSettings(authorization);
  const canEditBilling = canEditBillingProfile(authorization);

  // Privacidad: usuarios sin acceso administrativo interno no reciben historial ni metadatos de staff INSULAE.
  const sanitizedSnapshot = sanitizeBillingOverviewForViewer(
    snapshot,
    canManageTrialSettings,
  );

  return (
    <BillingWorkbench
      initialSnapshot={sanitizedSnapshot}
      catalog={catalog}
      canManageTrialSettings={canManageTrialSettings}
      canEditBillingProfile={canEditBilling}
    />
  );
}
