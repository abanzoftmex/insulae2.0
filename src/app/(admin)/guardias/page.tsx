import type { Metadata } from "next";
import { requirePageAccess } from "@/shared/application/auth/guards";
import { MODULES } from "@/shared/application/auth/modules";
import {
  getUserPermissions,
  hasPermission,
  readAdminSession,
} from "@/shared/application/auth/permissions";
import { accessControlRepository } from "@/modules/access-control";
import { Badge } from "@/components/ui/badge";
import { PageBackBadge } from "@/components/ui/page-back-badge";
import { canAccessGeneralQrAdmin } from "./guardias-access";
import { GuardiasWorkbench } from "./guardias-workbench";

export const metadata: Metadata = {
  title: "Guardias · Control de Acceso QR | Insulae 2.0",
  description:
    "Escáner de QR personal para guardias y administración del código QR general oficial de acceso de Val'Quirico.",
};

export const dynamic = "force-dynamic";

export default async function GuardiasPage() {
  await requirePageAccess(MODULES.GUARDIAS, "canRead");
  const [session, permissions] = await Promise.all([
    readAdminSession(),
    getUserPermissions(),
  ]);

  const canRegisterEntry = hasPermission(permissions, MODULES.GUARDIAS, "canCreate");
  const canAccessGeneralQr = session
    ? await canAccessGeneralQrAdmin(session.userId, permissions)
    : false;
  const guardName = session?.name?.trim() || "Guardia en turno";

  // El QR general solo se consulta y expone cuando el usuario está autorizado como administrador.
  const generalQr = canAccessGeneralQr
    ? await accessControlRepository.getOrCreateGeneralAccessQr({
        actorUserId: session?.userId ?? null,
      })
    : null;

  return (
    <div className="space-y-5 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-brand print:hidden">
        <div className="flex items-start gap-3">
          <PageBackBadge className="mt-1.5 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <h1 className="text-2xl sm:text-3xl font-bold text-brand tracking-tighter uppercase">
              {canAccessGeneralQr
                ? "Guardias · Control de Acceso QR"
                : "Guardias · Escáner de QR Personal"}
            </h1>
            <Badge
              variant="brand"
              className="w-fit rounded-full px-4 py-1.5 text-[10px] tracking-widest"
            >
              {canAccessGeneralQr
                ? "Acceso Asistido y QR General Val'Quirico"
                : "Acceso Asistido · Caseta de Vigilancia"}
            </Badge>
            <p className="text-ink-soft/80 text-[11px] font-bold uppercase tracking-tight">
              {canAccessGeneralQr
                ? "Selecciona si deseas administrar el QR general de acceso o utilizar el escáner de guardias para leer QR personales."
                : "Escanea el QR personal de residentes o visitantes, verifica sus datos y confirma manualmente su entrada."}
            </p>
          </div>
        </div>
      </div>

      <GuardiasWorkbench
        initialQr={generalQr}
        guardName={guardName}
        canRegisterEntry={canRegisterEntry}
        canAccessGeneralQr={canAccessGeneralQr}
      />
    </div>
  );
}
