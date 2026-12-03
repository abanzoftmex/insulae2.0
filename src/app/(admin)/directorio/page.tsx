import { redirect } from "next/navigation";
import { MODULES } from "@/shared/application/auth/modules";
import {
  getUserPermissions,
  hasEntradaQrPermission,
  hasPermission,
  readAdminSession,
} from "@/shared/application/auth/permissions";
import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { getDirectoryUseCase } from "@/modules/directory";
import { toDirectoryVM } from "@/modules/directory/presentation/directory.vm";
import { getRoleBadgeStyles } from "@/modules/role/domain/role-colors";
import { Badge } from "@/components/ui/badge";
import { StatCard } from "@/components/ui/stat-card";
import { Button } from "@/components/ui/button";
import { PageBackBadge } from "@/components/ui/page-back-badge";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { cn } from "@/shared/utils/cn";
import { 
  Users, 
  Search, 
  Plus,
  ChevronLeft, 
  ChevronRight,
  Mail,
  Phone,
  ArrowRight
} from "lucide-react";
import { ProvisionalPasswordButton } from "./provisional-password-button";
import { DeletePersonButton } from "./delete-person-button";

export const metadata: Metadata = {
  title: "Directorio | Insulae 2.0",
  description: "Directorio operativo de personas, roles y asignaciones del condominio.",
};

export const dynamic = "force-dynamic";

type SearchParamValue = string | string[] | undefined;

type PageProps = {
  searchParams?: Promise<Record<string, SearchParamValue>>;
};

function pickParam(value: SearchParamValue): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

function parsePositiveInteger(value: string, fallback: number): number {
  const parsed = Number.parseInt(value, 10);
  return (Number.isNaN(parsed) || parsed <= 0) ? fallback : parsed;
}

