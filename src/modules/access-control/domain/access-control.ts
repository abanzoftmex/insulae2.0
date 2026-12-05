export const ACCESS_METHODS = {
  QR_GENERAL_AUTONOMO: "QR_GENERAL_AUTONOMO",
  QR_PERSONAL_GUARDIA: "QR_PERSONAL_GUARDIA",
} as const;

export type AccessMethod = (typeof ACCESS_METHODS)[keyof typeof ACCESS_METHODS];

export const GENERAL_ACCESS_POINT = {
  code: "VALQUIRICO_ENTRADA_GENERAL",
  name: "Entrada General Val'Quirico",
} as const;

export interface GeneralAccessQrView {
  id: string;
  condominiumId: string;
  condominiumName: string;
  accessPointCode: string;
  accessPointName: string;
  qrToken: string;
  isActive: boolean;
  generatedAt: string;
  updatedAt: string;
}

export interface DirectoryQrCredentialView {
  credentialId: string;
  qrToken: string;
  isActive: boolean;
  generatedAt: string;
  revokedAt: string | null;
}

export interface ScannedPersonSnapshot {
  fullName: string;
  directoryRefLabel?: string | null;
  personTypeLabel: string;
  registrationTypeLabel: string;
  apolfapLabel: string;
  emailLabel: string;
  phoneLabel: string;
  scanSessionToken: string;
}

export interface RegisteredEntryConfirmation {
  entryId: string;
  enteredAt: string;
  personFullName: string;
  personTypeLabel: string;
  registrationTypeLabel: string;
  apolfapSnapshot: string;
  guardFullName: string;
  accessMethod: string;
  accessPointLabel: string;
  wasDuplicatePrevented: boolean;
}

export interface AccessEntryHistoryFilters {
  query?: string;
  dateFrom?: string;
  dateTo?: string;
  page: number;
  pageSize: number;
}

export interface AccessEntryHistoryRow {
  id: string;
  enteredAt: Date;
  personFullName: string;
  personTypeLabel: string;
  registrationTypeLabel: string;
  apolfapSnapshot: string;
  guardFullName: string;
  accessMethod: string;
  accessPointLabel: string;
}

export interface AccessEntryHistoryPage {
  condominiumId: string;
  condominiumName: string;
  totalEntries: number;
  todayEntries: number;
  uniquePeopleCount: number;
  rows: AccessEntryHistoryRow[];
  pagination: {
    page: number;
    pageSize: number;
    totalRows: number;
    totalPages: number;
    hasPrev: boolean;
    hasNext: boolean;
  };
}
