export interface DirectoryQrCredentialView {
  credentialId: string;
  qrToken: string;
  isActive: boolean;
  generatedAt: string;
  revokedAt: string | null;
}

export interface ScannedPersonSnapshot {
  fullName: string;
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