function Paginator({ page, totalPages, buildHref }: { page: number; totalPages: number; buildHref: (p: number) => string }) {
  if (totalPages <= 1) return null;
  return (
    <div className="flex items-center gap-3">
      <Link
        href={buildHref(Math.max(1, page - 1))}
        className={cn(
          "flex items-center gap-1.5 h-8 px-3 rounded-full bg-white border border-line text-[10px] font-bold uppercase tracking-widest text-ink transition-colors hover:bg-brand hover:text-white hover:border-brand",
          page === 1 && "opacity-30 pointer-events-none"
        )}
      >
        <ChevronLeft className="h-3.5 w-3.5" /> Anterior
      </Link>
      <span className="text-[11px] font-bold uppercase text-ink-soft/80 tabular-nums">
        Pág {page} / {totalPages}
      </span>
      <Link
        href={buildHref(Math.min(totalPages, page + 1))}
        className={cn(
          "flex items-center gap-1.5 h-8 px-3 rounded-full bg-white border border-line text-[10px] font-bold uppercase tracking-widest text-ink transition-colors hover:bg-brand hover:text-white hover:border-brand",
          page === totalPages && "opacity-30 pointer-events-none"
        )}
      >
        Siguiente <ChevronRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}

export default async function DirectorioPage(props: PageProps) {
  const [permissions, session] = await Promise.all([
    getUserPermissions(),
    readAdminSession(),
  ]);
  if (!session) redirect("/login");

  const canReadDirectory = hasPermission(permissions, MODULES.DIRECTORIO, "canRead");
  const canUseEntradaQr = hasEntradaQrPermission(permissions);
  if (!canReadDirectory && !canUseEntradaQr) {
    redirect(`/acceso-denegado?modulo=${encodeURIComponent(MODULES.DIRECTORIO)}`);
  }

  const canCreate = hasPermission(permissions, MODULES.DIRECTORIO, "canCreate");
  const canUpdate = hasPermission(permissions, MODULES.DIRECTORIO, "canUpdate");
  const canDelete = hasPermission(permissions, MODULES.DIRECTORIO, "canDelete");
  const canManageDirectory = canCreate || canUpdate || canDelete;
  const isSelfOnlyView = !canManageDirectory;

  const searchParams = await props.searchParams;
  const params = searchParams ?? {};
  const query = isSelfOnlyView ? "" : pickParam(params.q).trim();
  const page = isSelfOnlyView ? 1 : parsePositiveInteger(pickParam(params.page), 1);
  const pageSize = 50;

  const directory =
    isSelfOnlyView && !session?.userId
      ? null
      : await getDirectoryUseCase.execute({
          query,
          page,
          pageSize,
          ...(isSelfOnlyView && session?.userId ? { onlyUserId: session.userId } : {}),
        });
  const vm = directory ? toDirectoryVM(directory) : null;

  if (!vm) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-ink-soft">
        <h2 className="text-lg font-bold uppercase tracking-tight">Sin condominio activo</h2>
        <p className="text-sm">No se encontró un condominio para consultar el directorio.</p>
      </div>
    );
  }

  const buildHref = (nextPage: number): string => {
    const search = new URLSearchParams();
    if (query) search.set("q", query);
    search.set("page", String(nextPage));
    return `/directorio?${search.toString()}`;
  };

  const buildEditHref = (reference: string): string => {
    const search = new URLSearchParams();
    if (query) search.set("q", query);
    search.set("page", String(vm.pagination.page));
    return `/directorio/formulario/${encodeURIComponent(reference)}?${search.toString()}`;
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-500">
      {/* Header Area */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-brand">
        <div className="flex items-start gap-3">
          <PageBackBadge className="mt-1.5 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <h1 className="text-3xl font-bold text-brand tracking-tighter uppercase">
              {isSelfOnlyView ? "Mi Perfil en el Directorio" : "Directorio de Personas"}
            </h1>
            <Badge variant="brand" className="w-fit rounded-full px-4 py-2 text-[10px] tracking-widest">
              {isSelfOnlyView ? "Perfil Personal" : "Gestión de Personas"}
            </Badge>
            <p className="text-ink-soft/80 text-[11px] font-bold uppercase tracking-tight">
              {isSelfOnlyView
                ? "Consulta de tu registro personal y acceso para escanear el QR general de Val'Quirico."
                : "Gestión centralizada de residentes, propietarios y personal operativo."}
            </p>
          </div>
        </div>
      </div>

      {canManageDirectory && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <StatCard accent="lime" label="Total Personas" value={vm.totalUsers} icon={<Users className="h-3.5 w-3.5" />} />
          <div className="md:col-span-3">
            <Card className="p-3 shadow-layered border-transparent">
              <div className="flex flex-col sm:flex-row gap-3">
                <form method="get" className="flex-1 flex flex-wrap sm:flex-nowrap gap-2 sm:gap-3">
                  <div className="flex-1 min-w-[180px] sm:min-w-0">
                    <Input label="Buscador Universal" name="q" defaultValue={query} placeholder="Nombre, correo, teléfono, rol o unidad..." className="h-9" />
                  </div>
                  <Button type="submit" variant="outline" className="h-9 px-6 text-[10px] font-bold uppercase gap-2 border-line">
                    <Search className="h-4 w-4" /> Buscar
                  </Button>
                </form>
                {canCreate && (
                  <Button asChild className="h-9 px-6 text-[10px] font-bold uppercase gap-2 bg-brand text-white hover:bg-brand-accent transition-colors shrink-0">
                    <Link href="/directorio/formulario/nuevo">
                      <Plus className="h-4 w-4" /> Agregar Persona
                    </Link>
                  </Button>
                )}
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* Main Table */}
      {vm.pagination.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-ink-soft/70">
            {vm.totalUsers} personas · página {vm.pagination.page} de {vm.pagination.totalPages}
          </p>
          <Paginator page={vm.pagination.page} totalPages={vm.pagination.totalPages} buildHref={buildHref} />
        </div>
      )}
      <Card className="overflow-hidden border-transparent shadow-layered">
        <div className="px-4 py-3 border-b border-brand/40 bg-brand rounded-t-card">
          <p className="text-[10px] font-bold uppercase tracking-widest text-white">Registro de Personas</p>
        </div>
        <div className="overflow-x-auto no-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="h-10 bg-canvas/30 border-b border-line text-[10px] font-bold uppercase tracking-widest text-ink-soft/80">
                <th className="px-4">Nombre / Razón Social</th>
                <th className="px-4 text-center">Total de Áreas Privativas</th>
                <th className="px-4">Contacto</th>
                <th className="px-4 text-center">Total de comercios</th>
                <th className="px-4">Requiere Factura</th>
                <th className="px-4 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5">
              {vm.people.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-20 text-center text-ink-soft/50 italic font-bold uppercase text-[11px]">
                    Sin registros que coincidan con la búsqueda
                  </td>
                </tr>
              ) : (
                vm.people.map((person, index) => (
                  <React.Fragment key={person.id}>
                    <tr className={cn("hover:bg-brand-mint/20 transition-colors group", index % 2 === 0 ? "bg-white" : "bg-canvas/60")}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                           <div className="h-8 w-8 rounded-full bg-brand-mint/30 flex items-center justify-center text-brand font-bold text-[10px]">
                             {person.legalNameLabel.slice(0, 2).toUpperCase()}
                           </div>
                           <div className="min-w-0">
                             <p className="text-base font-bold text-ink leading-tight">{person.legalNameLabel}</p>
                             <div className="mt-1 flex flex-col gap-1">
                               {person.adminRoleItems.length > 0 && (
                                 <div className="flex flex-wrap items-center gap-1">
                                   <span className="text-[10px] font-bold uppercase tracking-wider text-ink-soft/70">
                                     Panel:
                                   </span>
                                   {person.adminRoleItems.map((role) => {
                                     const styles = getRoleBadgeStyles(role.color);
                                     return (
                                       <span
                                         key={role.name}
                                         className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-bold tracking-wider"
                                         style={{
                                           color: styles.color,
                                           backgroundColor: styles.backgroundColor,
                                           borderColor: styles.borderColor,
                                         }}
                                       >
                                         <span
                                           className="h-1.5 w-1.5 rounded-full shrink-0"
                                           style={{ backgroundColor: styles.dotColor }}
                                         />
                                         {role.name}
                                       </span>
                                     );
                                   })}
                                 </div>
                               )}
                               {person.patrimonialRoleItems.length > 0 && (
                                 <div className="flex flex-wrap items-center gap-1">
                                   <span className="text-[10px] font-bold uppercase tracking-wider text-ink-soft/70">
                                     Patrimonial:
                                   </span>
                                   {person.patrimonialRoleItems.map((role) => {
                                     const styles = getRoleBadgeStyles(role.color);
                                     return (
                                       <span
                                         key={role.name}
                                         className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-bold"
                                         style={{
                                           color: styles.color,
                                           backgroundColor: styles.backgroundColor,
                                           borderColor: styles.borderColor,
                                         }}
                                       >
                                         <span
                                           className="h-1.5 w-1.5 rounded-full shrink-0"
                                           style={{ backgroundColor: styles.dotColor }}
                                         />
                                         {role.name}
                                       </span>
                                     );
                                   })}
                                 </div>
                               )}
                               {person.hasExplicitMinisitioRole && (
                                 (() => {
                                   const styles = getRoleBadgeStyles(person.soloMinisitioColor);
                                   return (
                                     <div className="flex flex-wrap items-center gap-1">
                                       <span
                                         className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-bold tracking-wider"
                                         style={{
                                           color: styles.color,
                                           backgroundColor: styles.backgroundColor,
                                           borderColor: styles.borderColor,
                                         }}
                                       >
                                         <span
                                           className="h-1.5 w-1.5 rounded-full shrink-0"
                                           style={{ backgroundColor: styles.dotColor }}
                                         />
                                         {person.soloMinisitioName || "Solo Minisitio"}
                                       </span>
                                     </div>
                                   );
                                 })()
                               )}
                             </div>
                             <p className="text-[11px] font-medium text-ink-soft/80 mt-0.5">
                               Minisitio: {person.minisitioAccessLabel}
                             </p>
                           </div>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-center">
                        <span className="text-xs font-bold text-ink bg-canvas px-2.5 py-1 rounded-md border border-line/60 inline-block min-w-[36px]">
                          {person.totalPrivateAreasLabel}
                        </span>
                      </td>

                      <td className="px-4 py-3">
                         <div className="flex flex-col gap-1">
                           {person.email && (
                             <div className="flex items-center gap-2 text-ink-soft">
                               <Mail className="h-4 w-4 shrink-0 text-ink-soft/60" />
                               <span className="text-xs font-medium">{person.email}</span>
                             </div>
                           )}
                           {person.phone && (
                             <div className="flex items-center gap-2 text-ink-soft">
                               <Phone className="h-4 w-4 shrink-0 text-ink-soft/60" />
                               <span className="text-xs font-medium">{person.phone}</span>
                             </div>
                           )}
                         </div>
                      </td>

                      <td className="px-4 py-3 text-center">
                        <span className="text-xs font-bold text-ink bg-canvas px-2.5 py-1 rounded-md border border-line/60 inline-block min-w-[36px] tabular-nums">
                          {person.totalCommercesLabel}
                        </span>
                      </td>

                      <td className="px-4 py-3">
                         <div className="flex items-center gap-2">
                           {person.requiresInvoiceLabel === "Si" ? (
                             <Badge variant="brand" className="px-2.5 py-1 rounded-full text-[9px] font-bold tracking-widest">Sí</Badge>
                           ) : (
                             <Badge variant="outline" className="px-2.5 py-1 rounded-full text-[9px] font-bold tracking-widest text-ink-soft/60">No</Badge>
                           )}
                         </div>
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {canCreate && (
                            <Button 
                              variant="outline" 
                              size="sm" 
                              asChild 
                              className="h-8 w-8 p-0 border-green-700 bg-green-600 text-white hover:bg-green-700 hover:text-white transition-all shadow-sm rounded-md shrink-0" 
                              title="Agregar usuario anidado"
                            >
                              <Link href={buildEditHref(person.reference)}>
                                <Plus className="h-4 w-4 stroke-[3]" />
                              </Link>
                            </Button>
                          )}
                          {canUpdate && (
                            <ProvisionalPasswordButton
                              userId={person.id}
                              userEmail={person.email}
                              userName={person.legalNameLabel}
                            />
                          )}
                          {canDelete && (
                            <DeletePersonButton
                              personId={person.id}
                              personName={person.displayName || person.legalNameLabel}
                            />
                          )}
                          {(canUpdate || session?.userId === person.id) && (
                            <Button variant="dark" size="sm" asChild className="h-8 gap-2 px-4 text-[10px] font-bold uppercase shadow-md shadow-brand-deep/25">
                              <Link href={buildEditHref(person.reference)}>
                                {canUpdate ? "Perfil" : "Mi perfil"} <ArrowRight className="h-3.5 w-3.5" />
                              </Link>
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                    {person.children && person.children.length > 0 && person.children.map((child) => (
                      <tr key={child.id} className="bg-[#f0e6d6]/60 border-l-4 border-green-600 hover:bg-[#f0e6d6]/90 transition-colors">
                        <td className="px-4 py-2 pl-10">
                          <div className="flex items-center gap-2">
                            <span className="text-green-700 font-bold text-xs">└─</span>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-ink leading-tight">{child.fullName}</p>
                              <div className="flex items-center gap-2 mt-0.5">
                                <span className="text-[9px] font-bold text-green-800 uppercase tracking-widest">{child.registrationTypeDesc}</span>
                                {child.idVq && (
                                  <span className="text-[9px] font-mono font-bold text-brand-accent">· ID SDV: {child.idVq}</span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-2 text-center text-xs text-ink-soft/40">-</td>
                        <td className="px-4 py-2 text-xs text-ink-soft/60 italic">Usuario anidado</td>
                        <td className="px-4 py-2 text-center text-xs text-ink-soft/40">-</td>
                        <td className="px-4 py-2"><Badge variant="outline" className="px-2 py-0.5 text-[8px] text-ink-soft/60">Anidado</Badge></td>
                        <td className="px-4 py-2 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {canDelete && (
                              <DeletePersonButton
                                personId={child.id}
                                personName={child.fullName}
                                isNested
                              />
                            )}
                            {canUpdate && (
                              <Button variant="dark" size="sm" asChild className="h-7 gap-1.5 px-3 text-[9px] font-bold uppercase shadow-sm">
                                <Link href={buildEditHref(person.reference)}>
                                  Perfil <ArrowRight className="h-3 w-3" />
                                </Link>
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </React.Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="flex flex-wrap justify-between items-center gap-2 py-2 px-1">
         <p className="text-[11px] font-bold text-ink-soft/70 uppercase tracking-widest">
           {isSelfOnlyView
             ? "Vista restringida a tu propio registro de persona"
             : `Base de datos consolidada · ${vm.totalUsers} Personas en sistema`}
         </p>
         <Paginator page={vm.pagination.page} totalPages={vm.pagination.totalPages} buildHref={buildHref} />
      </div>
    </div>
  );
}
