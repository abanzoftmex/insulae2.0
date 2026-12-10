"use server";
import { getUserAuthorization } from "@/shared/application/auth/permissions";
import { canAccessAnnouncementRecord } from "@/shared/application/auth/granular-view-access";
import { prisma } from "@/shared/infrastructure/db/prisma";
import { revalidatePath } from "next/cache";

export async function createAnnouncementAction(formData: any) {
  try {
    const authorization = await getUserAuthorization();
    if (!authorization || !authorization.isUserActive) {
      return { success: false, error: "Sesión no válida o usuario inactivo." };
    }

    // Resolver tipo/subtipo reales desde base de datos (nunca confiar en etiquetas del cliente)
    const [typeRecord, subtypeRecord] = await Promise.all([
      formData?.typeId
        ? prisma.announcementType.findUnique({
            where: { id: formData.typeId },
            select: { id: true, name: true, isActive: true },
          })
        : Promise.resolve(null),
      formData?.subtypeId
        ? prisma.announcementSubtype.findUnique({
            where: { id: formData.subtypeId },
            select: { id: true, typeId: true, name: true, isActive: true },
          })
        : Promise.resolve(null),
    ]);

    if (!typeRecord || typeRecord.isActive === false) {
      return { success: false, error: "Tipo de convocatoria inválido, inactivo o no encontrado." };
    }
    if (!subtypeRecord || subtypeRecord.isActive === false) {
      return { success: false, error: "Subtipo de convocatoria inválido, inactivo o no encontrado." };
    }
    if (subtypeRecord.typeId !== typeRecord.id) {
      return {
        success: false,
        error: "El subtipo seleccionado no pertenece al tipo de convocatoria indicado.",
      };
    }

    const createAccess = canAccessAnnouncementRecord(
      authorization,
      { typeName: typeRecord.name, subtypeName: subtypeRecord.name },
      "canCreate",
    );
    if (!createAccess.allowed) {
      return {
        success: false,
        error:
          createAccess.deniedReason ??
          `No tienes permiso para crear registros en ${createAccess.target.moduleName ?? "Convocatorias"}.`,
      };
    }

    // 1. Get Condominium
    const condominium = await prisma.condominium.findFirst({
      where: { slug: "valquirico" }
    });

    if (!condominium) throw new Error("Condominium not found");

    // 2. Get Default Status (case-insensitive lookup, fallback to first available, or auto-create)
    let status = await prisma.announcementStatus.findFirst({
      where: { name: { contains: "Pendiente", mode: "insensitive" } }
    });

    if (!status) {
      status = await prisma.announcementStatus.findFirst();
    }

    if (!status) {
      status = await prisma.announcementStatus.create({
        data: {
          name: "Pendiente",
          color: "#6d422a"
        }
      });
    }

    // 3. Create Announcement
    const announcement = await prisma.announcement.create({
      data: {
        condominiumId: condominium.id,
        name: formData.name,
        typeId: formData.typeId,
        subtypeId: formData.subtypeId,
        statusId: status?.id || "",
        comments: formData.comments,
        pdfUrl: formData.pdfUrl,
        conveningPersonId: formData.conveningPersonId,
        conveningPosition: formData.conveningPosition,
        moderatorPersonId: formData.moderatorPersonId,
        moderatorPosition: formData.moderatorPosition,
        
        // Create Dates
        dates: {
          create: formData.dates
            .filter((d: any) => d.date && d.time)
            .map((d: any) => ({
              date: new Date(d.date),
              time: d.time,
              location: d.location,
              callType: d.callType,
            }))
        },

        // Create Agenda Topics
        topics: {
          create: formData.agendaTopics
            .filter((t: any) => t.title)
            .map((t: any, idx: number) => ({
              title: t.title,
              presenterId: t.presenterId,
              durationMinutes: t.durationMinutes,
              actionType: t.actionType,
              order: idx,
            }))
        },

        // Create Invited Positions (from Organigram)
        invitedPositions: {
          create: formData.topicIds.map((posId: string) => ({
            positionId: posId
          }))
        },

        // Create Special Guests
        specialGuests: {
          create: formData.specialGuests
            .filter((g: any) => g.name)
            .map((g: any) => ({
              name: g.name,
              email: g.email
            }))
        }
      }
    });

    revalidatePath("/gobernanza/convocatorias");
    return { success: true, id: announcement.id };
  } catch (error: any) {
    console.error("Error creating announcement:", error);
    return { success: false, error: error.message };
  }
}

