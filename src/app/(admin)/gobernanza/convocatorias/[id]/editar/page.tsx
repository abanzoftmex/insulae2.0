import { getUserAuthorization, readAdminSession } from "@/shared/application/auth/permissions";
import { canAccessAnnouncementRecord } from "@/shared/application/auth/granular-view-access";
import { getAnnouncementFormDataUseCase } from "@/modules/announcement/application/get-form-data.use-case";
import { getAnnouncementByIdUseCase } from "@/modules/announcement/application/announcement.use-cases";
import { AnnouncementForm } from "../../nuevo/components/announcement-form";
import { notFound, redirect } from "next/navigation";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function EditAnnouncementPage({ params }: PageProps) {
  const session = await readAdminSession();
  if (!session) redirect("/login");

  const { id } = await params;

  const announcement = await getAnnouncementByIdUseCase.execute(id);
  if (!announcement) notFound();

  const authorization = await getUserAuthorization();
  const editAccess = canAccessAnnouncementRecord(
    authorization,
    { typeName: announcement.type?.name, subtypeName: announcement.subtype?.name },
    "canUpdate",
  );
  if (!editAccess.allowed) {
    redirect(`/acceso-denegado?modulo=${encodeURIComponent(editAccess.target.moduleName ?? "Convocatorias")}`);
  }

  const formData = await getAnnouncementFormDataUseCase.execute();

  return (
    <div className="animate-in fade-in duration-300">
      <AnnouncementForm initialData={formData} announcement={announcement} />
    </div>
  );
}
