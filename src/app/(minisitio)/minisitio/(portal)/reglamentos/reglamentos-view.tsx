"use client";

import { useMemo, useState } from "react";
import { CalendarClock, FileText, Info, Layers } from "lucide-react";
import type { Documento } from "@/modules/minisitio/infrastructure/queries/documents.queries";
import { DataTable, type DataTableColumn } from "@/components/data-table/data-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StatCard } from "@/components/ui/stat-card";
import { ExternalLinkButton } from "@/components/ui/external-link-button";
import { PageBackBadge } from "@/components/ui/page-back-badge";
import { documentUrl } from "../_lib/estado-cuenta-utils";

/**
 * Vista de "Documentos Condominales": espejo de solo lectura del módulo "Reglamentos y
 * Documentos" del panel (mismas tarjetas, filtros por categoría, buscador y tabla). La
 * categoría "Documentos internos" no existe aquí: el servidor ya no los envía.
 */

type Categoria = "all" | "REGULATION";

interface DocumentoRow {
  id: string;
  name: string;
  documentType: "REGULATION";
  documentTypeLabel: string;
  publicUrl: string;
  mimeType: string | null;
  uploadedAt: Date | null;
  uploadedAtLabel: string;
}

const dateFormatter = new Intl.DateTimeFormat("es-MX", {
  year: "numeric",
  month: "short",
  day: "2-digit",
  timeZone: "America/Mexico_City",
});

function isImageFile(url?: string | null, mimeType?: string | null): boolean {
  if (mimeType?.startsWith("image/")) return true;
  if (!url) return false;
  return /\.(png|jpg|jpeg|webp|gif|svg|bmp|heic)$/i.test(url.split("?")[0].toLowerCase());
}

function toRow(doc: Documento): DocumentoRow {
  const uploadedAt = doc.fechaSubida ? new Date(doc.fechaSubida) : null;
  return {
    id: doc.id_proyectos_documentos,
    name: doc.nombre,
    documentType: "REGULATION",
    documentTypeLabel: "Reglamento",
    publicUrl: documentUrl(doc.archivo),
    mimeType: doc.mimeType ?? null,
    uploadedAt,
    uploadedAtLabel: uploadedAt ? dateFormatter.format(uploadedAt) : "Documento oficial",
  };
}

const CATEGORIAS: { value: Categoria; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "REGULATION", label: "Reglamentos" },
];

export function ReglamentosView({
  documentos,
  proyecto,
  error,
}: {
  documentos: Documento[];
  proyecto: string | null;
  error: string | null;
}) {
  const [search, setSearch] = useState("");
  const [categoria, setCategoria] = useState<Categoria>("all");

  const rows = useMemo(() => documentos.map(toRow), [documentos]);

  const filtered = useMemo(() => {
    const term = search.toLowerCase().trim();
    return rows.filter((d) => {
      const byType = categoria === "all" || d.documentType === categoria;
      const bySearch = !term || d.name.toLowerCase().includes(term);
      return byType && bySearch;
    });
  }, [rows, search, categoria]);

  const totalReglamentos = rows.filter((d) => d.documentType === "REGULATION").length;
  const ultimaActualizacion = rows.reduce<Date | null>(
    (latest, d) => (d.uploadedAt && (!latest || d.uploadedAt > latest) ? d.uploadedAt : latest),
    null,
  );

  const columns: DataTableColumn<DocumentoRow>[] = [
    {
      header: "Documento",
      accessorKey: "name",
      cell: (row) => {
        const isImg = isImageFile(row.publicUrl, row.mimeType);
        return (
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-brand-deep flex items-center justify-center text-brand-mint shrink-0 overflow-hidden">
              {isImg ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={row.publicUrl} alt={row.name} className="h-full w-full object-cover" />
              ) : (
                <FileText className="h-4 w-4" />
              )}
            </div>
            <div className="min-w-0">
              <p className="font-bold text-sm leading-tight">{row.name}</p>
              <p className="text-xs text-ink-soft/70 uppercase tracking-widest font-bold mt-0.5">
                {row.uploadedAtLabel}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      header: "Tipo",
      accessorKey: "documentTypeLabel",
      cell: (row) => (
        <Badge variant="brand" className="rounded-full px-2.5 py-1 text-[9px] font-bold tracking-widest">
          {row.documentTypeLabel}
        </Badge>
      ),
    },
    {
      header: "Archivo",
      accessorKey: "publicUrl",
      align: "right",
      cell: (row) => <ExternalLinkButton href={row.publicUrl} label="Visualizar" />,
    },
  ];

  return (
    <div className="space-y-4 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-brand">
        <div className="flex items-start gap-3">
          <PageBackBadge className="mt-1.5 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <h1 className="text-2xl sm:text-3xl font-bold text-brand tracking-tighter uppercase">
              Documentos Condominales
            </h1>
            <Badge variant="brand" className="w-fit rounded-full px-4 py-2 text-[10px] tracking-widest">
              Archivo de Documentos y Reglamentos
            </Badge>
            <p className="text-ink-soft/80 text-[11px] font-bold uppercase tracking-tight">
              {proyecto ? `${proyecto} · ` : ""}Documentación oficial vigente del condominio.
            </p>
          </div>
        </div>
      </div>

      {error ? (
        <div className="rounded-card border border-danger/25 bg-danger/10 p-4">
          <p className="text-sm font-medium text-danger">{error}</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <StatCard accent="gold" label="Documentos Totales" value={rows.length} icon={<Layers className="h-3.5 w-3.5" />} />
            <StatCard accent="brand" label="Reglamentos" value={totalReglamentos} icon={<FileText className="h-3.5 w-3.5" />} />
            <StatCard
              accent="cyan"
              label="Última Actualización"
              value={ultimaActualizacion ? dateFormatter.format(ultimaActualizacion) : "—"}
              icon={<CalendarClock className="h-3.5 w-3.5" />}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 mt-2">
            {CATEGORIAS.map((c) => (
              <Button
                key={c.value}
                variant={categoria === c.value ? "primary" : "outline"}
                size="sm"
                onClick={() => setCategoria(c.value)}
                className="h-7 text-[10px] uppercase font-bold"
              >
                {c.label}
              </Button>
            ))}
          </div>

          <DataTable
            title="Repositorio de Documentos"
            count={filtered.length}
            data={filtered}
            columns={columns}
            onSearch={setSearch}
            emptyState={
              <div className="flex flex-col items-center justify-center text-ink-soft/40">
                <p className="text-[11px] font-bold uppercase tracking-widest">
                  {rows.length === 0 ? "No hay documentos disponibles en este momento" : "Sin resultados"}
                </p>
              </div>
            }
          />

          <div className="p-3 bg-brand-deep/2 border border-line rounded flex gap-2">
            <Info className="h-4 w-4 text-brand-accent shrink-0 mt-0.5" />
            <p className="text-[10px] font-bold text-ink-soft/60 leading-tight uppercase tracking-tight">
              Aquí se publican los reglamentos y documentos oficiales vigentes del condominio. Si necesitas
              un documento que no aparece, solicítalo a la administración.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
