export const SUGGESTED_COMMON_AREAS = [
  "Alberca",
  "Salón de eventos",
  "Terraza",
  "Palapa",
  "Asadores",
  "Cancha",
  "Gimnasio",
  "Jardín",
  "Sala de juntas",
  "Área infantil",
] as const;

export const DEFAULT_AUTH_ROLES = [
  "Administración",
  "Comité",
  "Mesa directiva",
] as const;

export const DEFAULT_USAGE_TYPES = [
  "Reunión",
  "Evento familiar",
  "Actividad deportiva",
  "Clase",
  "Mantenimiento",
  "Otro",
] as const;

export type CommonAreaRequestStatus =
  | "PENDIENTE"
  | "APROBADA"
  | "RECHAZADA"
  | "CANCELADA"
  | "FINALIZADA";

export type CommonAreaPaymentStatus = "PAGADO" | "PENDIENTE" | "RECHAZADO";

export type CommonAreaRefundStatus = "OK" | "PENDIENTE" | "NO_APLICABLE";

export type CommonAreaRequestSource = "ADMIN" | "MINISITIO";

export const REQUEST_STATUS_LABELS: Record<CommonAreaRequestStatus, string> = {
  PENDIENTE: "Pendiente",
  APROBADA: "Aprobada",
  RECHAZADA: "Rechazada",
  CANCELADA: "Cancelada",
  FINALIZADA: "Finalizada",
};

export const PAYMENT_STATUS_LABELS: Record<CommonAreaPaymentStatus, string> = {
  PAGADO: "Pagado",
  PENDIENTE: "Pendiente",
  RECHAZADO: "Rechazado",
};

export const REFUND_STATUS_LABELS: Record<CommonAreaRefundStatus, string> = {
  OK: "OK",
  PENDIENTE: "Pendiente",
  NO_APLICABLE: "No aplica",
};

export type ScheduleControlCode =
  | "CORRECTO"
  | "FALTAN_DATOS"
  | "REVISAR_HORARIO"
  | "FUERA_HORARIO_PERMITIDO";

export type DateControlCode =
  | "CORRECTO"
  | "FALTAN_FECHAS"
  | "USO_ANTES_SOLICITUD"
  | "REVISION_ANTES_SOLICITUD"
  | "REVISION_DESPUES_USO";

export type ConflictControlCode =
  | "SIN_CRUCE"
  | "EXISTE_CRUCE"
  | "INDETERMINADO";

export type CapacityControlCode =
  | "DENTRO_AFORO"
  | "EXCEDE_AFORO"
  | "REQUIERE_REVISION"
  | "SIN_DATO";

export interface ControlEvaluation<TCode extends string> {
  code: TCode;
  label: string;
  isOk: boolean;
}

export interface ConflictEvaluation extends ControlEvaluation<ConflictControlCode> {
  conflictingFolios: string[];
  approvedConflictingFolios: string[];
  pendingConflictingFolios: string[];
}

export interface CommonAreaAuthRoleDTO {
  id: string;
  name: string;
  isActive: boolean;
  sortOrder: number;
}

export interface CommonAreaUsageTypeDTO {
  id: string;
  name: string;
  isActive: boolean;
  sortOrder: number;
}

export interface CommonAreaCatalogDTO {
  id: string;
  locationName: string;
  name: string;
  defaultAuthRoleId: string | null;
  defaultAuthRoleName: string | null;
  maxCapacity: number | null;
  feeAmount: number | null;
  depositAmount: number | null;
  allowedStartTime: string | null;
  allowedEndTime: string | null;
  usageRules: string | null;
  isActive: boolean;
}

export interface PrivateAreaOptionDTO {
  id: string;
  label: string;
  code: string | null;
  name: string;
}

export interface CommonAreaAuditLogDTO {
  id: string;
  actorName: string;
  action: string;
  summary: string;
  createdAt: string;
}

