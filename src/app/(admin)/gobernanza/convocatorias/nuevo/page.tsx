import { redirect } from "next/navigation";
import { getUserAuthorization, readAdminSession } from "@/shared/application/auth/permissions";
import {
  canAccessAnnouncementRecord,
  resolveConvocatoriasViewAccess,
} from "@/shared/application/auth/granular-view-access";
import { getAnnouncementFormDataUseCase } from "@/modules/announcement/application/get-form-data.use-case";
import { AnnouncementForm } from "./components/announcement-form";

export default async function NewAnnouncementPage() {
  const session = await readAdminSession();
  if (!session) redirect("/login");

  const authorization = await getUserAuthorization();
  const access = resolveConvocatoriasViewAccess(authorization);
  if (!access.canCreateAny) {
    redirect("/acceso-denegado?modulo=Convocatorias");
  }

  const rawFormData = await getAnnouncementFormDataUseCase.execute();
  const typeById = new Map(rawFormData.types.map((t) => [t.id, t]));
  const allowedSubtypes = rawFormData.subtypes.filter((st) => {
    const parentType = typeById.get(st.typeId);
    return canAccessAnnouncementRecord(
      authorization,
      { typeName: parentType?.name, subtypeName: st.name },
      "canCreate",
    ).allowed;
  });
  const allowedTypeIds = new Set(allowedSubtypes.map((st) => st.typeId));
  const allowedTypes = rawFormData.types.filter(
    (t) =>
      allowedTypeIds.has(t.id) ||
      canAccessAnnouncementRecord(authorization, { typeName: t.name }, "canCreate").allowed,
  );

  const formData = {
    ...rawFormData,
    types: allowedTypes,
    subtypes: allowedSubtypes,
  };

  return (
    <div className="animate-in fade-in duration-300">
      <AnnouncementForm initialData={formData} />
    </div>
  );
}
