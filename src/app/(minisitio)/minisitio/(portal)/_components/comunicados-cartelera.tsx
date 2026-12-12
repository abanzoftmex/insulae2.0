"use client";

/**
 * Cartelera de comunicados (panel de bienvenida).
 *
 * Un cartel protagonista, completo y de frente, sobre un fondo que toma los colores del mismo
 * cartel (la imagen desenfocada). Debajo, las miniaturas del resto; la activa lleva la barra
 * de progreso del avance automático. Al elegir otra, su miniatura crece hasta el lugar del
 * cartel (layoutId de Motion) y el cartel anterior vuelve a su miniatura.
 *
 * Con "reducir movimiento" del sistema: solo fundidos, sin inclinación ni avance automático.
 */
import { useEffect, useRef, useState } from "react";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
  type Variants,
} from "framer-motion";
import { Bell, ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useClientNow } from "../_lib/client-dates";

export interface ComunicadoCarta {
  id: string;
  titulo: string;
  descripcion: string;
  fecha: string | null;
  categoria: string;
  imagen: string | null;
}

const AUTOPLAY_MS = 7000;
const SIETE_DIAS_MS = 7 * 24 * 60 * 60 * 1000;
/** Inclinación máxima del cartel hacia el cursor, en grados. */
const TILT_MAX = 4;
const SPRING_LAYOUT = { type: "spring", stiffness: 260, damping: 32, mass: 0.9 } as const;

function normalizar(value: string | null | undefined) {
  return (value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}

/** Muchos comunicados repiten el título como mensaje: solo se muestra si dice algo más. */
function mensajeDistinto(c: ComunicadoCarta) {
  const mensaje = normalizar(c.descripcion);
  return mensaje.length > 0 && mensaje !== normalizar(c.titulo);
}

const textoVariants: Variants = {
  oculto: {},
  visible: { transition: { staggerChildren: 0.06, delayChildren: 0.12 } },
  salida: { transition: { staggerChildren: 0.03, staggerDirection: -1 } },
};
const lineaVariants: Variants = {
  oculto: { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } },
  salida: { opacity: 0, y: -8, transition: { duration: 0.18 } },
};
const lineaReducida: Variants = {
  oculto: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.2 } },
  salida: { opacity: 0, transition: { duration: 0.15 } },
};

/** Imagen del cartel, o cartel tipográfico con los colores de la marca si no hay imagen. */
function Cartel({ comunicado, compacto = false }: { comunicado: ComunicadoCarta; compacto?: boolean }) {
  if (comunicado.imagen) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={comunicado.imagen}
        alt=""
        draggable={false}
        className="h-full w-full select-none object-cover object-top"
      />
    );
  }
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-gradient-to-br from-brand via-brand-deep to-[#1f2f37] p-4 text-center">
      <span
        className={`flex items-center justify-center rounded-2xl bg-white/10 text-brand-mint ring-1 ring-white/15 ${
          compacto ? "h-7 w-7" : "h-14 w-14"
        }`}
      >
        <Bell className={compacto ? "h-3.5 w-3.5" : "h-7 w-7"} />
      </span>
      {!compacto && <p className="line-clamp-4 text-xl font-bold leading-snug text-white">{comunicado.titulo}</p>}
    </div>
  );
}

