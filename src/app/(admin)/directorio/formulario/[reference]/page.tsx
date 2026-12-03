import { redirect } from "next/navigation";
import { requirePageAccess } from "@/shared/application/auth/guards";
import { MODULES } from "@/shared/application/auth/modules";
import type { Metadata } from "next";
import { 
  getDirectoryContactParticipationUseCase, 
  getDirectoryRolesUseCase 
} from "@/modules/directory";
import { DirectoryForm } from "./directory-form";
import { PROJECT_SCOPE } from "@/config/project-scope";

import {
  getUserPermissions,
  hasEntradaQrPermission,
  hasPermission,
  readAdminSession,
} from "@/shared/application/auth/permissions";
import { prisma } from "@/shared/infrastructure/db/prisma";
import { accessControlRepository } from "@/modules/access-control";

export const metadata: Metadata = {
  title: "Expediente Maestro | Insulae 2.0",
  description: "Gestión centralizada de perfiles y expedientes del condominio.",
};

export const dynamic = "force-dynamic";

type SearchParamValue = string | string[] | undefined;

type PageProps = {
  params: Promise<{ reference: string }>;
  searchParams?: Promise<Record<string, SearchParamValue>>;
};

function pickParam(value: SearchParamValue): string {
  if (Array.isArray(value)) {
    return value[0] ?? "";
  }
  return value ?? "";
}

function extractUserId(reference: string): string {
  let decoded = reference.trim();
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // ignore
  }
  if (decoded.includes(":commerce:")) {
    return decoded.split(":commerce:")[0] ?? decoded;
  }
  return decoded.split(":")[0] ?? decoded;
}

function isUuidReference(reference: string): boolean {
  const userId = extractUserId(reference);
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    userId,
  );
}

export default async function DirectorioFormularioPage({ params, searchParams }: PageProps) {
  const [{ reference }, rawSearchParams] = await Promise.all([params, searchParams]);
  const isNew = reference === "nuevo";
  const [permissions, session] = await Promise.all([
    getUserPermissions(),
    readAdminSession(),
  ]);
  if (!session) {
    redirect("/login");
  }

  const canReadDirectory = hasPermission(permissions, MODULES.DIRECTORIO, "canRead");
  const canUseEntradaQr = hasEntradaQrPermission(permissions);
  if (isNew) {
    await requirePageAccess(MODULES.DIRECTORIO, "canCreate");
  } else if (!canReadDirectory && !canUseEntradaQr) {
    redirect(`/acceso-denegado?modulo=${encodeURIComponent(MODULES.DIRECTORIO)}`);
  }

  const canCreate = hasPermission(permissions, MODULES.DIRECTORIO, "canCreate");
  const canUpdate = hasPermission(permissions, MODULES.DIRECTORIO, "canUpdate");
  const canDelete = hasPermission(permissions, MODULES.DIRECTORIO, "canDelete");
  const canManageDirectory = canCreate || canUpdate || canDelete;
  const query = pickParam(rawSearchParams?.q).trim();
  const page = pickParam(rawSearchParams?.page).trim() || "1";

  // Usuarios sin permisos administrativos de Directorio solo pueden consultar su propio perfil.
  const targetUserId = extractUserId(reference);
  if (!isNew && !canManageDirectory && session.userId !== targetUserId) {
    redirect(`/acceso-denegado?modulo=${encodeURIComponent(MODULES.DIRECTORIO)}`);
  }

  const [detail, roles, availableContacts] = await Promise.all([
    isUuidReference(reference)
      ? await getDirectoryContactParticipationUseCase.execute(reference)
      : null,
    canManageDirectory ? getDirectoryRolesUseCase.execute() : Promise.resolve([]),
    canManageDirectory
      ? prisma.user.findMany({
          where: { isActive: true },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            lastNamePaterno: true,
            lastNameMaterno: true,
            businessName: true,
          },
          orderBy: [{ firstName: "asc" }, { businessName: "asc" }],
          take: 1000,
        }).then(users => users.map(u => ({
          id: u.id,
          name: `${u.firstName ?? ""} ${u.lastNamePaterno ?? u.lastName ?? ""} ${u.lastNameMaterno ?? ""}`.trim() || u.businessName || "Sin nombre"
        })))
      : Promise.resolve([]),
  ]);

  const backHref = (() => {
    const search = new URLSearchParams();
    if (query) {
      search.set("q", query);
    }
    search.set("page", page);
    return `/directorio?${search.toString()}`;
  })();

  if (!detail) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
        <h1 className="text-xl font-bold text-brand">Contacto no encontrado</h1>
        <p className="mt-2 text-ink-soft">No existe un contacto activo con esa referencia.</p>
        <a href="/directorio" className="mt-6 flex items-center gap-2 h-9 px-6 rounded-full bg-brand text-white text-[10px] font-bold uppercase tracking-widest hover:bg-brand-accent transition-colors">
          Volver al listado
        </a>
      </div>
    );
  }

  const adminRoleOptions = roles.filter((role) => role.legacyIdGral === 0);
  const initialQrCredential = await accessControlRepository.getQrCredentialForUser(detail.id);
  const isOwnProfile = session.userId === detail.id;
  const canGenerateQr = canUpdate || isOwnProfile;

  return (
    <div className="animate-in fade-in duration-500">
      <DirectoryForm 
        reference={reference}
        condominiumSlug={PROJECT_SCOPE.condominiumCode}
        initialData={detail}
        initialQrCredential={initialQrCredential}
        canGenerateQr={canGenerateQr}
        isOwnProfile={isOwnProfile}
        canUseEntradaQr={canUseEntradaQr}
        roleOptions={adminRoleOptions}
        contactOptions={availableContacts}
        backHref={backHref}
        canCreate={canCreate}
        canUpdate={canUpdate}
        canDelete={canDelete}
      />
    </div>
  );
}