export async function updateAnnouncementAction(id: string, formData: any) {
  try {
    const authorization = await getUserAuthorization();
    if (!authorization || !authorization.isUserActive) {
      return { success: false, error: "Sesión no válida o usuario inactivo." };
    }

    // Restricción: El rol Master (no ADMIN) no tiene autorización para editar convocatorias
    if (authorization.capabilities.isMasterUser && !authorization.capabilities.isAdminUser) {
      return {
        success: false,
        error: "El usuario con rol Master no tiene autorización para editar convocatorias."
      };
    }

    // 1. Obtener el registro real persistido desde base de datos antes de autorizar
    const existing = await prisma.announcement.findUnique({
      where: { id },
      select: {
        id: true,
        condominiumId: true,
        typeId: true,
        subtypeId: true,
        type: { select: { id: true, name: true, isActive: true } },
        subtype: { select: { id: true, typeId: true, name: true, isActive: true } },
      },
    });

    if (!existing) {
      return { success: false, error: "No se encontró la convocatoria." };
    }

    if (
      existing.condominiumId &&
      authorization.condominiumId &&
      existing.condominiumId !== authorization.condominiumId
    ) {
      return { success: false, error: "La convocatoria no pertenece al condominio autorizado." };
    }

    if (existing.subtype?.typeId && existing.subtype.typeId !== existing.typeId) {
      return {
        success: false,
        error: "La convocatoria presenta una combinación inconsistente de tipo y subtipo.",
      };
    }

    const sourceAccess = canAccessAnnouncementRecord(
      authorization,
      { typeName: existing.type?.name, subtypeName: existing.subtype?.name },
      "canUpdate",
    );
    if (!sourceAccess.allowed) {
      return {
        success: false,
        error:
          sourceAccess.deniedReason ??
          `No tienes permiso para modificar ${sourceAccess.target.moduleName ?? "Convocatorias"}.`,
      };
    }

    // 2. Si el payload intenta reclasificar tipo/subtipo, validar consistencia padre-subtipo y permiso destino
    const nextTypeId = formData?.typeId ?? existing.typeId;
    const nextSubtypeId = formData?.subtypeId ?? existing.subtypeId;
    if (nextTypeId !== existing.typeId || nextSubtypeId !== existing.subtypeId) {
      const [nextType, nextSubtype] = await Promise.all([
        nextTypeId
          ? prisma.announcementType.findUnique({
              where: { id: nextTypeId },
              select: { id: true, name: true, isActive: true },
            })
          : Promise.resolve(null),
        nextSubtypeId
          ? prisma.announcementSubtype.findUnique({
              where: { id: nextSubtypeId },
              select: { id: true, typeId: true, name: true, isActive: true },
            })
          : Promise.resolve(null),
      ]);

      if (!nextType || nextType.isActive === false) {
        return { success: false, error: "Tipo de convocatoria destino inválido, inactivo o no encontrado." };
      }
      if (!nextSubtype || nextSubtype.isActive === false) {
        return { success: false, error: "Subtipo de convocatoria destino inválido, inactivo o no encontrado." };
      }
      if (nextSubtype.typeId !== nextType.id) {
        return {
          success: false,
          error: "El subtipo destino no pertenece al tipo de convocatoria indicado.",
        };
      }

      const destAccess = canAccessAnnouncementRecord(
        authorization,
        { typeName: nextType.name, subtypeName: nextSubtype.name },
        "canUpdate",
      );
      if (!destAccess.allowed) {
        return {
          success: false,
          error:
            destAccess.deniedReason ??
            `No tienes permiso para modificar ${destAccess.target.moduleName ?? "Convocatorias"}.`,
        };
      }
    }
    await prisma.$transaction(async (tx) => {
      // 1. Delete existing relational dependencies
      await tx.announcementDate.deleteMany({ where: { announcementId: id } });
      await tx.announcementTopic.deleteMany({ where: { announcementId: id } });
      await tx.announcementInvitedPosition.deleteMany({ where: { announcementId: id } });
      await tx.specialGuest.deleteMany({ where: { announcementId: id } });

      // 2. Update parent Announcement and recreate relations
      await tx.announcement.update({
        where: { id },
        data: {
          name: formData.name,
          typeId: formData.typeId,
          subtypeId: formData.subtypeId,
          comments: formData.comments,
          pdfUrl: formData.pdfUrl,
          conveningPersonId: formData.conveningPersonId,
          conveningPosition: formData.conveningPosition,
          moderatorPersonId: formData.moderatorPersonId,
          moderatorPosition: formData.moderatorPosition,

          dates: {
            create: formData.dates
              .filter((d: any) => d.date && d.time)
              .map((d: any) => ({
                date: new Date(d.date),
                time: d.time,
                location: d.location,
                callType: d.callType,
              }))
          },

          topics: {
            create: formData.agendaTopics
              .filter((t: any) => t.title)
              .map((t: any, idx: number) => ({
                title: t.title,
                presenterId: t.presenterId,
                durationMinutes: t.durationMinutes,
                actionType: t.actionType,
                order: idx,
              }))
          },

          invitedPositions: {
            create: formData.topicIds.map((posId: string) => ({
              positionId: posId
            }))
          },

          specialGuests: {
            create: formData.specialGuests
              .filter((g: any) => g.name)
              .map((g: any) => ({
                name: g.name,
                email: g.email
              }))
          }
        }
      });
    });

    revalidatePath("/gobernanza/convocatorias");
    return { success: true, id };
  } catch (error: any) {
    console.error("Error updating announcement:", error);
    return { success: false, error: error.message };
  }
}

