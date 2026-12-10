import { Prisma } from "@prisma/client";
import { prisma } from "@/shared/infrastructure/db/prisma";
import {
  DEFAULT_AUTH_ROLES,
  DEFAULT_USAGE_TYPES,
  type CommonAreaCatalogDTO,
  type CommonAreaRequestDTO,
  type CommonAreaRequestStatus,
  type CommonAreasAdminDashboardData,
  type CreateResidentCommonAreaRequestInput,
  type PrivateAreaOptionDTO,
  type ResidentCommonAreasPortalData,
  type SaveAdminCommonAreaRequestInput,
  type SaveCommonAreaCatalogInput,
} from "../domain/common-areas";
import {
  doTimeRangesOverlap,
  evaluateCapacityControl,
  evaluateConflictControl,
  evaluateDateControl,
  evaluateScheduleControl,
  isValidIsoDateOnly,
  parseIsoDateOnlyToUtc,
  parseTimeToMinutes,
  toIsoDateOnly,
} from "../domain/common-area-rules";

export class CommonAreaError extends Error {
  constructor(
    message: string,
    public readonly code = "COMMON_AREA_ERROR",
  ) {
    super(message);
    this.name = "CommonAreaError";
  }
}

function getTodayMexicoIsoDate(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function sortPrivateAreasNaturally(
  areas: Array<{ id: string; code: string | null; name: string }>,
): PrivateAreaOptionDTO[] {
  return [...areas]
    .sort((a, b) => {
      const keyA = (a.code || a.name || "").trim();
      const keyB = (b.code || b.name || "").trim();
      return keyA.localeCompare(keyB, "es-MX", { numeric: true, sensitivity: "base" });
    })
    .map((a) => ({
      id: a.id,
      code: a.code,
      name: a.name,
      label: a.code && a.code.trim() !== a.name.trim() ? `${a.code.trim()} · ${a.name.trim()}` : a.name.trim(),
    }));
}

async function nextCommonAreaFolio(
  tx: Prisma.TransactionClient,
  condominiumId: string,
): Promise<string> {
  const seq = await tx.commonAreaFolioSequence.upsert({
    where: { condominiumId },
    create: { condominiumId, lastNumber: 1 },
    update: { lastNumber: { increment: 1 } },
    select: { lastNumber: true },
  });
  return `SOL-${String(seq.lastNumber).padStart(5, "0")}`;
}

export async function ensureDefaultCommonAreaCatalogs(
  condominiumId: string,
): Promise<void> {
  const [rolesCount, typesCount] = await Promise.all([
    prisma.commonAreaAuthRole.count({ where: { condominiumId } }),
    prisma.commonAreaUsageType.count({ where: { condominiumId } }),
  ]);

  if (rolesCount === 0) {
    await prisma.commonAreaAuthRole.createMany({
      data: DEFAULT_AUTH_ROLES.map((name, idx) => ({
        condominiumId,
        name,
        sortOrder: idx + 1,
        isActive: true,
      })),
      skipDuplicates: true,
    });
  }

  if (typesCount === 0) {
    await prisma.commonAreaUsageType.createMany({
      data: DEFAULT_USAGE_TYPES.map((name, idx) => ({
        condominiumId,
        name,
        sortOrder: idx + 1,
        isActive: true,
      })),
      skipDuplicates: true,
    });
  }
}

export async function getCommonAreasAdminDashboard(
  condominiumId: string,
  condominiumName: string,
): Promise<CommonAreasAdminDashboardData> {
  await ensureDefaultCommonAreaCatalogs(condominiumId);

  const [commonAreasRaw, authRolesRaw, usageTypesRaw, privateAreasRaw, requestsRaw] =
    await Promise.all([
      prisma.commonAreaCatalog.findMany({
        where: { condominiumId },
        orderBy: [{ locationName: "asc" }, { name: "asc" }],
        include: { defaultAuthRole: { select: { id: true, name: true } } },
      }),
      prisma.commonAreaAuthRole.findMany({
        where: { condominiumId },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      }),
      prisma.commonAreaUsageType.findMany({
        where: { condominiumId },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      }),
      prisma.privateArea.findMany({
        where: { condominiumId, isActive: true },
        select: { id: true, code: true, name: true },
      }),
      prisma.commonAreaRequest.findMany({
        where: { condominiumId },
        orderBy: [{ usageDate: "desc" }, { startTime: "asc" }, { createdAt: "desc" }],
        include: {
          commonArea: {
            select: {
              id: true,
              locationName: true,
              name: true,
              maxCapacity: true,
              allowedStartTime: true,
              allowedEndTime: true,
            },
          },
          usageType: { select: { id: true, name: true } },
          privateArea: { select: { id: true, code: true, name: true } },
          authRole: { select: { id: true, name: true } },
          auditLogs: {
            orderBy: { createdAt: "desc" },
            take: 15,
            select: {
              id: true,
              actorName: true,
              action: true,
              summary: true,
              createdAt: true,
            },
          },
        },
      }),
    ]);

  const commonAreas: CommonAreaCatalogDTO[] = commonAreasRaw.map((a) => ({
    id: a.id,
    locationName: a.locationName,
    name: a.name,
    defaultAuthRoleId: a.defaultAuthRoleId,
    defaultAuthRoleName: a.defaultAuthRole?.name ?? null,
    maxCapacity: a.maxCapacity,
    feeAmount: a.feeAmount !== null ? Number(a.feeAmount) : null,
    depositAmount: a.depositAmount !== null ? Number(a.depositAmount) : null,
    allowedStartTime: a.allowedStartTime,
    allowedEndTime: a.allowedEndTime,
    usageRules: a.usageRules,
    isActive: a.isActive,
  }));

  const peersForConflict = requestsRaw.map((r) => ({
    id: r.id,
    folio: r.folio,
    commonAreaId: r.commonAreaId,
    usageDate: toIsoDateOnly(r.usageDate),
    startTime: r.startTime,
    endTime: r.endTime,
    status: r.status as CommonAreaRequestStatus,
  }));

  const requests: CommonAreaRequestDTO[] = requestsRaw.map((r) => {
    const requestDateIso = toIsoDateOnly(r.requestDate);
    const usageDateIso = toIsoDateOnly(r.usageDate);
    const reviewDateIso = r.reviewDate ? toIsoDateOnly(r.reviewDate) : null;
    const locationName = r.locationSnapshot || r.commonArea.locationName;
    const commonAreaName = r.commonAreaNameSnapshot || r.commonArea.name;
    const privateAreaLabel =
      r.privateAreaSnapshot ||
      (r.privateArea
        ? r.privateArea.code && r.privateArea.code !== r.privateArea.name
          ? `${r.privateArea.code} · ${r.privateArea.name}`
          : r.privateArea.name
        : null);

    return {
      id: r.id,
      folio: r.folio,
      source: r.source,
      commonAreaId: r.commonAreaId,
      locationName,
      commonAreaName,
      usageTypeId: r.usageTypeId,
      usageTypeName: r.usageTypeSnapshot ?? r.usageType?.name ?? null,
      privateAreaId: r.privateAreaId,
      privateAreaLabel,
      requesterUserId: r.requesterUserId,
      requesterName: r.requesterName,
      requesterContact: r.requesterContact,
      requestDate: requestDateIso,
      usageDate: usageDateIso,
      startTime: r.startTime,
      endTime: r.endTime,
      attendeesCount: r.attendeesCount,
      status: r.status,
      authRoleId: r.authRoleId,
      authRoleName: r.authRoleSnapshot ?? r.authRole?.name ?? null,
      reviewDate: reviewDateIso,
      residentNotes: r.residentNotes,
      adminNotes: r.adminNotes,
      costAmount: r.costAmount !== null ? Number(r.costAmount) : null,
      paymentStatus: r.paymentStatus,
      depositAmount: r.depositAmount !== null ? Number(r.depositAmount) : null,
      refundStatus: r.refundStatus,
      maxCapacity: r.commonArea.maxCapacity,
      scheduleControl: evaluateScheduleControl({
        locationName,
        commonAreaName,
        usageDate: usageDateIso,
        startTime: r.startTime,
        endTime: r.endTime,
        status: r.status,
        allowedStartTime: r.commonArea.allowedStartTime,
        allowedEndTime: r.commonArea.allowedEndTime,
      }),
      dateControl: evaluateDateControl({
        requestDate: requestDateIso,
        usageDate: usageDateIso,
        reviewDate: reviewDateIso,
      }),
      conflictControl: evaluateConflictControl(
        {
          id: r.id,
          commonAreaId: r.commonAreaId,
          usageDate: usageDateIso,
          startTime: r.startTime,
          endTime: r.endTime,
          status: r.status,
        },
        peersForConflict,
      ),
      capacityControl: evaluateCapacityControl({
        attendeesCount: r.attendeesCount,
        maxCapacity: r.commonArea.maxCapacity,
      }),
      auditLogs: r.auditLogs.map((l) => ({
        id: l.id,
        actorName: l.actorName,
        action: l.action,
        summary: l.summary,
        createdAt: l.createdAt.toISOString(),
      })),
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  });

  return {
    condominiumId,
    condominiumName,
    commonAreas,
    authRoles: authRolesRaw.map((r) => ({
      id: r.id,
      name: r.name,
      isActive: r.isActive,
      sortOrder: r.sortOrder,
    })),
    usageTypes: usageTypesRaw.map((t) => ({
      id: t.id,
      name: t.name,
      isActive: t.isActive,
      sortOrder: t.sortOrder,
    })),
    privateAreas: sortPrivateAreasNaturally(privateAreasRaw),
    requests,
  };
}

export async function saveCommonAreaCatalog(
  condominiumId: string,
  input: SaveCommonAreaCatalogInput,
): Promise<{ id: string }> {
  const locationName = input.locationName.trim();
  const name = input.name.trim();
  if (!locationName) {
    throw new CommonAreaError("El condominio / ubicación es obligatorio.");
  }
  if (!name) {
    throw new CommonAreaError("El nombre del área común es obligatorio.");
  }

  if (
    input.maxCapacity !== undefined &&
    input.maxCapacity !== null &&
    (!Number.isInteger(input.maxCapacity) || input.maxCapacity <= 0)
  ) {
    throw new CommonAreaError("El aforo máximo debe ser un número entero mayor a 0.");
  }
  if (
    input.feeAmount !== undefined &&
    input.feeAmount !== null &&
    (!Number.isFinite(input.feeAmount) || input.feeAmount < 0)
  ) {
    throw new CommonAreaError("El costo / cuota debe ser mayor o igual a 0.");
  }
  if (
    input.depositAmount !== undefined &&
    input.depositAmount !== null &&
    (!Number.isFinite(input.depositAmount) || input.depositAmount < 0)
  ) {
    throw new CommonAreaError("El depósito debe ser mayor o igual a 0.");
  }

  const allowedStartTime = input.allowedStartTime?.trim() || null;
  const allowedEndTime = input.allowedEndTime?.trim() || null;
  if (allowedStartTime || allowedEndTime) {
    const s = parseTimeToMinutes(allowedStartTime);
    const e = parseTimeToMinutes(allowedEndTime);
    if (s === null || e === null || e <= s) {
      throw new CommonAreaError(
        "El horario permitido debe tener hora de inicio y fin válidas (fin posterior al inicio).",
      );
    }
  }

  const defaultAuthRoleId = input.defaultAuthRoleId?.trim() || null;
  if (defaultAuthRoleId) {
    const role = await prisma.commonAreaAuthRole.findFirst({
      where: { id: defaultAuthRoleId, condominiumId },
      select: { id: true },
    });
    if (!role) {
      throw new CommonAreaError("El rol de autorización seleccionado no pertenece a este condominio.");
    }
  }

  const duplicateCatalog = await prisma.commonAreaCatalog.findFirst({
    where: {
      condominiumId,
      locationName: { equals: locationName, mode: "insensitive" },
      name: { equals: name, mode: "insensitive" },
      ...(input.id ? { id: { not: input.id } } : {}),
    },
    select: { id: true },
  });
  if (duplicateCatalog) {
    throw new CommonAreaError(
      `Ya existe el área común «${name}» registrada en «${locationName}».`,
      "DUPLICATE_AREA",
    );
  }

  const data = {
    locationName,
    name,
    defaultAuthRoleId,
    maxCapacity: input.maxCapacity ?? null,
    feeAmount: input.feeAmount ?? null,
    depositAmount: input.depositAmount ?? null,
    allowedStartTime,
    allowedEndTime,
    usageRules: input.usageRules?.trim() || null,
    isActive: input.isActive ?? true,
  };

  try {
    if (input.id) {
      const existing = await prisma.commonAreaCatalog.findFirst({
        where: { id: input.id, condominiumId },
        select: { id: true },
      });
      if (!existing) {
        throw new CommonAreaError("El área común que intentas editar no existe.");
      }
      const updated = await prisma.commonAreaCatalog.update({
        where: { id: existing.id },
        data,
        select: { id: true },
      });
      return updated;
    }

    return await prisma.commonAreaCatalog.create({
      data: { condominiumId, ...data },
      select: { id: true },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new CommonAreaError(
        `Ya existe el área común «${name}» registrada en «${locationName}».`,
        "DUPLICATE_AREA",
      );
    }
    throw error;
  }
}

export async function toggleCommonAreaCatalogActive(
  condominiumId: string,
  id: string,
  isActive: boolean,
): Promise<void> {
  const existing = await prisma.commonAreaCatalog.findFirst({
    where: { id, condominiumId },
    select: { id: true },
  });
  if (!existing) throw new CommonAreaError("Área común no encontrada.");
  await prisma.commonAreaCatalog.update({
    where: { id: existing.id },
    data: { isActive },
  });
}

export async function createCommonAreaAuthRole(
  condominiumId: string,
  nameInput: string,
): Promise<{ id: string }> {
  const name = nameInput.trim();
  if (!name) throw new CommonAreaError("El nombre del rol de autorización es obligatorio.");
  try {
    const maxOrder = await prisma.commonAreaAuthRole.aggregate({
      where: { condominiumId },
      _max: { sortOrder: true },
    });
    return await prisma.commonAreaAuthRole.create({
      data: {
        condominiumId,
        name,
        sortOrder: (maxOrder._max.sortOrder ?? 0) + 1,
        isActive: true,
      },
      select: { id: true },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new CommonAreaError(`Ya existe el rol de autorización «${name}».`);
    }
    throw error;
  }
}

export async function toggleCommonAreaAuthRole(
  condominiumId: string,
  id: string,
  isActive: boolean,
): Promise<void> {
  const existing = await prisma.commonAreaAuthRole.findFirst({
    where: { id, condominiumId },
    select: { id: true },
  });
  if (!existing) throw new CommonAreaError("Rol de autorización no encontrado.");
  await prisma.commonAreaAuthRole.update({
    where: { id: existing.id },
    data: { isActive },
  });
}

export async function createCommonAreaUsageType(
  condominiumId: string,
  nameInput: string,
): Promise<{ id: string }> {
  const name = nameInput.trim();
  if (!name) throw new CommonAreaError("El nombre del tipo de uso es obligatorio.");
  try {
    const maxOrder = await prisma.commonAreaUsageType.aggregate({
      where: { condominiumId },
      _max: { sortOrder: true },
    });
    return await prisma.commonAreaUsageType.create({
      data: {
        condominiumId,
        name,
        sortOrder: (maxOrder._max.sortOrder ?? 0) + 1,
        isActive: true,
      },
      select: { id: true },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new CommonAreaError(`Ya existe el tipo de uso «${name}».`);
    }
    throw error;
  }
}

export async function toggleCommonAreaUsageType(
  condominiumId: string,
  id: string,
  isActive: boolean,
): Promise<void> {
  const existing = await prisma.commonAreaUsageType.findFirst({
    where: { id, condominiumId },
    select: { id: true },
  });
  if (!existing) throw new CommonAreaError("Tipo de uso no encontrado.");
  await prisma.commonAreaUsageType.update({
    where: { id: existing.id },
    data: { isActive },
  });
}

async function assertNoApprovalConflictInTx(
  tx: Prisma.TransactionClient,
  params: {
    condominiumId: string;
    commonAreaId: string;
    usageDate: Date;
    startTime: string;
    endTime: string;
    excludeRequestId?: string;
  },
): Promise<{ pendingConflictWarning: string | null }> {
  // Bloqueo a nivel de fila sobre el área común para impedir aprobaciones simultáneas incompatibles
  await tx.$executeRaw(
    Prisma.sql`SELECT id FROM "CommonAreaCatalog" WHERE id = ${params.commonAreaId} AND "condominiumId" = ${params.condominiumId} FOR UPDATE`,
  );

  const sameDay = await tx.commonAreaRequest.findMany({
    where: {
      condominiumId: params.condominiumId,
      commonAreaId: params.commonAreaId,
      usageDate: params.usageDate,
      status: { in: ["PENDIENTE", "APROBADA"] },
      ...(params.excludeRequestId ? { id: { not: params.excludeRequestId } } : {}),
    },
    select: { id: true, folio: true, startTime: true, endTime: true, status: true },
  });

  const overlapping = sameDay.filter((other) =>
    doTimeRangesOverlap(params.startTime, params.endTime, other.startTime, other.endTime),
  );

  const approvedConflicts = overlapping.filter((c) => c.status === "APROBADA");
  if (approvedConflicts.length > 0) {
    const folios = approvedConflicts
      .map((c) => `${c.folio} (${c.startTime}-${c.endTime})`)
      .join(", ");
    throw new CommonAreaError(
      `No se puede aprobar porque ya existe una reserva APROBADA en el mismo horario: ${folios}.`,
      "RESERVATION_CONFLICT",
    );
  }

  const pendingConflicts = overlapping.filter((c) => c.status === "PENDIENTE");
  if (pendingConflicts.length > 0) {
    const folios = pendingConflicts
      .map((c) => `${c.folio} (${c.startTime}-${c.endTime})`)
      .join(", ");
    return {
      pendingConflictWarning: `Advertencia: existen solicitudes PENDIENTES en el mismo horario (${folios}). Recuerda revisarlas o rechazarlas.`,
    };
  }

  return { pendingConflictWarning: null };
}

export async function createAdminCommonAreaRequest(
  condominiumId: string,
  input: SaveAdminCommonAreaRequestInput,
  actor: { userId: string | null; name: string },
): Promise<{ id: string; folio: string; pendingConflictWarning: string | null }> {
  const requesterName = input.requesterName.trim();
  if (!requesterName) {
    throw new CommonAreaError("El nombre del solicitante es obligatorio.");
  }
  if (!isValidIsoDateOnly(input.requestDate) || !isValidIsoDateOnly(input.usageDate)) {
    throw new CommonAreaError("La fecha de solicitud y la fecha de uso son obligatorias.");
  }
  const startMin = parseTimeToMinutes(input.startTime);
  const endMin = parseTimeToMinutes(input.endTime);
  if (startMin === null || endMin === null || endMin <= startMin) {
    throw new CommonAreaError(
      "Horario inválido: la hora de fin debe ser posterior a la hora de inicio en el mismo día.",
    );
  }

  return prisma.$transaction(async (tx) => {
    const area = await tx.commonAreaCatalog.findFirst({
      where: { id: input.commonAreaId, condominiumId },
      select: { id: true, locationName: true, name: true, isActive: true },
    });
    if (!area) {
      throw new CommonAreaError("El área común seleccionada no pertenece a este condominio.");
    }

    const usageType = input.usageTypeId
      ? await tx.commonAreaUsageType.findFirst({
          where: { id: input.usageTypeId, condominiumId },
          select: { id: true, name: true },
        })
      : null;

    const privateArea = input.privateAreaId
      ? await tx.privateArea.findFirst({
          where: { id: input.privateAreaId, condominiumId },
          select: { id: true, code: true, name: true },
        })
      : null;

    const authRole = input.authRoleId
      ? await tx.commonAreaAuthRole.findFirst({
          where: { id: input.authRoleId, condominiumId },
          select: { id: true, name: true },
        })
      : null;

    const usageDateUtc = parseIsoDateOnlyToUtc(input.usageDate);
    const requestDateUtc = parseIsoDateOnlyToUtc(input.requestDate);
    const reviewDateUtc =
      input.reviewDate && isValidIsoDateOnly(input.reviewDate)
        ? parseIsoDateOnlyToUtc(input.reviewDate)
        : null;

    let pendingConflictWarning: string | null = null;
    if (input.status === "APROBADA") {
      const check = await assertNoApprovalConflictInTx(tx, {
        condominiumId,
        commonAreaId: area.id,
        usageDate: usageDateUtc,
        startTime: input.startTime.trim(),
        endTime: input.endTime.trim(),
      });
      pendingConflictWarning = check.pendingConflictWarning;
    }

    const folio = await nextCommonAreaFolio(tx, condominiumId);
    const privateAreaSnapshot = privateArea
      ? privateArea.code && privateArea.code !== privateArea.name
        ? `${privateArea.code} · ${privateArea.name}`
        : privateArea.name
      : null;

    const created = await tx.commonAreaRequest.create({
      data: {
        condominiumId,
        folio,
        source: "ADMIN",
        commonAreaId: area.id,
        locationSnapshot: area.locationName,
        commonAreaNameSnapshot: area.name,
        usageTypeId: usageType?.id ?? null,
        usageTypeSnapshot: usageType?.name ?? null,
        privateAreaId: privateArea?.id ?? null,
        privateAreaSnapshot,
        requesterName,
        requesterContact: input.requesterContact?.trim() || null,
        requestDate: requestDateUtc,
        usageDate: usageDateUtc,
        startTime: input.startTime.trim(),
        endTime: input.endTime.trim(),
        attendeesCount: input.attendeesCount ?? null,
        status: input.status,
        authRoleId: authRole?.id ?? null,
        authRoleSnapshot: authRole?.name ?? null,
        reviewDate: reviewDateUtc,
        adminNotes: input.adminNotes?.trim() || null,
        costAmount: input.costAmount ?? null,
        paymentStatus: input.paymentStatus,
        depositAmount: input.depositAmount ?? null,
        refundStatus: input.refundStatus,
        createdByUserId: actor.userId,
        updatedByUserId: actor.userId,
        reviewedByUserId: input.status !== "PENDIENTE" ? actor.userId : null,
      },
      select: { id: true, folio: true },
    });

    await tx.commonAreaRequestAuditLog.create({
      data: {
        requestId: created.id,
        actorUserId: actor.userId,
        actorName: actor.name,
        action: "CREATED_ADMIN",
        summary: pendingConflictWarning
          ? `Solicitud ${folio} creada manualmente con estado ${input.status}. ${pendingConflictWarning}`
          : `Solicitud ${folio} creada manualmente con estado ${input.status}.`,
      },
    });

    return { ...created, pendingConflictWarning };
  });
}

export async function updateAdminCommonAreaRequest(
  condominiumId: string,
  requestId: string,
  input: SaveAdminCommonAreaRequestInput,
  actor: { userId: string | null; name: string },
): Promise<{ id: string; folio: string; pendingConflictWarning: string | null }> {
  const requesterName = input.requesterName.trim();
  if (!requesterName) {
    throw new CommonAreaError("El nombre del solicitante es obligatorio.");
  }
  if (!isValidIsoDateOnly(input.requestDate) || !isValidIsoDateOnly(input.usageDate)) {
    throw new CommonAreaError("La fecha de solicitud y la fecha de uso son obligatorias.");
  }
  const startMin = parseTimeToMinutes(input.startTime);
  const endMin = parseTimeToMinutes(input.endTime);
  if (startMin === null || endMin === null || endMin <= startMin) {
    throw new CommonAreaError(
      "Horario inválido: la hora de fin debe ser posterior a la hora de inicio en el mismo día.",
    );
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.commonAreaRequest.findFirst({
      where: { id: requestId, condominiumId },
      select: {
        id: true,
        folio: true,
        status: true,
        paymentStatus: true,
        refundStatus: true,
        commonAreaId: true,
        usageDate: true,
        startTime: true,
        endTime: true,
      },
    });
    if (!existing) {
      throw new CommonAreaError("Solicitud no encontrada.");
    }

    const area = await tx.commonAreaCatalog.findFirst({
      where: { id: input.commonAreaId, condominiumId },
      select: { id: true, locationName: true, name: true },
    });
    if (!area) {
      throw new CommonAreaError("El área común seleccionada no pertenece a este condominio.");
    }

    const usageType = input.usageTypeId
      ? await tx.commonAreaUsageType.findFirst({
          where: { id: input.usageTypeId, condominiumId },
          select: { id: true, name: true },
        })
      : null;

    const privateArea = input.privateAreaId
      ? await tx.privateArea.findFirst({
          where: { id: input.privateAreaId, condominiumId },
          select: { id: true, code: true, name: true },
        })
      : null;

    const authRole = input.authRoleId
      ? await tx.commonAreaAuthRole.findFirst({
          where: { id: input.authRoleId, condominiumId },
          select: { id: true, name: true },
        })
      : null;

    const usageDateUtc = parseIsoDateOnlyToUtc(input.usageDate);
    const requestDateUtc = parseIsoDateOnlyToUtc(input.requestDate);
    const reviewDateUtc =
      input.reviewDate && isValidIsoDateOnly(input.reviewDate)
        ? parseIsoDateOnlyToUtc(input.reviewDate)
        : input.status !== "PENDIENTE" && existing.status === "PENDIENTE"
          ? parseIsoDateOnlyToUtc(getTodayMexicoIsoDate())
          : null;

    let pendingConflictWarning: string | null = null;
    if (input.status === "APROBADA") {
      const check = await assertNoApprovalConflictInTx(tx, {
        condominiumId,
        commonAreaId: area.id,
        usageDate: usageDateUtc,
        startTime: input.startTime.trim(),
        endTime: input.endTime.trim(),
        excludeRequestId: existing.id,
      });
      pendingConflictWarning = check.pendingConflictWarning;
    }

    const privateAreaSnapshot = privateArea
      ? privateArea.code && privateArea.code !== privateArea.name
        ? `${privateArea.code} · ${privateArea.name}`
        : privateArea.name
      : null;

    await tx.commonAreaRequest.update({
      where: { id: existing.id },
      data: {
        commonAreaId: area.id,
        locationSnapshot: area.locationName,
        commonAreaNameSnapshot: area.name,
        usageTypeId: usageType?.id ?? null,
        usageTypeSnapshot: usageType?.name ?? null,
        privateAreaId: privateArea?.id ?? null,
        privateAreaSnapshot,
        requesterName,
        requesterContact: input.requesterContact?.trim() || null,
        requestDate: requestDateUtc,
        usageDate: usageDateUtc,
        startTime: input.startTime.trim(),
        endTime: input.endTime.trim(),
        attendeesCount: input.attendeesCount ?? null,
        status: input.status,
        authRoleId: authRole?.id ?? null,
        authRoleSnapshot: authRole?.name ?? null,
        reviewDate: reviewDateUtc,
        adminNotes: input.adminNotes?.trim() || null,
        costAmount: input.costAmount ?? null,
        paymentStatus: input.paymentStatus,
        depositAmount: input.depositAmount ?? null,
        refundStatus: input.refundStatus,
        updatedByUserId: actor.userId,
        ...(existing.status !== input.status ? { reviewedByUserId: actor.userId } : {}),
      },
    });

    const changeNotes: string[] = [];
    if (existing.status !== input.status) {
      changeNotes.push(`Estado: ${existing.status} → ${input.status}`);
    }
    if (existing.paymentStatus !== input.paymentStatus) {
      changeNotes.push(`Pago: ${existing.paymentStatus} → ${input.paymentStatus}`);
    }
    if (existing.refundStatus !== input.refundStatus) {
      changeNotes.push(`Devolución: ${existing.refundStatus} → ${input.refundStatus}`);
    }
    if (
      toIsoDateOnly(existing.usageDate) !== input.usageDate ||
      existing.startTime !== input.startTime.trim() ||
      existing.endTime !== input.endTime.trim()
    ) {
      changeNotes.push(
        `Horario: ${input.usageDate} ${input.startTime.trim()}-${input.endTime.trim()}`,
      );
    }

    if (pendingConflictWarning) {
      changeNotes.push(pendingConflictWarning);
    }

    await tx.commonAreaRequestAuditLog.create({
      data: {
        requestId: existing.id,
        actorUserId: actor.userId,
        actorName: actor.name,
        action: existing.status !== input.status ? `STATUS_${input.status}` : "UPDATED",
        summary:
          changeNotes.length > 0
            ? changeNotes.join(" · ")
            : "Actualización de datos administrativos de la solicitud.",
      },
    });

    return { id: existing.id, folio: existing.folio, pendingConflictWarning };
  });
}

async function resolveResidentPrivateAreas(
  condominiumId: string,
  userId: string,
): Promise<{
  user: {
    id: string;
    fullName: string;
    contact: string;
  };
  privateAreas: PrivateAreaOptionDTO[];
}> {
  const user = await prisma.user.findFirst({
    where: { id: userId, condominiumId, isActive: true },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      lastNamePaterno: true,
      lastNameMaterno: true,
      businessName: true,
      commercialName: true,
      email: true,
      personalEmail: true,
      phone: true,
      personalPhone: true,
      assignments: {
        where: { isActive: true, privateArea: { isActive: true, condominiumId } },
        select: { privateArea: { select: { id: true, code: true, name: true } } },
      },
      rentalsAsAdministrativeContact: {
        where: { privateArea: { isActive: true, condominiumId } },
        select: { privateArea: { select: { id: true, code: true, name: true } } },
      },
      rentalsAsOperativeContact: {
        where: { privateArea: { isActive: true, condominiumId } },
        select: { privateArea: { select: { id: true, code: true, name: true } } },
      },
    },
  });

  if (!user) {
    throw new CommonAreaError("Usuario no encontrado o inactivo en el condominio.", "UNAUTHORIZED");
  }

  const parts = [user.firstName, user.lastNamePaterno || user.lastName, user.lastNameMaterno]
    .map((p) => (p ?? "").trim())
    .filter(Boolean);
  const fullName =
    parts.join(" ") || user.commercialName?.trim() || user.businessName?.trim() || "Residente";

  const phone = (user.personalPhone || user.phone || "").trim();
  const email = (user.personalEmail || user.email || "").trim();
  const contact = phone || (email.includes("@") ? email : "");

  const uniqueMap = new Map<string, { id: string; code: string | null; name: string }>();
  for (const a of user.assignments) uniqueMap.set(a.privateArea.id, a.privateArea);
  for (const r of user.rentalsAsAdministrativeContact) {
    uniqueMap.set(r.privateArea.id, r.privateArea);
  }
  for (const r of user.rentalsAsOperativeContact) {
    uniqueMap.set(r.privateArea.id, r.privateArea);
  }

  return {
    user: { id: user.id, fullName, contact },
    privateAreas: sortPrivateAreasNaturally(Array.from(uniqueMap.values())),
  };
}

export async function getResidentCommonAreasPortalData(
  condominiumId: string,
  userId: string,
): Promise<ResidentCommonAreasPortalData> {
  await ensureDefaultCommonAreaCatalogs(condominiumId);

  const [condo, residentInfo, areasRaw, usageTypesRaw, myRequestsRaw, approvedRaw] =
    await Promise.all([
      prisma.condominium.findUnique({
        where: { id: condominiumId },
        select: { name: true },
      }),
      resolveResidentPrivateAreas(condominiumId, userId),
      prisma.commonAreaCatalog.findMany({
        where: { condominiumId, isActive: true },
        orderBy: [{ locationName: "asc" }, { name: "asc" }],
      }),
      prisma.commonAreaUsageType.findMany({
        where: { condominiumId, isActive: true },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      }),
      prisma.commonAreaRequest.findMany({
        where: { condominiumId, requesterUserId: userId },
        orderBy: [{ usageDate: "desc" }, { createdAt: "desc" }],
        take: 100,
        select: {
          id: true,
          folio: true,
          locationSnapshot: true,
          commonAreaNameSnapshot: true,
          usageTypeSnapshot: true,
          privateAreaSnapshot: true,
          requestDate: true,
          usageDate: true,
          startTime: true,
          endTime: true,
          attendeesCount: true,
          status: true,
          residentNotes: true,
          createdAt: true,
        },
      }),
      // Privacidad: para residentes el calendario muestra exclusivamente reservas APROBADAS sin datos privados/financieros
      prisma.commonAreaRequest.findMany({
        where: { condominiumId, status: "APROBADA" },
        orderBy: [{ usageDate: "asc" }, { startTime: "asc" }],
        select: {
          id: true,
          commonAreaId: true,
          locationSnapshot: true,
          commonAreaNameSnapshot: true,
          usageDate: true,
          startTime: true,
          endTime: true,
          usageTypeSnapshot: true,
        },
      }),
    ]);

  return {
    condominiumName: condo?.name ?? "Condominio",
    requesterDefaultName: residentInfo.user.fullName,
    requesterDefaultContact: residentInfo.user.contact,
    commonAreas: areasRaw.map((a) => ({
      id: a.id,
      locationName: a.locationName,
      name: a.name,
      maxCapacity: a.maxCapacity,
      feeAmount: a.feeAmount !== null ? Number(a.feeAmount) : null,
      depositAmount: a.depositAmount !== null ? Number(a.depositAmount) : null,
      allowedStartTime: a.allowedStartTime,
      allowedEndTime: a.allowedEndTime,
      usageRules: a.usageRules,
    })),
    usageTypes: usageTypesRaw.map((t) => ({
      id: t.id,
      name: t.name,
      isActive: t.isActive,
      sortOrder: t.sortOrder,
    })),
    privateAreas: residentInfo.privateAreas,
    myRequests: myRequestsRaw.map((r) => ({
      id: r.id,
      folio: r.folio,
      locationName: r.locationSnapshot,
      commonAreaName: r.commonAreaNameSnapshot,
      usageTypeName: r.usageTypeSnapshot,
      privateAreaLabel: r.privateAreaSnapshot,
      requestDate: toIsoDateOnly(r.requestDate),
      usageDate: toIsoDateOnly(r.usageDate),
      startTime: r.startTime,
      endTime: r.endTime,
      attendeesCount: r.attendeesCount,
      status: r.status,
      residentNotes: r.residentNotes,
      createdAt: r.createdAt.toISOString(),
    })),
    approvedCalendar: approvedRaw.map((e) => ({
      id: e.id,
      commonAreaId: e.commonAreaId,
      locationName: e.locationSnapshot,
      commonAreaName: e.commonAreaNameSnapshot,
      usageDate: toIsoDateOnly(e.usageDate),
      startTime: e.startTime,
      endTime: e.endTime,
      usageTypeName: e.usageTypeSnapshot,
      status: "APROBADA",
    })),
  };
}

export async function createResidentCommonAreaRequest(
  condominiumId: string,
  userId: string,
  input: CreateResidentCommonAreaRequestInput,
): Promise<{ id: string; folio: string; duplicatePrevented: boolean }> {
  const todayIso = getTodayMexicoIsoDate();
  if (!isValidIsoDateOnly(input.usageDate)) {
    throw new CommonAreaError("Selecciona una fecha de uso válida.");
  }
  if (input.usageDate.trim() < todayIso) {
    throw new CommonAreaError("La fecha de uso no puede ser anterior a hoy.");
  }
  const startMin = parseTimeToMinutes(input.startTime);
  const endMin = parseTimeToMinutes(input.endTime);
  if (startMin === null || endMin === null || endMin <= startMin) {
    throw new CommonAreaError(
      "La hora de fin debe ser posterior a la hora de inicio en el mismo día.",
    );
  }
  if (
    input.attendeesCount !== undefined &&
    input.attendeesCount !== null &&
    (!Number.isInteger(input.attendeesCount) || input.attendeesCount <= 0)
  ) {
    throw new CommonAreaError("El número de asistentes debe ser mayor a 0.");
  }

  const residentInfo = await resolveResidentPrivateAreas(condominiumId, userId);

  let selectedPrivateArea: PrivateAreaOptionDTO | null = null;
  if (input.privateAreaId?.trim()) {
    const match = residentInfo.privateAreas.find((p) => p.id === input.privateAreaId!.trim());
    if (!match) {
      throw new CommonAreaError(
        "El área privativa seleccionada no está asociada a tu cuenta.",
        "FORBIDDEN_PRIVATE_AREA",
      );
    }
    selectedPrivateArea = match;
  } else if (residentInfo.privateAreas.length === 1) {
    selectedPrivateArea = residentInfo.privateAreas[0];
  } else if (residentInfo.privateAreas.length > 1) {
    throw new CommonAreaError("Selecciona el área privativa correspondiente a tu solicitud.");
  }

  const idempotencyKey = input.idempotencyKey?.trim().slice(0, 120) || null;

  try {
    return await prisma.$transaction(async (tx) => {
    if (idempotencyKey) {
      const existingByKey = await tx.commonAreaRequest.findUnique({
        where: { condominiumId_idempotencyKey: { condominiumId, idempotencyKey } },
        select: { id: true, folio: true },
      });
      if (existingByKey) {
        return { ...existingByKey, duplicatePrevented: true };
      }
    }

    const area = await tx.commonAreaCatalog.findFirst({
      where: { id: input.commonAreaId, condominiumId, isActive: true },
      select: {
        id: true,
        locationName: true,
        name: true,
        maxCapacity: true,
        allowedStartTime: true,
        allowedEndTime: true,
      },
    });
    if (!area) {
      throw new CommonAreaError("El área común seleccionada no está disponible en tu condominio.");
    }

    if (
      area.maxCapacity !== null &&
      input.attendeesCount !== undefined &&
      input.attendeesCount !== null &&
      input.attendeesCount > area.maxCapacity
    ) {
      throw new CommonAreaError(
        `El número de asistentes (${input.attendeesCount}) excede el aforo máximo configurado (${area.maxCapacity}).`,
      );
    }

    const allowedStart = parseTimeToMinutes(area.allowedStartTime);
    const allowedEnd = parseTimeToMinutes(area.allowedEndTime);
    if (
      allowedStart !== null &&
      allowedEnd !== null &&
      allowedEnd > allowedStart &&
      (startMin < allowedStart || endMin > allowedEnd)
    ) {
      throw new CommonAreaError(
        `El horario solicitado está fuera del horario permitido para ${area.name} (${area.allowedStartTime} - ${area.allowedEndTime}).`,
      );
    }

    const usageDateUtc = parseIsoDateOnlyToUtc(input.usageDate);

    // Prevenir cruce contra reservas ya APROBADAS en el mismo horario
    const approvedSameDay = await tx.commonAreaRequest.findMany({
      where: {
        condominiumId,
        commonAreaId: area.id,
        usageDate: usageDateUtc,
        status: "APROBADA",
      },
      select: { startTime: true, endTime: true },
    });
    const hasApprovedConflict = approvedSameDay.some((other) =>
      doTimeRangesOverlap(input.startTime.trim(), input.endTime.trim(), other.startTime, other.endTime),
    );
    if (hasApprovedConflict) {
      throw new CommonAreaError(
        "El horario seleccionado ya cuenta con una reserva aprobada. Por favor elige otro horario.",
        "RESERVATION_CONFLICT",
      );
    }

    const usageType = input.usageTypeId
      ? await tx.commonAreaUsageType.findFirst({
          where: { id: input.usageTypeId, condominiumId, isActive: true },
          select: { id: true, name: true },
        })
      : null;

    const folio = await nextCommonAreaFolio(tx, condominiumId);
    const requesterName = input.requesterName?.trim() || residentInfo.user.fullName;
    const requesterContact = input.requesterContact?.trim() || residentInfo.user.contact || null;

    const created = await tx.commonAreaRequest.create({
      data: {
        condominiumId,
        folio,
        source: "MINISITIO",
        idempotencyKey,
        commonAreaId: area.id,
        locationSnapshot: area.locationName,
        commonAreaNameSnapshot: area.name,
        usageTypeId: usageType?.id ?? null,
        usageTypeSnapshot: usageType?.name ?? null,
        privateAreaId: selectedPrivateArea?.id ?? null,
        privateAreaSnapshot: selectedPrivateArea?.label ?? null,
        requesterUserId: userId,
        requesterName,
        requesterContact,
        requestDate: parseIsoDateOnlyToUtc(todayIso),
        usageDate: usageDateUtc,
        startTime: input.startTime.trim(),
        endTime: input.endTime.trim(),
        attendeesCount: input.attendeesCount ?? null,
        // El residente NUNCA puede establecer estados ni campos administrativos
        status: "PENDIENTE",
        authRoleId: null,
        authRoleSnapshot: null,
        reviewDate: null,
        residentNotes: input.residentNotes?.trim() || null,
        adminNotes: null,
        costAmount: null,
        paymentStatus: "PENDIENTE",
        depositAmount: null,
        refundStatus: "NO_APLICABLE",
        createdByUserId: userId,
        updatedByUserId: userId,
      },
      select: { id: true, folio: true },
    });

    await tx.commonAreaRequestAuditLog.create({
      data: {
        requestId: created.id,
        actorUserId: userId,
        actorName: requesterName,
        action: "CREATED_MINISITIO",
        summary: `Solicitud ${folio} enviada desde el minisitio (estado inicial: PENDIENTE).`,
      },
    });

    return { ...created, duplicatePrevented: false };
    });
  } catch (error) {
    if (
      idempotencyKey &&
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const existingByKey = await prisma.commonAreaRequest.findUnique({
        where: { condominiumId_idempotencyKey: { condominiumId, idempotencyKey } },
        select: { id: true, folio: true },
      });
      if (existingByKey) {
        return { ...existingByKey, duplicatePrevented: true };
      }
    }
    throw error;
  }
}
