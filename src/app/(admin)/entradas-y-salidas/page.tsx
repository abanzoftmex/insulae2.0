import type { Metadata } from "next";
import Link from "next/link";
import { requirePageAccess } from "@/shared/application/auth/guards";
import { MODULES } from "@/shared/application/auth/modules";
import {
  ACCESS_METHODS,
  accessControlRepository,
} from "@/modules/access-control";
import { Badge } from "@/components/ui/badge";
import { StatCard } from "@/components/ui/stat-card";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { PageBackBadge } from "@/components/ui/page-back-badge";
import { cn } from "@/shared/utils/cn";
import {
  ClipboardList,
  Clock,
  Users,
  Search,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  MapPin,
  QrCode,
  X,
} from "lucide-react";

export const metadata: Metadata = {
  title: "Accesos | Insulae 2.0",
  description: "Historial auditable de entradas registradas mediante identificación QR.",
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
  return Number.isNaN(parsed) || parsed <= 0 ? fallback : parsed;
}

function Paginator({
  page,
  totalPages,
  buildHref,
}: {
  page: number;
  totalPages: number;
  buildHref: (p: number) => string;
}) {
  if (totalPages <= 1) return null;
  return (
    <div className="flex items-center gap-3">
      <Link
        href={buildHref(Math.max(1, page - 1))}
        className={cn(
          "flex items-center gap-1.5 h-8 px-3 rounded-full bg-white border border-line text-[10px] font-bold uppercase tracking-widest text-ink transition-colors hover:bg-brand hover:text-white hover:border-brand",
          page === 1 && "opacity-30 pointer-events-none",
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
          page === totalPages && "opacity-30 pointer-events-none",
        )}
      >
        Siguiente <ChevronRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}

export default async function EntradasYSalidasPage(props: PageProps) {
  await requirePageAccess(MODULES.ENTRADAS_Y_SALIDAS, "canRead");

  const searchParams = (await props.searchParams) ?? {};
  const query = pickParam(searchParams.q).trim();
  const dateFrom = pickParam(searchParams.dateFrom).trim();
  const dateTo = pickParam(searchParams.dateTo).trim();
  const page = parsePositiveInteger(pickParam(searchParams.page), 1);
  const pageSize = 50;

  const history = await accessControlRepository.getAccessEntryHistory({
    query,
    dateFrom,
    dateTo,
    page,
    pageSize,
  });

  if (!history) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-ink-soft">
        <h2 className="text-lg font-bold uppercase tracking-tight">
          Sin condominio activo
        </h2>
        <p className="text-sm">
          No se encontró un condominio para consultar el historial de entradas.
        </p>
      </div>
    );
  }

  const buildHref = (nextPage: number): string => {
    const search = new URLSearchParams();
    if (query) search.set("q", query);
    if (dateFrom) search.set("dateFrom", dateFrom);
    if (dateTo) search.set("dateTo", dateTo);
    search.set("page", String(nextPage));
    return `/entradas-y-salidas?${search.toString()}`;
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-500">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-brand">
        <div className="flex items-start gap-3">
          <PageBackBadge className="mt-1.5 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <h1 className="text-3xl font-bold text-brand tracking-tighter uppercase">
              Accesos
            </h1>
            <Badge
              variant="brand"
              className="w-fit rounded-full px-4 py-1.5 text-[10px] tracking-widest"
            >
              Historial de Entradas
            </Badge>
            <p className="text-ink-soft/80 text-[11px] font-bold uppercase tracking-tight">
              Registro histórico y auditable de entradas verificadas mediante QR general de acceso.
            </p>
          </div>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <StatCard
          accent="brand"
          label="Total Entradas Registradas"
          value={history.totalEntries}
          icon={<ClipboardList className="h-3.5 w-3.5" />}
        />
        <StatCard
          accent="lime"
          label="Entradas Registradas Hoy"
          value={history.todayEntries}
          icon={<Clock className="h-3.5 w-3.5" />}
        />
        <StatCard
          accent="cyan"
          label="Personas Identificadas"
          value={history.uniquePeopleCount}
          icon={<Users className="h-3.5 w-3.5" />}
        />
      </div>

      {/* Filtros */}
      <Card className="p-4 shadow-layered border-transparent">
        <form
          method="get"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_170px_170px_auto] gap-3 items-end"
        >
          <Input
            label="Buscar por persona, APOL/FAPA o punto de acceso"
            name="q"
            defaultValue={query}
            placeholder="Ej. José Francisco Ortiz, VQ#164-030, Val'Quirico..."
            className="h-9"
          />
          <Input
            label="Fecha desde"
            name="dateFrom"
            type="date"
            defaultValue={dateFrom}
            className="h-9"
          />
          <Input
            label="Fecha hasta"
            name="dateTo"
            type="date"
            defaultValue={dateTo}
            className="h-9"
          />
          <div className="flex items-center gap-2">
            <Button
              type="submit"
              variant="outline"
              className="h-9 px-5 text-[10px] font-bold uppercase gap-2 border-line"
            >
              <Search className="h-4 w-4" /> Filtrar
            </Button>
            {(query || dateFrom || dateTo) && (
              <Button
                variant="outline"
                size="sm"
                asChild
                className="h-9 px-3 border-line text-[10px] font-bold uppercase"
              >
                <Link href="/entradas-y-salidas" title="Limpiar filtros">
                  <X className="h-4 w-4 text-ink-soft" />
                </Link>
              </Button>
            )}
          </div>
        </form>
      </Card>

      {history.pagination.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <p className="text-[10px] font-bold uppercase tracking-widest text-ink-soft/70">
            {history.pagination.totalRows} registros · página{" "}
            {history.pagination.page} de {history.pagination.totalPages}
          </p>
          <Paginator
            page={history.pagination.page}
            totalPages={history.pagination.totalPages}
            buildHref={buildHref}
          />
        </div>
      )}

      {/* Tabla de Historial de Entradas */}
      <Card className="overflow-hidden border-transparent shadow-layered">
        <div className="px-4 py-3 border-b border-brand/40 bg-brand rounded-t-card flex items-center justify-between">
          <p className="text-[10px] font-bold uppercase tracking-widest text-white">
            Bitácora Histórica de Entradas
          </p>
          <span className="text-[10px] font-bold uppercase tracking-widest text-white/80">
            {history.pagination.totalRows} movimiento
            {history.pagination.totalRows === 1 ? "" : "s"}
          </span>
        </div>

        <div className="overflow-x-auto no-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="h-10 bg-canvas/30 border-b border-line text-[10px] font-bold uppercase tracking-widest text-ink-soft/80">
                <th className="px-4">Fecha y hora de entrada</th>
                <th className="px-4">Nombre completo</th>
                <th className="px-4">Tipo de persona</th>
                <th className="px-4">Tipo de registro</th>
                <th className="px-4">APOL/FAPA asociada</th>
                <th className="px-4">Punto de acceso</th>
                <th className="px-4">Método / Registro</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5">
              {history.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-20 text-center text-ink-soft/50 italic font-bold uppercase text-[11px]"
                  >
                    Sin registros de entrada que coincidan con la consulta
                  </td>
                </tr>
              ) : (
                history.rows.map((row, idx) => (
                  <tr
                    key={row.id}
                    className={cn(
                      "hover:bg-brand-mint/20 transition-colors",
                      idx % 2 === 0 ? "bg-white" : "bg-canvas/60",
                    )}
                  >
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="text-xs font-bold text-ink tabular-nums">
                        {row.enteredAt.toLocaleString("es-MX", {
                          dateStyle: "medium",
                          timeStyle: "medium",
                          timeZone: "America/Mexico_City",
                        })}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-sm font-bold text-ink leading-tight">
                        {row.personFullName}
                      </p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge
                        variant="outline"
                        className="rounded-full px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-widest"
                      >
                        {row.personTypeLabel}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="text-xs font-semibold text-ink-soft">
                        {row.registrationTypeLabel}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge
                        variant="brand"
                        className="rounded-full px-3 py-0.5 text-[10px] font-bold tracking-wider"
                      >
                        {row.apolfapSnapshot}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                        <MapPin className="h-3.5 w-3.5 text-brand shrink-0" />
                        {row.accessPointLabel || "Val'Quirico"}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {row.accessMethod === ACCESS_METHODS.QR_GENERAL_AUTONOMO ? (
                        <div className="flex flex-col gap-1">
                          <Badge
                            variant="success"
                            className="w-fit rounded-full px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-widest inline-flex items-center gap-1"
                          >
                            <QrCode className="h-3 w-3" />
                            QR general / autónomo
                          </Badge>
                          <span className="text-[11px] font-medium text-ink-soft">
                            Registro propio ({row.personFullName})
                          </span>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-1">
                          <Badge
                            variant="outline"
                            className="w-fit rounded-full px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-widest border-brand/30 text-brand bg-brand/5 inline-flex items-center gap-1"
                          >
                            <ShieldCheck className="h-3 w-3" />
                            QR personal / guardia
                          </Badge>
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                            Guardia: {row.guardFullName}
                          </span>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="flex flex-wrap justify-between items-center gap-2 py-2 px-1">
        <p className="text-[11px] font-bold text-ink-soft/70 uppercase tracking-widest">
          Bitácora de control de acceso · {history.pagination.totalRows} entradas
        </p>
        <Paginator
          page={history.pagination.page}
          totalPages={history.pagination.totalPages}
          buildHref={buildHref}
        />
      </div>
    </div>
  );
}
