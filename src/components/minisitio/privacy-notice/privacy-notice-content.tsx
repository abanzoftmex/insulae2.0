import { cn } from "@/shared/utils/cn";
import {
  EMAIL,
  parsePrivacyNotice,
  type ParsedPrivacyNotice,
  type PrivacyNoticeBlock,
} from "./parse-privacy-notice";

/**
 * Cuerpo del aviso de privacidad con formato. Lo usan la página del portal, el modal de
 * aceptación y `/privacy`. Sin estado: sirve en componentes de servidor y de cliente.
 */

/** Convierte los correos del texto en enlaces `mailto:`. */
function Linkified({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(EMAIL)) {
    const start = match.index ?? 0;
    if (start > last) parts.push(text.slice(last, start));
    parts.push(
      <a
        key={start}
        href={`mailto:${match[0]}`}
        className="font-semibold text-brand underline decoration-brand/30 underline-offset-2 hover:decoration-brand"
      >
        {match[0]}
      </a>,
    );
    last = start + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

function Blocks({ blocks }: { blocks: PrivacyNoticeBlock[] }) {
  return (
    <div className="space-y-3">
      {blocks.map((block, i) => {
        if (block.kind === "paragraph") {
          return (
            <p key={i} className="text-[14px] leading-7 text-ink-soft">
              <Linkified text={block.text} />
            </p>
          );
        }
        if (block.kind === "subheading") {
          return (
            <p key={i} className="flex items-start gap-2.5 pt-1 text-[14px] font-semibold leading-6 text-ink">
              <span className="mt-0.5 inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-md bg-brand-deep px-1.5 text-[10px] font-bold text-brand-mint">
                {block.marker}
              </span>
              <span>
                <Linkified text={block.text} />
              </span>
            </p>
          );
        }
        return (
          <ul key={i} className="space-y-2 rounded-xl border border-line bg-canvas-2/40 p-3 sm:p-4">
            {block.items.map((item) => (
              <li key={item.marker + item.text} className="flex items-start gap-3 text-[14px] leading-6 text-ink-soft">
                <span
                  aria-hidden
                  className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-card text-[10px] font-bold text-brand ring-1 ring-line"
                >
                  {item.marker}
                </span>
                <span className="min-w-0">
                  <Linkified text={item.text} />
                </span>
              </li>
            ))}
          </ul>
        );
      })}
    </div>
  );
}

export function PrivacyNoticeContent({
  notice,
  parsed = parsePrivacyNotice(notice),
  showHeading = true,
  compact = false,
}: {
  notice: string;
  /** Pásalo si ya se analizó el texto (p. ej. para armar el índice). */
  parsed?: ParsedPrivacyNotice;
  /** Muestra el título del documento ("AVISO DE PRIVACIDAD INTEGRAL…"). */
  showHeading?: boolean;
  /** Menos aire entre secciones, para el modal. */
  compact?: boolean;
}) {
  if (parsed.format === "html") {
    return (
      <div
        className="aviso-privacidad-html text-[14px] leading-7 text-ink-soft"
        dangerouslySetInnerHTML={{ __html: parsed.html }}
      />
    );
  }

  return (
    <div>
      {showHeading && parsed.heading.length > 0 && (
        <div className={cn("border-b border-line text-center", compact ? "pb-4" : "pb-6")}>
          {parsed.heading.map((line, i) => (
            <p
              key={i}
              className={cn(
                i === 0
                  ? "text-lg sm:text-xl font-bold tracking-tight text-ink"
                  : "mt-1 text-[11px] font-bold uppercase tracking-widest text-ink-soft/70",
              )}
            >
              {line}
            </p>
          ))}
        </div>
      )}

      {parsed.intro.length > 0 && (
        <div className={compact ? "pt-4" : "pt-6"}>
          <Blocks blocks={parsed.intro} />
        </div>
      )}

      {parsed.sections.map((section) => (
        <section
          key={section.id}
          id={section.id}
          aria-labelledby={`${section.id}-titulo`}
          className={cn(
            "scroll-mt-24 border-line [&+&]:border-t",
            compact ? "py-4" : "py-6",
            !showHeading && "first:pt-0",
          )}
        >
          <h2 id={`${section.id}-titulo`} className="mb-3 flex items-center gap-3">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-deep text-[11px] font-bold text-brand-mint tabular-nums">
              {section.number}
            </span>
            <span className="text-[12px] font-bold uppercase tracking-widest text-ink">{section.title}</span>
          </h2>
          <div className="sm:pl-10">
            <Blocks blocks={section.blocks} />
          </div>
        </section>
      ))}

      {parsed.sections.length === 0 && parsed.intro.length === 0 && (
        <p className="text-[14px] leading-7 text-ink-soft">{notice}</p>
      )}
    </div>
  );
}

export { parsePrivacyNotice };
export type { ParsedPrivacyNotice };
