import { ListOrdered, Mail, ShieldCheck } from "lucide-react";
import { isUsableFileUrl } from "@/shared/infrastructure/storage/storage-paths";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageBackBadge } from "@/components/ui/page-back-badge";
import { ExternalLinkButton } from "@/components/ui/external-link-button";
import {
  PrivacyNoticeContent,
  parsePrivacyNotice,
} from "@/components/minisitio/privacy-notice/privacy-notice-content";

const AVISO_PDF_LEGACY_BASE = "https://sistemasabanza.com/insulae/imagenes/proyectos/aviso_privacidad/";

/** Hoy llega solo el nombre del archivo legacy; si insulae2.0 guarda la URL del archivo, se usa tal cual. */
function avisoPdfUrl(archivo: string) {
  return isUsableFileUrl(archivo) ? archivo : `${AVISO_PDF_LEGACY_BASE}${archivo}`;
}

/** Título de sección legible en el índice ("IDENTIDAD DEL RESPONSABLE" → "Identidad del responsable"). */
function sentenceCase(text: string) {
  const lower = text.toLocaleLowerCase("es-MX");
  return lower.charAt(0).toLocaleUpperCase("es-MX") + lower.slice(1).replace(/\barco\b/g, "ARCO");
}

function SideCard({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card className="overflow-hidden border-transparent shadow-layered">
      <CardHeader className="flex flex-row items-center gap-2 space-y-0 rounded-t-card border-b border-brand/40 bg-brand px-4 py-3">
        <span className="text-brand-mint">{icon}</span>
        <CardTitle className="text-[10px] font-bold uppercase tracking-widest text-white">{title}</CardTitle>
      </CardHeader>
      <CardContent className="p-4">{children}</CardContent>
    </Card>
  );
}

/**
 * Aviso de privacidad del portal. El texto puede venir como HTML (editado en el panel) o como
 * texto plano del sistema anterior; PrivacyNoticeContent le da formato en ambos casos. Se pinta
 * en el servidor, sin estado.
 */
export function AvisoPrivacidadView({
  privacyNotice,
  pdfAviso,
  error,
}: {
  privacyNotice: string;
  pdfAviso: string | null;
  error: string | null;
}) {
  const parsed = privacyNotice ? parsePrivacyNotice(privacyNotice) : null;
  const sections = parsed?.format === "text" ? parsed.sections : [];
  const contactEmail = parsed?.format === "text" ? parsed.contactEmail : null;
  const responsable = parsed?.format === "text" ? parsed.heading[1] : undefined;

  return (
    <div className="space-y-5 animate-in fade-in duration-500">
      {/* Encabezado */}
      <div className="flex flex-col justify-between gap-4 border-b border-brand pb-5 md:flex-row md:items-end">
        <div className="flex items-start gap-3">
          <PageBackBadge className="mt-1.5 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <h1 className="text-2xl font-bold uppercase tracking-tighter text-brand sm:text-3xl">Aviso de Privacidad</h1>
            <Badge variant="brand" className="w-fit rounded-full px-4 py-2 text-[10px] tracking-widest">
              Protección de datos personales
            </Badge>
            <p className="text-[11px] font-bold uppercase tracking-tight text-ink-soft/80">
              {responsable ? `${responsable} · ` : ""}Cómo tratamos tu información personal
            </p>
          </div>
        </div>
        {pdfAviso && (
          <div className="shrink-0">
            <ExternalLinkButton href={avisoPdfUrl(pdfAviso)} label="Descargar PDF" />
          </div>
        )}
      </div>

      {error ? (
        <div className="rounded-card border border-danger/25 bg-danger/10 p-4">
          <p className="text-sm font-medium text-danger">{error}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
          {/* Documento */}
          <Card className="overflow-hidden border-transparent shadow-layered">
            <CardContent className="px-5 py-6 sm:px-8 sm:py-8 lg:px-10">
              <div className="mx-auto max-w-3xl">
                {privacyNotice ? (
                  <PrivacyNoticeContent notice={privacyNotice} parsed={parsed ?? undefined} />
                ) : (
                  <div className="flex flex-col items-center gap-2 py-12 text-center text-ink-soft/60">
                    <ShieldCheck className="h-7 w-7" aria-hidden />
                    <p className="text-[11px] font-bold uppercase tracking-widest">
                      La administración aún no publica el aviso de privacidad
                    </p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Lateral: índice y contacto */}
          <aside className="space-y-5 xl:sticky xl:top-20">
            {sections.length > 0 && (
              <SideCard title="Contenido" icon={<ListOrdered className="h-3.5 w-3.5" aria-hidden />}>
                <nav aria-label="Secciones del aviso">
                  <ol className="space-y-0.5">
                    {sections.map((s) => (
                      <li key={s.id}>
                        <a
                          href={`#${s.id}`}
                          className="group flex items-start gap-2.5 rounded-lg px-2 py-1.5 text-[12px] font-semibold leading-5 text-ink-soft transition-colors hover:bg-brand-mint/40 hover:text-brand"
                        >
                          <span className="w-4 shrink-0 text-right font-bold text-brand/60 tabular-nums group-hover:text-brand">
                            {s.number}
                          </span>
                          <span>{sentenceCase(s.title)}</span>
                        </a>
                      </li>
                    ))}
                  </ol>
                </nav>
              </SideCard>
            )}

            {contactEmail && (
              <SideCard title="Derechos ARCO" icon={<Mail className="h-3.5 w-3.5" aria-hidden />}>
                <p className="text-[12px] leading-5 text-ink-soft">
                  Para ejercer tus derechos de acceso, rectificación, cancelación u oposición, escribe a:
                </p>
                <a
                  href={`mailto:${contactEmail}`}
                  className="mt-3 inline-flex max-w-full items-center gap-2 rounded-full bg-brand-deep px-4 py-2 text-[11px] font-bold text-white shadow-md shadow-brand-deep/25 transition-colors hover:bg-brand"
                >
                  <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  <span className="truncate">{contactEmail}</span>
                </a>
              </SideCard>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
