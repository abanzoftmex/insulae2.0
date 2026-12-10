import type {
  CalendarAdminMetrics,
  CapacityControlCode,
  CommonAreaRequestStatus,
  ConflictEvaluation,
  ControlEvaluation,
  DateControlCode,
  ScheduleControlCode,
} from "./common-areas";

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function parseTimeToMinutes(value: string | null | undefined): number | null {
  const trimmed = (value ?? "").trim();
  const match = TIME_RE.exec(trimmed);
  if (!match) return null;
  return Number.parseInt(match[1], 10) * 60 + Number.parseInt(match[2], 10);
}

export function isValidIsoDateOnly(value: string | null | undefined): boolean {
  const trimmed = (value ?? "").trim();
  if (!DATE_RE.test(trimmed)) return false;
  const d = new Date(`${trimmed}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === trimmed;
}

export function toIsoDateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function parseIsoDateOnlyToUtc(value: string): Date {
  return new Date(`${value.trim().slice(0, 10)}T00:00:00.000Z`);
}

export function evaluateScheduleControl(input: {
  locationName?: string | null;
  commonAreaName?: string | null;
  usageDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  status?: CommonAreaRequestStatus | null;
  allowedStartTime?: string | null;
  allowedEndTime?: string | null;
}): ControlEvaluation<ScheduleControlCode> {
  if (
    !input.locationName?.trim() ||
    !input.commonAreaName?.trim() ||
    !isValidIsoDateOnly(input.usageDate) ||
    !input.startTime?.trim() ||
    !input.endTime?.trim() ||
    !input.status
  ) {
    return { code: "FALTAN_DATOS", label: "Faltan datos", isOk: false };
  }

  const startMin = parseTimeToMinutes(input.startTime);
  const endMin = parseTimeToMinutes(input.endTime);

  if (startMin === null || endMin === null || endMin <= startMin) {
    return {
      code: "REVISAR_HORARIO",
      label: "Revisar horario (fin debe ser posterior al inicio el mismo día)",
      isOk: false,
    };
  }

  const allowedStart = parseTimeToMinutes(input.allowedStartTime);
  const allowedEnd = parseTimeToMinutes(input.allowedEndTime);
  if (
    allowedStart !== null &&
    allowedEnd !== null &&
    allowedEnd > allowedStart &&
    (startMin < allowedStart || endMin > allowedEnd)
  ) {
    return {
      code: "FUERA_HORARIO_PERMITIDO",
      label: `Fuera de horario permitido (${input.allowedStartTime} - ${input.allowedEndTime})`,
      isOk: false,
    };
  }

  return { code: "CORRECTO", label: "Correcto", isOk: true };
}

export function evaluateDateControl(input: {
  requestDate?: string | null;
  usageDate?: string | null;
  reviewDate?: string | null;
}): ControlEvaluation<DateControlCode> {
  if (!isValidIsoDateOnly(input.requestDate) || !isValidIsoDateOnly(input.usageDate)) {
    return { code: "FALTAN_FECHAS", label: "Faltan fechas", isOk: false };
  }

  const req = input.requestDate!.trim();
  const use = input.usageDate!.trim();
  if (use < req) {
    return {
      code: "USO_ANTES_SOLICITUD",
      label: "Uso antes de solicitud",
      isOk: false,
    };
  }

  if (input.reviewDate?.trim()) {
    if (!isValidIsoDateOnly(input.reviewDate)) {
      return { code: "FALTAN_FECHAS", label: "Fecha de revisión inválida", isOk: false };
    }
    const rev = input.reviewDate.trim();
    if (rev < req) {
      return {
        code: "REVISION_ANTES_SOLICITUD",
        label: "Revisión antes de solicitud",
        isOk: false,
      };
    }
    if (rev > use) {
      return {
        code: "REVISION_DESPUES_USO",
        label: "Revisión después del uso",
        isOk: false,
      };
    }
  }

  return { code: "CORRECTO", label: "Correcto", isOk: true };
}

/**
 * Regla exacta de traslape (intervalos semiabiertos):
 * 10:00-12:00 y 11:00-13:00 => true (existe cruce).
 * 10:00-12:00 y 12:00-13:00 => false (termina exactamente cuando inicia la otra).
 */
export function doTimeRangesOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string,
): boolean {
  const sA = parseTimeToMinutes(startA);
  const eA = parseTimeToMinutes(endA);
  const sB = parseTimeToMinutes(startB);
  const eB = parseTimeToMinutes(endB);
  if (sA === null || eA === null || sB === null || eB === null) return false;
  if (eA <= sA || eB <= sB) return false;
  return sA < eB && sB < eA;
}

export function isConflictActiveStatus(status: CommonAreaRequestStatus): boolean {
  return status === "PENDIENTE" || status === "APROBADA";
}

export function evaluateConflictControl(
  target: {
    id?: string;
    commonAreaId?: string | null;
    usageDate?: string | null;
    startTime?: string | null;
    endTime?: string | null;
    status: CommonAreaRequestStatus;
  },
  peers: Array<{
    id: string;
    folio: string;
    commonAreaId: string;
    usageDate: string;
    startTime: string;
    endTime: string;
    status: CommonAreaRequestStatus;
  }>,
): ConflictEvaluation {
  const sMin = parseTimeToMinutes(target.startTime);
  const eMin = parseTimeToMinutes(target.endTime);

  if (
    !target.commonAreaId ||
    !isValidIsoDateOnly(target.usageDate) ||
    sMin === null ||
    eMin === null ||
    eMin <= sMin
  ) {
    return {
      code: "INDETERMINADO",
      label: "No se puede determinar por falta de datos",
      isOk: false,
      conflictingFolios: [],
      approvedConflictingFolios: [],
      pendingConflictingFolios: [],
    };
  }

  if (!isConflictActiveStatus(target.status)) {
    return {
      code: "SIN_CRUCE",
      label: "Sin cruce",
      isOk: true,
      conflictingFolios: [],
      approvedConflictingFolios: [],
      pendingConflictingFolios: [],
    };
  }

  const conflictingFolios: string[] = [];
  const approvedConflictingFolios: string[] = [];
  const pendingConflictingFolios: string[] = [];

  for (const peer of peers) {
    if (target.id && peer.id === target.id) continue;
    if (!isConflictActiveStatus(peer.status)) continue;
    if (peer.commonAreaId !== target.commonAreaId) continue;
    if (peer.usageDate !== target.usageDate) continue;
    if (
      doTimeRangesOverlap(
        target.startTime!,
        target.endTime!,
        peer.startTime,
        peer.endTime,
      )
    ) {
      conflictingFolios.push(peer.folio);
      if (peer.status === "APROBADA") {
        approvedConflictingFolios.push(peer.folio);
      } else if (peer.status === "PENDIENTE") {
        pendingConflictingFolios.push(peer.folio);
      }
    }
  }

  if (approvedConflictingFolios.length > 0) {
    return {
      code: "EXISTE_CRUCE",
      label: `Cruce con aprobada (${approvedConflictingFolios.join(", ")})`,
      isOk: false,
      conflictingFolios,
      approvedConflictingFolios,
      pendingConflictingFolios,
    };
  }

  if (pendingConflictingFolios.length > 0) {
    return {
      code: "EXISTE_CRUCE",
      label: `Advertencia: traslape con pendiente (${pendingConflictingFolios.join(", ")})`,
      isOk: false,
      conflictingFolios,
      approvedConflictingFolios,
      pendingConflictingFolios,
    };
  }

  return {
    code: "SIN_CRUCE",
    label: "Sin cruce",
    isOk: true,
    conflictingFolios: [],
    approvedConflictingFolios: [],
    pendingConflictingFolios: [],
  };
}

export function evaluateCapacityControl(input: {
  attendeesCount: number | null;
  maxCapacity: number | null;
}): ControlEvaluation<CapacityControlCode> {
  if (input.maxCapacity === null || input.maxCapacity <= 0) {
    return {
      code: "REQUIERE_REVISION",
      label: "Aforo sin configurar · Requiere revisión",
      isOk: true,
    };
  }
  if (input.attendeesCount === null || input.attendeesCount <= 0) {
    return {
      code: "SIN_DATO",
      label: `Asistentes sin capturar (máx. ${input.maxCapacity})`,
      isOk: true,
    };
  }
  if (input.attendeesCount > input.maxCapacity) {
    return {
      code: "EXCEDE_AFORO",
      label: `Excede aforo máximo (${input.attendeesCount}/${input.maxCapacity})`,
      isOk: false,
    };
  }
  return {
    code: "DENTRO_AFORO",
    label: `Dentro de aforo (${input.attendeesCount}/${input.maxCapacity})`,
    isOk: true,
  };
}

export function computeCalendarAdminMetrics(
  requests: Array<{
    status: CommonAreaRequestStatus;
    attendeesCount: number | null;
    costAmount: number | null;
    paymentStatus: "PAGADO" | "PENDIENTE" | "RECHAZADO";
  }>,
): CalendarAdminMetrics {
  let approvedCount = 0;
  let pendingCount = 0;
  let rejectedOrCancelledCount = 0;
  let totalAttendees = 0;
  let collectedAmount = 0;
  let pendingAmount = 0;

  for (const r of requests) {
    if (r.status === "APROBADA") approvedCount += 1;
    else if (r.status === "PENDIENTE") pendingCount += 1;
    else if (r.status === "RECHAZADA" || r.status === "CANCELADA") {
      rejectedOrCancelledCount += 1;
    }

    const isCancelledOrRejected =
      r.status === "RECHAZADA" || r.status === "CANCELADA";

    if (!isCancelledOrRejected && typeof r.attendeesCount === "number" && r.attendeesCount > 0) {
      totalAttendees += r.attendeesCount;
    }

    const cost = typeof r.costAmount === "number" && Number.isFinite(r.costAmount) ? r.costAmount : 0;
    if (!isCancelledOrRejected && cost > 0) {
      if (r.paymentStatus === "PAGADO") {
        collectedAmount += cost;
      } else if (r.paymentStatus === "PENDIENTE") {
        pendingAmount += cost;
      }
    }
  }

  return {
    totalRequests: requests.length,
    approvedCount,
    pendingCount,
    rejectedOrCancelledCount,
    totalAttendees,
    collectedAmount: Math.round(collectedAmount * 100) / 100,
    pendingAmount: Math.round(pendingAmount * 100) / 100,
  };
}