export function ComunicadosCartelera({
  comunicados,
  onOpen,
  formatFecha,
  enPausa = false,
}: {
  comunicados: ComunicadoCarta[];
  onOpen: (comunicado: ComunicadoCarta) => void;
  formatFecha: (iso: string | null) => string;
  /** Detiene el avance automático (p. ej. con el comunicado abierto en el panel lateral). */
  enPausa?: boolean;
}) {
  const total = comunicados.length;
  const [activa, setActiva] = useState(0);
  const [hover, setHover] = useState(false);
  const [detenido, setDetenido] = useState(false);
  const reduceMotion = useReducedMotion() ?? false;
  const ahora = useClientNow();
  const arrastrandoRef = useRef(false);

  const ir = (i: number) => setActiva(((i % total) + total) % total);
  const siguiente = () => ir(activa + 1);
  const anterior = () => ir(activa - 1);

  // ── Avance automático con barra de progreso que se pausa y se reanuda donde quedó ──
  const progreso = useMotionValue(0);
  const autoplay = total > 1 && !reduceMotion && !hover && !detenido && !enPausa;
  useEffect(() => {
    progreso.set(0);
  }, [activa, progreso]);
  useEffect(() => {
    if (!autoplay) return;
    const restante = ((1 - progreso.get()) * AUTOPLAY_MS) / 1000;
    const controls = animate(progreso, 1, {
      duration: restante,
      ease: "linear",
      onComplete: () => setActiva((a) => (a + 1) % total),
    });
    return () => controls.stop();
  }, [autoplay, activa, total, progreso]);

  // ── Inclinación del cartel hacia el cursor, con reflejo de luz ──
  const rotX = useSpring(0, { stiffness: 180, damping: 18 });
  const rotY = useSpring(0, { stiffness: 180, damping: 18 });
  const brilloX = useMotionValue(50);
  const brilloY = useMotionValue(30);
  const brillo = useMotionTemplate`radial-gradient(circle at ${brilloX}% ${brilloY}%, rgb(255 255 255 / 0.22), transparent 55%)`;
  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (reduceMotion || e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    rotY.set((px - 0.5) * 2 * TILT_MAX);
    rotX.set((0.5 - py) * 2 * TILT_MAX);
    brilloX.set(px * 100);
    brilloY.set(py * 100);
  };
  const onPointerLeave = () => {
    rotX.set(0);
    rotY.set(0);
  };

  if (total === 0) return null;

  const actual = comunicados[activa];
  const esNuevo = ahora !== null && actual.fecha !== null && ahora - new Date(actual.fecha).getTime() < SIETE_DIAS_MS;
  const linea = reduceMotion ? lineaReducida : lineaVariants;
  const layoutIdDe = (c: ComunicadoCarta) => (reduceMotion ? undefined : `cartel-${c.id}`);

  return (
    <div
      role="region"
      aria-roledescription="carrusel"
      aria-label="Últimos comunicados"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") {
          e.preventDefault();
          siguiente();
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          anterior();
        }
      }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className="relative isolate overflow-hidden rounded-2xl bg-[#1f2f37] shadow-lg outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
    >
      {/* ── Fondo ambiental: el mismo cartel, desenfocado, con zoom lento ── */}
      <div aria-hidden className="absolute inset-0 -z-10">
        <AnimatePresence initial={false}>
          <motion.div
            key={actual.id}
            className="absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduceMotion ? 0.2 : 1.1, ease: "easeInOut" }}
          >
            {actual.imagen ? (
              <motion.img
                src={actual.imagen}
                alt=""
                className="absolute inset-[-15%] h-[130%] w-[130%] object-cover blur-3xl saturate-150"
                initial={{ scale: 1 }}
                animate={reduceMotion ? undefined : { scale: 1.12 }}
                transition={{ duration: AUTOPLAY_MS / 1000 + 2, ease: "linear" }}
              />
            ) : (
              <div className="absolute inset-0 bg-gradient-to-br from-brand via-brand-deep to-[#1f2f37]" />
            )}
          </motion.div>
        </AnimatePresence>
        {/* Velos para contraste del texto y profundidad */}
        <div className="absolute inset-0 bg-gradient-to-r from-black/70 via-black/45 to-black/15" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/10" />
      </div>

      {/* ── Cartel + texto ── */}
      <motion.div
        onPanStart={() => {
          arrastrandoRef.current = true;
        }}
        onPanEnd={(_, info) => {
          window.setTimeout(() => {
            arrastrandoRef.current = false;
          }, 0);
          if (info.offset.x < -50) siguiente();
          else if (info.offset.x > 50) anterior();
        }}
        style={{ touchAction: "pan-y" }}
        className="grid grid-cols-1 gap-6 p-5 sm:p-8 md:grid-cols-[auto_minmax(0,1fr)] md:gap-10 lg:p-10"
      >
        {/* Cartel protagonista */}
        <div className="mx-auto w-full max-w-[260px] md:mx-0 md:w-[250px] lg:w-[290px]" style={{ perspective: 900 }}>
          <motion.button
            type="button"
            aria-label={`Abrir comunicado: ${actual.titulo}`}
            onClick={() => {
              if (!arrastrandoRef.current) onOpen(actual);
            }}
            onPointerMove={onPointerMove}
            onPointerLeave={onPointerLeave}
            style={{ rotateX: rotX, rotateY: rotY, transformStyle: "preserve-3d" }}
            className="group relative block aspect-[3/4] w-full cursor-pointer rounded-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/50"
          >
            <motion.div
              key={actual.id}
              layoutId={layoutIdDe(actual)}
              transition={SPRING_LAYOUT}
              initial={reduceMotion ? { opacity: 0 } : false}
              animate={{ opacity: 1 }}
              className="absolute inset-0 overflow-hidden rounded-xl bg-black/30 shadow-[0_30px_60px_-20px_rgb(0_0_0/0.7)] ring-1 ring-white/15"
            >
              <Cartel comunicado={actual} />
              {!reduceMotion && (
                <motion.div
                  className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
                  style={{ background: brillo }}
                />
              )}
            </motion.div>
          </motion.button>
        </div>

        {/* Texto arriba, miniaturas y controles al pie */}
        <div className="flex min-w-0 flex-col justify-between gap-8">
        <div className="min-w-0 pt-2 text-center md:pt-6 md:text-left" aria-live="polite">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={actual.id} variants={textoVariants} initial="oculto" animate="visible" exit="salida">
              <motion.div variants={linea} className="mb-4 flex flex-wrap items-center justify-center gap-2 md:justify-start">
                <span className="inline-flex items-center rounded-full bg-white/15 px-3 py-1 text-[10px] font-extrabold uppercase tracking-widest text-white ring-1 ring-white/20 backdrop-blur-sm">
                  {actual.categoria || "General"}
                </span>
                {esNuevo && (
                  <span className="inline-flex items-center rounded-full bg-[#d0b685] px-3 py-1 text-[10px] font-extrabold uppercase tracking-widest text-black">
                    Nuevo
                  </span>
                )}
                <span className="text-[11px] font-semibold uppercase tracking-wider text-white/60" suppressHydrationWarning>
                  {formatFecha(actual.fecha)}
                </span>
              </motion.div>
              <motion.h3
                variants={linea}
                className="text-2xl font-bold leading-tight tracking-tight text-white text-balance sm:text-3xl lg:text-4xl"
              >
                {actual.titulo}
              </motion.h3>
              {mensajeDistinto(actual) && (
                <motion.p
                  variants={linea}
                  className="mx-auto mt-3 line-clamp-3 max-w-xl text-sm leading-relaxed text-white/75 sm:text-base md:mx-0"
                >
                  {actual.descripcion}
                </motion.p>
              )}
              <motion.div variants={linea} className="mt-6">
                <button
                  type="button"
                  onClick={() => onOpen(actual)}
                  className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-brand-deep shadow-lg shadow-black/20 transition-colors hover:bg-brand-mint"
                >
                  Leer comunicado <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </motion.div>
            </motion.div>
          </AnimatePresence>
        </div>
          {/* ── Miniaturas y controles ── */}
          <div className="flex items-end justify-between gap-4 border-t border-white/10 pt-4">
            <div
              role="group"
              aria-label="Elegir comunicado"
              className="-mx-1 flex min-w-0 gap-2.5 overflow-x-auto px-1 pb-1 pt-1 [scrollbar-width:none] sm:gap-3"
            >
              {comunicados.map((c, i) => {
                const esActiva = i === activa;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => ir(i)}
                    aria-label={`Comunicado ${i + 1} de ${total}: ${c.titulo}`}
                    aria-current={esActiva}
                    className="group relative shrink-0 focus-visible:outline-none"
                  >
                    <span
                      className={`relative block h-[68px] w-[51px] overflow-hidden rounded-lg ring-1 transition-all duration-300 sm:h-[76px] sm:w-[57px] ${
                        esActiva
                          ? "ring-2 ring-white"
                          : "opacity-60 ring-white/15 group-hover:opacity-100 group-hover:ring-white/40 group-focus-visible:opacity-100 group-focus-visible:ring-white/60"
                      }`}
                    >
                      {esActiva ? (
                        // La miniatura activa no lleva layoutId: su imagen "vuela" al cartel grande.
                        <span className="block h-full w-full opacity-40">
                          <Cartel comunicado={c} compacto />
                        </span>
                      ) : (
                        <motion.span layoutId={layoutIdDe(c)} transition={SPRING_LAYOUT} className="block h-full w-full overflow-hidden rounded-lg">
                          <Cartel comunicado={c} compacto />
                        </motion.span>
                      )}
                    </span>
                    {/* Barra de progreso del avance automático */}
                    <span className="mt-1.5 block h-[3px] w-full overflow-hidden rounded-full bg-white/15">
                      {esActiva && (
                        <motion.span
                          className="block h-full w-full origin-left rounded-full bg-white"
                          style={{ scaleX: reduceMotion || total < 2 ? 1 : progreso }}
                        />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex shrink-0 items-center gap-1.5 pb-[9px]">
              <span className="mr-2 hidden text-[11px] font-semibold tabular-nums tracking-wider text-white/50 sm:inline">
                {String(activa + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
              </span>
              {total > 1 && !reduceMotion && (
                <button
                  type="button"
                  onClick={() => setDetenido((d) => !d)}
                  aria-label={detenido ? "Reanudar avance automático" : "Detener avance automático"}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-white"
                >
                  {detenido ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                </button>
              )}
              <button
                type="button"
                onClick={anterior}
                disabled={total < 2}
                aria-label="Comunicado anterior"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white ring-1 ring-white/15 transition-colors hover:bg-white hover:text-brand-deep disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={siguiente}
                disabled={total < 2}
                aria-label="Comunicado siguiente"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white ring-1 ring-white/15 transition-colors hover:bg-white hover:text-brand-deep disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </motion.div>

    </div>
  );
}