export interface CommonAreaRequestDTO {
  id: string;
  folio: string;
  source: CommonAreaRequestSource;
  commonAreaId: string;
  locationName: string;
  commonAreaName: string;
  usageTypeId: string | null;
  usageTypeName: string | null;
  privateAreaId: string | null;
  privateAreaLabel: string | null;
  requesterUserId: string | null;
  requesterName: string;
  requesterContact: string | null;
  requestDate: string; // YYYY-MM-DD
  usageDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  attendeesCount: number | null;
  status: CommonAreaRequestStatus;
  authRoleId: string | null;
  authRoleName: string | null;
  reviewDate: string | null; // YYYY-MM-DD
  residentNotes: string | null;
  adminNotes: string | null;
  costAmount: number | null;
  paymentStatus: CommonAreaPaymentStatus;
  depositAmount: number | null;
  refundStatus: CommonAreaRefundStatus;
  maxCapacity: number | null;
  scheduleControl: ControlEvaluation<ScheduleControlCode>;
  dateControl: ControlEvaluation<DateControlCode>;
  conflictControl: ConflictEvaluation;
  capacityControl: ControlEvaluation<CapacityControlCode>;
  auditLogs: CommonAreaAuditLogDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface CommonAreasAdminDashboardData {
  condominiumId: string;
  condominiumName: string;
  commonAreas: CommonAreaCatalogDTO[];
  authRoles: CommonAreaAuthRoleDTO[];
  usageTypes: CommonAreaUsageTypeDTO[];
  privateAreas: PrivateAreaOptionDTO[];
  requests: CommonAreaRequestDTO[];
}

export interface SaveCommonAreaCatalogInput {
  id?: string;
  locationName: string;
  name: string;
  defaultAuthRoleId?: string | null;
  maxCapacity?: number | null;
  feeAmount?: number | null;
  depositAmount?: number | null;
  allowedStartTime?: string | null;
  allowedEndTime?: string | null;
  usageRules?: string | null;
  isActive?: boolean;
}

export interface SaveAdminCommonAreaRequestInput {
  commonAreaId: string;
  usageTypeId?: string | null;
  privateAreaId?: string | null;
  requesterName: string;
  requesterContact?: string | null;
  requestDate: string;
  usageDate: string;
  startTime: string;
  endTime: string;
  attendeesCount?: number | null;
  status: CommonAreaRequestStatus;
  authRoleId?: string | null;
  reviewDate?: string | null;
  adminNotes?: string | null;
  costAmount?: number | null;
  paymentStatus: CommonAreaPaymentStatus;
  depositAmount?: number | null;
  refundStatus: CommonAreaRefundStatus;
}

export interface CreateResidentCommonAreaRequestInput {
  commonAreaId: string;
  usageTypeId?: string | null;
  privateAreaId?: string | null;
  requesterName?: string | null;
  requesterContact?: string | null;
  usageDate: string;
  startTime: string;
  endTime: string;
  attendeesCount?: number | null;
  residentNotes?: string | null;
  idempotencyKey?: string | null;
}

export interface ResidentCommonAreaSummaryDTO {
  id: string;
  locationName: string;
  name: string;
  maxCapacity: number | null;
  feeAmount: number | null;
  depositAmount: number | null;
  allowedStartTime: string | null;
  allowedEndTime: string | null;
  usageRules: string | null;
}

export interface ResidentOwnRequestDTO {
  id: string;
  folio: string;
  locationName: string;
  commonAreaName: string;
  usageTypeName: string | null;
  privateAreaLabel: string | null;
  requestDate: string;
  usageDate: string;
  startTime: string;
  endTime: string;
  attendeesCount: number | null;
  status: CommonAreaRequestStatus;
  residentNotes: string | null;
  createdAt: string;
}

export interface ResidentApprovedCalendarEventDTO {
  id: string;
  commonAreaId: string;
  locationName: string;
  commonAreaName: string;
  usageDate: string;
  startTime: string;
  endTime: string;
  usageTypeName: string | null;
  status: "APROBADA";
}

export interface ResidentCommonAreasPortalData {
  condominiumName: string;
  requesterDefaultName: string;
  requesterDefaultContact: string;
  commonAreas: ResidentCommonAreaSummaryDTO[];
  usageTypes: CommonAreaUsageTypeDTO[];
  privateAreas: PrivateAreaOptionDTO[];
  myRequests: ResidentOwnRequestDTO[];
  approvedCalendar: ResidentApprovedCalendarEventDTO[];
}

export interface CalendarAdminMetrics {
  totalRequests: number;
  approvedCount: number;
  pendingCount: number;
  rejectedOrCancelledCount: number;
  totalAttendees: number;
  collectedAmount: number;
  pendingAmount: number;
}
