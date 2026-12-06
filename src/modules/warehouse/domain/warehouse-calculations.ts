import type { WarehouseStockStatus } from "./warehouse";

const IVA_DIVISOR = 1.16;

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function computeInventoryFinancials(
  unitPriceWithIvaInput: number,
  depreciationRatioInput: number,
): {
  unitPriceWithIva: number;
  ivaIncluded: number;
  unitCostWithoutIva: number;
  totalCostWithIva: number;
  currentCost: number;
} {
  const unitPriceWithIva = roundCurrency(Math.max(0, unitPriceWithIvaInput));
  const rawIva = unitPriceWithIva - unitPriceWithIva / IVA_DIVISOR;
  const ivaIncluded = roundCurrency(rawIva);
  const unitCostWithoutIva = roundCurrency(unitPriceWithIva - ivaIncluded);
  const totalCostWithIva = roundCurrency(ivaIncluded + unitCostWithoutIva);

  const clampedDep = Number.isFinite(depreciationRatioInput)
    ? Math.min(1, Math.max(0, depreciationRatioInput))
    : 0;
  const currentCost = roundCurrency(Math.max(0, totalCostWithIva * (1 - clampedDep)));

  return {
    unitPriceWithIva,
    ivaIncluded,
    unitCostWithoutIva,
    totalCostWithIva,
    currentCost,
  };
}

export function computeStockBalance(input: {
  purchasedQty: number;
  entriesQty: number;
  exitsQty: number;
  bajasQty: number;
}): number {
  return input.purchasedQty + input.entriesQty - input.exitsQty - input.bajasQty;
}

export function computeRestockQty(minStock: number, currentStock: number): number {
  return Math.max(0, minStock - currentStock);
}

export function computeStockStatus(
  currentStock: number,
  minStock: number,
): WarehouseStockStatus {
  if (currentStock <= 0) return "AGOTADO";
  if (currentStock === minStock) return "STOCK";
  if (currentStock < minStock) return "REORDENAR";
  return "DISPONIBLE";
}
