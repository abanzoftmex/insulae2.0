/**
 * Comunicados / notificaciones del condominio (con la URL guardada de su imagen y PDF) en las
 * distintas formas que consume cada pantalla del portal.
 */
import { prisma } from "@/shared/infrastructure/db/prisma";
import type { CondominoTokenPayload } from "@/shared/application/auth/condomino-token";
import { toIso } from "../condominium";

/**
 * `Notification.category` guarda el tipo de audiencia del sistema anterior ("1" propietarios,
 * "2" comercios, "3" ambos), no la categoría: mostrado tal cual salía un "3" en la etiqueta.
 * La categoría real está en `categoryRef`; mismo criterio que el panel (prisma-notification.repository).
 */
const AUDIENCE_TYPE_IDS = new Set(["1", "2", "3"]);

export const notificationCategorySelect = { category: true, categoryRef: { select: { name: true } } } as const;

export function notificationCategoryName(n: { category: string | null; categoryRef: { name: string } | null }): string {
  const refName = n.categoryRef?.name?.trim();
  if (refName) return refName;
  const legacy = n.category?.trim();
  return legacy && !AUDIENCE_TYPE_IDS.has(legacy) ? legacy : "General";
}

async function findNotifications(session: CondominoTokenPayload, options: { destacados?: boolean } = {}) {
  const all = await prisma.notification.findMany({
    where: { condominiumId: session.condominiumId },
    orderBy: { sentAt: "desc" },
    select: { id: true, title: true, message: true, pdfUrl: true, imageUrl: true, sentAt: true, validUntil: true, ...notificationCategorySelect },
  });
  // Destacados (experiencias): solo los que tienen imagen o pdf.
  return options.destacados ? all.filter((n) => n.imageUrl || n.pdfUrl) : all;
}

/** Pantalla Comunicados. */
export async function listComunicados(session: CondominoTokenPayload) {
  const comunicados = (await findNotifications(session)).map((n) => ({
    id_notificaciones: n.id,
    nombre: n.title,
    descripcion: n.message,
    pdf: n.pdfUrl || null,
    imagen: n.imageUrl || null,
    fechaPublicar: toIso(n.sentAt),
    fechaVigencia: toIso(n.validUntil),
    tipo_fijo: 3,
    categoria_nombre: notificationCategoryName(n),
  }));
  return { success: true as const, comunicados, total: comunicados.length };
}

export type Comunicado = Awaited<ReturnType<typeof listComunicados>>["comunicados"][number];

/** Experiencias / comunicados destacados (con imagen o PDF). */
export async function listComunicadosDestacados(session: CondominoTokenPayload) {
  const comunicados = (await findNotifications(session, { destacados: true })).map((n) => ({
    id_notificaciones: n.id,
    nombre: n.title,
    descripcion: n.message,
    fechaPublicar: toIso(n.sentAt),
    fechaVigencia: toIso(n.validUntil),
    id_dcat_categorias_notificaciones: null,
    imagen: n.imageUrl || null,
    pdf: n.pdfUrl || null,
  }));
  return { success: true as const, comunicados, total: comunicados.length };
}

export type ComunicadoDestacado = Awaited<ReturnType<typeof listComunicadosDestacados>>["comunicados"][number];

/** Los 5 comunicados más recientes (panel de bienvenida). */
export async function listComunicadosRecientes(session: CondominoTokenPayload) {
  const comunicados = (await findNotifications(session)).slice(0, 5).map((n) => ({
    id_notificaciones: n.id,
    nombre: n.title,
    descripcion: n.message,
    fechaPublicar: toIso(n.sentAt),
    fechaVigencia: toIso(n.validUntil),
    categoria: notificationCategoryName(n),
    imagen: n.imageUrl || null,
    pdf: n.pdfUrl || null,
  }));
  return { success: true as const, comunicados, total: comunicados.length };
}

export type ComunicadoReciente = Awaited<ReturnType<typeof listComunicadosRecientes>>["comunicados"][number];

/** Pantalla Notificaciones, paginada con limit/offset. */
export async function listNotificaciones(session: CondominoTokenPayload, { limit = 20, offset = 0 } = {}) {
  const safeLimit = Math.max(1, Math.floor(limit) || 20);
  const safeOffset = Math.max(0, Math.floor(offset) || 0);
  const all = (await findNotifications(session)).map((n) => ({
    id: n.id,
    titulo: n.title,
    mensaje: n.message,
    fecha: toIso(n.sentAt),
    tipo: "info",
    categoria: notificationCategoryName(n),
    leida: false,
    fechaCreacion: toIso(n.sentAt),
    fechaPublicar: toIso(n.sentAt),
  }));
  const total = all.length;
  return {
    notificaciones: all.slice(safeOffset, safeOffset + safeLimit),
    pagination: {
      total,
      limit: safeLimit,
      offset: safeOffset,
      hasMore: safeOffset + safeLimit < total,
      currentPage: Math.floor(safeOffset / safeLimit) + 1,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

export type NotificacionesPage = Awaited<ReturnType<typeof listNotificaciones>>;

/**
 * Metadatos de la sección Experiencias. La "gaceta" no tiene equivalente en insulae2.0
 * todavía; las experiencias en sí salen de listComunicadosDestacados().
 */
export function getExperienciasMeta() {
  return {
    experiencias: [] as unknown[],
    linkGaceta: null as string | null,
    sintesisAviso: null as string | null,
    tituloGaceta: null as string | null,
  };
}

export type ExperienciasMeta = ReturnType<typeof getExperienciasMeta>;
