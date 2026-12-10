import { redirect } from "next/navigation";
import { getAnnouncementsUseCase } from "@/modules/announcement/application/announcement.use-cases";
import { getAnnouncementFormDataUseCase } from "@/modules/announcement/application/get-form-data.use-case";
import { AnnouncementsWorkbench } from "./components/announcements-workbench";
import { getCurrentSession } from "@/app/actions/auth";
import { getUserAuthorization } from "@/shared/application/auth/permissions";
import {
  resolveAnnouncementTargetModule,
  resolveConvocatoriasViewAccess,
} from "@/shared/application/auth/granular-view-access";
import { prisma } from "@/shared/infrastructure/db/prisma";

export default async function AnnouncementsPage({
  searchParams,
}: {
  searchParams?: Promise<{ tipo?: string | string[] }>;
}) {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }

  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const authorization = await getUserAuthorization();
  const access = resolveConvocatoriasViewAccess(authorization, resolvedSearchParams?.tipo);
  if (!access.allowed) {
    redirect(`/acceso-denegado?modulo=${encodeURIComponent(access.deniedModuleLabel ?? "Convocatorias")}`);
  }

  const initialTypeTab = access.initialTypeTab;
  // Quien puede crear convocatorias administra el listado completo; el resto ve solo las suyas.
  const canManage = access.canCreateAny;
  // El rol Master no puede editar convocatorias, asambleas ni reuniones: canUpdate es false
  const canEdit = access.canUpdateAny;
  const isResidentView = !canManage;

  const [rawAnnouncements, formData] = await Promise.all([
    getAnnouncementsUseCase.execute(),
    getAnnouncementFormDataUseCase.execute()
  ]);

  let announcements = rawAnnouncements.filter((ann) => {
    const target = resolveAnnouncementTargetModule({
      typeName: ann.type?.name,
      subtypeName: ann.subtype?.name,
    });
    if (target.kind === "asamblea") return access.canReadAsambleas;
    if (target.kind === "reunion_trabajo") return access.canReadReuniones;
    if (target.kind === "convocatoria") return access.canReadGeneral;
    return false;
  });
  if (!canManage) {
    const userAssignments = await prisma.condominiumStructurePositionAssignment.findMany({
      where: { userId: session.userId, isActive: true },
      select: { positionId: true }
    });
    const userPositionIds = userAssignments.map((ua) => ua.positionId);
    const userEmail = session.email ? session.email.toLowerCase() : "";

    announcements = announcements.filter((ann) => {
      const isPositionInvited = (ann.invitedPositions || []).some((ip: any) =>
        userPositionIds.includes(ip.positionId)
      );
      const isSpecialGuest = (ann.specialGuests || []).some(
        (sg: any) => sg.email && sg.email.toLowerCase() === userEmail
      );
      return isPositionInvited || isSpecialGuest;
    });
  }

  return (
    <AnnouncementsWorkbench
      initialAnnouncements={announcements}
      canManage={canManage}
      canEdit={canEdit}
      userDirectory={formData.directory}
      types={formData.types}
      subtypes={formData.subtypes}
      isResidentView={isResidentView}
      initialTypeTab={initialTypeTab}
    />
  );
}
