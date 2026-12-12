/**
 * Estructura del aviso de privacidad para pintarlo con formato.
 *
 * El texto llega de `Project.privacyNoticeText` en dos formas:
 * - HTML, cuando se edita desde "Condominio" en el panel (RichTextEditor).
 * - Texto plano con saltos de línea, el que migró del sistema anterior. Pintado como HTML
 *   quedaba en un solo bloque, así que aquí se reconoce su estructura habitual:
 *   título, secciones "1. TÍTULO", subapartados "I.", incisos "a)" y párrafos.
 */

export type PrivacyNoticeBlock =
  | { kind: "paragraph"; text: string }
  | { kind: "subheading"; marker: string; text: string }
  | { kind: "list"; items: { marker: string; text: string }[] };

export interface PrivacyNoticeSection {
  /** Ancla para el índice (`seccion-1`). */
  id: string;
  number: string;
  title: string;
  blocks: PrivacyNoticeBlock[];
}

export type ParsedPrivacyNotice =
  | { format: "html"; html: string }
  | {
      format: "text";
      /** Líneas antes de la primera sección: título del documento y responsable. */
      heading: string[];
      /** Texto que no pertenece a ninguna sección numerada (avisos sin numerar). */
      intro: PrivacyNoticeBlock[];
      sections: PrivacyNoticeSection[];
      /** Primer correo del texto: contacto para derechos ARCO. */
      contactEmail: string | null;
    };

const HTML_TAG = /<\/?(p|div|br|h[1-6]|ul|ol|li|strong|b|em|i|span|a|table)\b[^>]*>/i;
const SECTION = /^(\d{1,2})\.\s+(.+)$/;
const ROMAN = /^((?:X{0,3})(?:IX|IV|V?I{0,3}))\.\s+(.+)$/;
const ITEM = /^([a-zñ])\)\s*(.+)$/i;
export const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

/** Título de sección: corto y en mayúsculas, para no confundirlo con un párrafo numerado. */
function isSectionTitle(text: string): boolean {
  const letters = text.replace(/[^\p{L}]/gu, "");
  return text.length <= 90 && letters.length > 0 && letters === letters.toLocaleUpperCase("es-MX");
}

function pushItem(blocks: PrivacyNoticeBlock[], marker: string, text: string) {
  const last = blocks[blocks.length - 1];
  if (last?.kind === "list") last.items.push({ marker, text });
  else blocks.push({ kind: "list", items: [{ marker, text }] });
}

export function parsePrivacyNotice(raw: string): ParsedPrivacyNotice {
  if (HTML_TAG.test(raw)) return { format: "html", html: raw };

  const lines = raw
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim());

  const heading: string[] = [];
  const intro: PrivacyNoticeBlock[] = [];
  const sections: PrivacyNoticeSection[] = [];
  let current: PrivacyNoticeSection | null = null;
  let headingOpen = true;

  for (const line of lines) {
    if (!line) {
      if (heading.length > 0) headingOpen = false;
      continue;
    }

    const section = SECTION.exec(line);
    if (section && isSectionTitle(section[2])) {
      headingOpen = false;
      current = { id: `seccion-${section[1]}`, number: section[1], title: section[2], blocks: [] };
      sections.push(current);
      continue;
    }

    // Las primeras líneas en mayúsculas, antes de cualquier sección, son el título.
    if (!current && headingOpen && isSectionTitle(line)) {
      heading.push(line);
      continue;
    }
    headingOpen = false;

    const blocks = current ? current.blocks : intro;
    const roman = ROMAN.exec(line);
    const item = ITEM.exec(line);
    if (roman && roman[1]) blocks.push({ kind: "subheading", marker: roman[1], text: roman[2] });
    else if (item) pushItem(blocks, item[1].toLowerCase(), item[2]);
    else blocks.push({ kind: "paragraph", text: line });
  }

  const contactEmail = raw.match(EMAIL)?.[0] ?? null;
  return { format: "text", heading, intro, sections, contactEmail };
}
