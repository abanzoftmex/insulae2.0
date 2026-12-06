export type WarehouseMovementType = "ENTRADA" | "SALIDA" | "BAJA";

export type WarehouseStockStatus =
  | "DISPONIBLE"
  | "STOCK"
  | "REORDENAR"
  | "AGOTADO";

export interface WarehouseInventoryRow {
  id: string;
  expenseId: string;
  budgetConceptName: string | null;
  budgetGroupName: string | null;
  projectName: string | null;
  paymentMethod: string | null;
  unitPriceOriginal: number;
  description: string;
  expenseDate: string;
  receiptUrl: string | null;
  legacyReceipt: string | null;
  isFixedAsset: boolean;
  sku: string;
  supplier: string | null;
  entryDate: string | null;
  requestedBy: string | null;
  quantity: number;
  unit: string;
  minStock: number;
  depreciation: number;
  unitPriceWithIva: number;
  ivaIncluded: number;
  unitCostWithoutIva: number;
  totalCostWithIva: number;
  currentStock: number;
  restockQty: number;
  currentCost: number;
  status: WarehouseStockStatus;
}

export interface WarehouseStockSummaryRow {
  warehouseItemId: string;
  sku: string;
  description: string;
  purchasedQty: number;
  inventoryStock: number;
  entriesQty: number;
  exitsQty: number;
  bajasQty: number;
  currentStock: number;
  minStock: number;
  status: WarehouseStockStatus;
}

export interface WarehouseMovementRow {
  id: string;
  folio: string;
  type: WarehouseMovementType;
  date: string;
  warehouseItemId: string;
  sku: string;
  description: string;
  areaOrProject: string | null;
  responsible: string | null;
  goodQty: number;
  regularQty: number;
  lostQty: number;
  damagedQty: number;
  totalQty: number;
  notes: string | null;
  unitPriceWithIva: number;
  skuCurrentStock: number;
  skuStatus: WarehouseStockStatus;
}

export interface WarehouseResponsibleSummaryRow {
  responsible: string;
  movementsCount: number;
  entriesUnits: number;
  entriesCost: number;
  exitsUnits: number;
  exitsCost: number;
  bajasUnits: number;
  bajasCost: number;
  debtAmount: number;
  status: "CON ADEUDO" | "SIN ADEUDO";
}

export interface WarehouseIndicators {
  totalInvestment: number;
  purchasedUnits: number;
  skusWithStock: number;
  toRestockCount: number;
  totalCurrentCost: number;
  availableUnits: number;
  outOfStockCount: number;
}

export interface WarehouseDashboardData {
  condominiumId: string;
  condominiumName: string;
  indicators: WarehouseIndicators;
  inventoryRows: WarehouseInventoryRow[];
  stockSummaryRows: WarehouseStockSummaryRow[];
  movements: WarehouseMovementRow[];
  responsibleSummary: WarehouseResponsibleSummaryRow[];
}

export interface UpdateWarehouseItemInput {
  supplier?: string | null;
  entryDate?: string | null;
  requestedBy?: string | null;
  quantity: number;
  unit: string;
  minStock: number;
  depreciation: number;
}

export interface CreateWarehouseMovementInput {
  type: WarehouseMovementType;
  date: string;
  warehouseItemId: string;
  areaOrProject?: string | null;
  responsible?: string | null;
  goodQty: number;
  regularQty: number;
  lostQty: number;
  damagedQty: number;
  notes?: string | null;
}
