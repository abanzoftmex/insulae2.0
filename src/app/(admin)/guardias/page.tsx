import type { Metadata } from "next";
import { requirePageAccess } from "@/shared/application/auth/guards";
import { MODULES } from "@/shared/application/auth/modules";
import {
  getUserPermissions,
  hasPermission,
  readAdminSession,
} from "@/shared/application/auth/permissions";
import { Badge } from "@/components/ui/badge";
import { PageBackBadge } from "@/components/ui/page-back-badge";
import { GuardiasWorkbench } from "./guardias-workbench";

export const metadata: Metadata = {
  title: "Guardias | Insulae 2.0",
  description: "Operación de vigilancia y control de entradas por identificación QR.",
};

export const dynamic = "force-dynamic";

export default async function GuardiasPage() {
  await requirePageAccess(MODULES.GUARDIAS, "canRead");
  const [session, permissions] = await Promise.all([
    readAdminSession(),
    getUserPermissions(),
  ]);
  const guardName = session?.name || "Guardia en turno";
  const canRegisterEntry = hasPermission(permissions, MODULES.GUARDIAS, "canCreate");

  return (
    <div className="space-y-5 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-brand">
        <div className="flex items-start gap-3">
          <PageBackBadge className="mt-1.5 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <h1 className="text-2xl sm:text-3xl font-bold text-brand tracking-tighter uppercase">
              Guardias
            </h1>
            <Badge
              variant="brand"
              className="w-fit rounded-full px-4 py-1.5 text-[10px] tracking-widest"
            >
              Vigilancia y Control de Entradas
            </Badge>
            <p className="text-ink-soft/80 text-[11px] font-bold uppercase tracking-tight">
              Verificación de identidad mediante código QR y confirmación de entrada al condominio.
            </p>
          </div>
        </div>
      </div>

      <GuardiasWorkbench guardName={guardName} canRegisterEntry={canRegisterEntry} />
    </div>
  );
}
