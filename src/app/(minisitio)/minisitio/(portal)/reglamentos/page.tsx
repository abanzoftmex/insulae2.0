import type { Metadata } from "next";
import { requireCondominoSession } from "@/shared/application/auth/condomino-session";
import { listDocuments, type Documento } from "@/modules/minisitio/infrastructure/queries/documents.queries";
import { ReglamentosView } from "./reglamentos-view";

export const metadata: Metadata = { title: "Documentos Condominales" };

/**
 * Documentos condominales: espejo de "Reglamentos y Documentos" del panel, en solo lectura.
 * `listDocuments` ya excluye los documentos internos de la administración.
 */
export default async function ReglamentosPage() {
  const session = await requireCondominoSession();

  let documentos: Documento[] = [];
  let proyecto: string | null = null;
  let error: string | null = null;
  try {
    ({ documentos, proyecto } = await listDocuments(session));
  } catch (err) {
    console.error("[minisitio] reglamentos:", err);
    error = "No se pudieron cargar los documentos";
  }

  return <ReglamentosView documentos={documentos} proyecto={proyecto} error={error} />;
}
