"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowDownUp,
  Box,
  DollarSign,
  Edit2,
  FileCheck2,
  FileText,
  Layers,
  Package,
  Plus,
  Printer,
  Search,
  TrendingDown,
  Users,
} from "lucide-react";
import type {
  WarehouseDashboardData,
  WarehouseInventoryRow,
  WarehouseMovementType,
  WarehouseStockStatus,
} from "@/modules/warehouse/domain/warehouse";
import {
  computeInventoryFinancials,
  computeRestockQty,
} from "@/modules/warehouse/domain/warehouse-calculations";
import {
  createWarehouseMovementAction,
  toggleWarehouseFixedAssetAction,
  updateWarehouseItemAction,
} from "../actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/modal/modal";
import { StatCard } from "@/components/ui/stat-card";
import { cn } from "@/shared/utils/cn";

interface WarehouseWorkbenchProps {
  data: WarehouseDashboardData;
  canCreate: boolean;
  canUpdate: boolean;
  initialTab?: SubTab;
  allowedTabs?: SubTab[];
}

export type SubTab = "inventario" | "movimientos" | "vale";

function normalizeWarehouseTab(raw: string | null | undefined): SubTab {
  const value = raw?.trim().toLowerCase();
  if (value === "movimientos") return "movimientos";
  if (value === "vale" || value === "vales") return "vale";
  return "inventario";
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: "Efectivo",
  TRANSFER: "Transferencia",
  CARD: "Tarjeta",
  CHECK: "Cheque",
  OTHER: "Otro",
};

const BUDGET_GROUP_LABELS: Record<string, string> = {
  ADMINISTRATION: "Administración",
  MAINTENANCE: "Mantenimiento",
};

function formatMxn(value: number): string {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDateShort(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("es-MX", {
      day: "2-digit",
      month: "short",
      year: "2-digit",
      timeZone: "UTC",
    });
  } catch {
    return iso;
  }
}

function statusBadgeVariant(
  status: WarehouseStockStatus,
): "success" | "brand" | "warning" | "danger" {
  switch (status) {
    case "DISPONIBLE":
      return "success";
    case "STOCK":
      return "brand";
    case "REORDENAR":
      return "warning";
    case "AGOTADO":
      return "danger";
  }
}

function movementBadgeVariant(
  type: WarehouseMovementType,
): "success" | "warning" | "danger" {
  switch (type) {
    case "ENTRADA":
      return "success";
    case "SALIDA":
      return "warning";
    case "BAJA":
      return "danger";
  }
}

export function WarehouseWorkbench({
  data,
  canCreate,
  canUpdate,
  initialTab = "inventario",
  allowedTabs = ["inventario", "movimientos", "vale"],
}: WarehouseWorkbenchProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const safeInitialTab = allowedTabs.includes(initialTab) ? initialTab : (allowedTabs[0] ?? "inventario");
  const [activeTab, setActiveTab] = useState<SubTab>(safeInitialTab);

  const tabParam = searchParams.get("tab");
  useEffect(() => {
    const requested = normalizeWarehouseTab(tabParam);
    setActiveTab(allowedTabs.includes(requested) ? requested : safeInitialTab);
  }, [tabParam, allowedTabs, safeInitialTab]);

  const handleSelectTab = (nextTab: SubTab) => {
    if (!allowedTabs.includes(nextTab)) return;
    setActiveTab(nextTab);
    const params = new URLSearchParams(searchParams.toString());
    if (nextTab === "inventario") {
      params.delete("tab");
    } else {
      params.set("tab", nextTab);
    }
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const [search, setSearch] = useState("");
  const [movementSearch, setMovementSearch] = useState("");
  const [selectedFolio, setSelectedFolio] = useState<string>(
    data.movements[0]?.folio ?? "",
  );
  const [voucherTypeFilter, setVoucherTypeFilter] = useState<
    "ALL" | WarehouseMovementType
  >("ALL");

  // Edit operational fields modal state
  const [editingItem, setEditingItem] = useState<WarehouseInventoryRow | null>(null);
  const [editSupplier, setEditSupplier] = useState("");
  const [editEntryDate, setEditEntryDate] = useState("");
  const [editRequestedBy, setEditRequestedBy] = useState("");
  const [editQuantity, setEditQuantity] = useState("1");
  const [editUnit, setEditUnit] = useState("Pieza");
  const [editMinStock, setEditMinStock] = useState("0");
  const [editDepreciationPct, setEditDepreciationPct] = useState("0");
  const [editError, setEditError] = useState<string | null>(null);

  // Create movement modal state
  const [isMoveModalOpen, setIsMoveModalOpen] = useState(false);
  const [moveType, setMoveType] = useState<WarehouseMovementType>("ENTRADA");
  const [moveDate, setMoveDate] = useState(new Date().toISOString().slice(0, 10));
  const [moveItemId, setMoveItemId] = useState(data.inventoryRows[0]?.id ?? "");
  const [moveArea, setMoveArea] = useState("");
  const [moveResponsible, setMoveResponsible] = useState("");
  const [moveGood, setMoveGood] = useState("0");
  const [moveRegular, setMoveRegular] = useState("0");
  const [moveLost, setMoveLost] = useState("0");
  const [moveDamaged, setMoveDamaged] = useState("0");
  const [moveNotes, setMoveNotes] = useState("");
  const [moveError, setMoveError] = useState<string | null>(null);

  const filteredInventory = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return data.inventoryRows;
    return data.inventoryRows.filter((r) =>
      [
        r.sku,
        r.description,
        r.budgetConceptName || "",
        r.projectName || "",
        r.supplier || "",
        r.requestedBy || "",
        r.unit,
      ].some((f) => f.toLowerCase().includes(q)),
    );
  }, [data.inventoryRows, search]);

  const filteredMovements = useMemo(() => {
    const q = movementSearch.trim().toLowerCase();
    if (!q) return data.movements;
    return data.movements.filter((m) =>
      [
        m.folio,
        m.type,
        m.sku,
        m.description,
        m.areaOrProject || "",
        m.responsible || "",
        m.notes || "",
      ].some((f) => f.toLowerCase().includes(q)),
    );
  }, [data.movements, movementSearch]);

  const filteredVoucherMovements = useMemo(() => {
    if (voucherTypeFilter === "ALL") return data.movements;
    return data.movements.filter((m) => m.type === voucherTypeFilter);
  }, [data.movements, voucherTypeFilter]);

  const activeVoucher = useMemo(() => {
    if (!filteredVoucherMovements.length) return null;
    return (
      filteredVoucherMovements.find((m) => m.folio === selectedFolio) ??
      filteredVoucherMovements[0]
    );
  }, [filteredVoucherMovements, selectedFolio]);

  const openEditModal = (row: WarehouseInventoryRow) => {
    setEditingItem(row);
    setEditSupplier(row.supplier ?? "");
    setEditEntryDate(row.entryDate ? row.entryDate.slice(0, 10) : "");
    setEditRequestedBy(row.requestedBy ?? "");
    setEditQuantity(String(row.quantity));
    setEditUnit(row.unit || "Pieza");
    setEditMinStock(String(row.minStock));
    setEditDepreciationPct(String(Math.round(row.depreciation * 10000) / 100));
    setEditError(null);
  };

  const editPreview = useMemo(() => {
    if (!editingItem) return null;
    const depPct = Number.parseFloat(editDepreciationPct);
    const depRatio = Number.isFinite(depPct) ? Math.min(100, Math.max(0, depPct)) / 100 : 0;
    const minStock = Number.parseInt(editMinStock, 10) || 0;
    const financials = computeInventoryFinancials(editingItem.unitPriceOriginal, depRatio);
    const restockQty = computeRestockQty(minStock, editingItem.currentStock);
    return { ...financials, restockQty };
  }, [editingItem, editDepreciationPct, editMinStock]);

  const handleSaveItem = () => {
    if (!editingItem) return;
    setEditError(null);
    const quantity = Number.parseInt(editQuantity, 10);
    const minStock = Number.parseInt(editMinStock, 10);
    const depPct = Number.parseFloat(editDepreciationPct || "0");

    if (Number.isNaN(quantity) || quantity < 0) {
      setEditError("La cantidad debe ser un número entero mayor o igual a 0.");
      return;
    }
    if (Number.isNaN(minStock) || minStock < 0) {
      setEditError("El stock mínimo debe ser un número entero mayor o igual a 0.");
      return;
    }
    if (Number.isNaN(depPct) || depPct < 0 || depPct > 100) {
      setEditError("La depreciación debe estar entre 0% y 100%.");
      return;
    }

    startTransition(async () => {
      const res = await updateWarehouseItemAction(editingItem.id, {
        supplier: editSupplier.trim() || null,
        entryDate: editEntryDate.trim() || null,
        requestedBy: editRequestedBy.trim() || null,
        quantity,
        unit: editUnit.trim() || "Pieza",
        minStock,
        depreciation: depPct / 100,
      });

      if (res.ok) {
        setEditingItem(null);
        router.refresh();
      } else {
        setEditError(res.error);
      }
    });
  };

  const handleToggleFixedAsset = (row: WarehouseInventoryRow) => {
    if (!canUpdate) return;
    const confirmed = confirm(
      `¿Confirmas quitar "${row.sku} — ${row.description}" de Activo fijo? El egreso dejará de aparecer en Almacén, conservando su historial y movimientos previos sin eliminarlos.`,
    );
    if (!confirmed) return;

    startTransition(async () => {
      const res = await toggleWarehouseFixedAssetAction(row.id, false);
      if (res.ok) {
        router.refresh();
      } else {
        alert(res.error);
      }
    });
  };

  const openMovementModal = (defaultType: WarehouseMovementType = "ENTRADA") => {
    setMoveType(defaultType);
    setMoveDate(new Date().toISOString().slice(0, 10));
    setMoveItemId(data.inventoryRows[0]?.id ?? "");
    setMoveArea("");
    setMoveResponsible("");
    setMoveGood("1");
    setMoveRegular("0");
    setMoveLost("0");
    setMoveDamaged("0");
    setMoveNotes("");
    setMoveError(null);
    setIsMoveModalOpen(true);
  };

  const moveTotalPreview =
    (Number.parseInt(moveGood, 10) || 0) +
    (Number.parseInt(moveRegular, 10) || 0) +
    (Number.parseInt(moveLost, 10) || 0) +
    (Number.parseInt(moveDamaged, 10) || 0);

  const selectedMoveItem = useMemo(
    () => data.inventoryRows.find((r) => r.id === moveItemId) ?? null,
    [data.inventoryRows, moveItemId],
  );

  const handleCreateMovement = () => {
    setMoveError(null);
    if (!moveItemId) {
      setMoveError("Selecciona un SKU válido.");
      return;
    }
    if (moveTotalPreview <= 0) {
      setMoveError("El total de unidades debe ser mayor a 0.");
      return;
    }

    startTransition(async () => {
      const res = await createWarehouseMovementAction({
        type: moveType,
        date: moveDate,
        warehouseItemId: moveItemId,
        areaOrProject: moveArea.trim() || null,
        responsible: moveResponsible.trim() || null,
        goodQty: Number.parseInt(moveGood, 10) || 0,
        regularQty: Number.parseInt(moveRegular, 10) || 0,
        lostQty: Number.parseInt(moveLost, 10) || 0,
        damagedQty: Number.parseInt(moveDamaged, 10) || 0,
        notes: moveNotes.trim() || null,
      });

      if (res.ok) {
        setIsMoveModalOpen(false);
        setSelectedFolio(res.folio);
        router.refresh();
      } else {
        setMoveError(res.error);
      }
    });
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation tabs matching Excel sheets */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-line bg-white p-1 shadow-xs">
          {[
            {
              id: "inventario" as const,
              label: "Inventario de Compras",
              icon: Package,
              count: data.inventoryRows.length,
            },
            {
              id: "movimientos" as const,
              label: "Entradas y salidas",
              icon: ArrowDownUp,
              count: data.movements.length,
            },
            {
              id: "vale" as const,
              label: "Formato Vale",
              icon: FileCheck2,
            },
          ]
            .filter((tab) => allowedTabs.includes(tab.id))
            .map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-[11px] font-bold uppercase tracking-wider transition-all",
                  active
                    ? "bg-brand text-white shadow-xs"
                    : "text-ink-soft hover:text-brand hover:bg-canvas/60",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[9px] font-extrabold",
                      active ? "bg-white/20 text-white" : "bg-canvas text-ink-soft",
                    )}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {activeTab === "movimientos" && canCreate && (
          <Button
            type="button"
            onClick={() => openMovementModal("ENTRADA")}
            disabled={data.inventoryRows.length === 0}
            className="h-9 px-4 text-[10px] font-bold uppercase tracking-widest gap-1.5 bg-brand text-white hover:bg-brand-accent"
          >
            <Plus className="h-3.5 w-3.5" />
            Nuevo movimiento
          </Button>
        )}
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: INVENTARIO DE COMPRAS                                          */}
      {/* ===================================================================== */}
      {activeTab === "inventario" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <StatCard
              accent="brand"
              label="Inversión total"
              value={formatMxn(data.indicators.totalInvestment)}
              icon={<DollarSign className="h-3.5 w-3.5" />}
            />
            <StatCard
              accent="cyan"
              label="Unidades compradas"
              value={data.indicators.purchasedUnits.toLocaleString("es-MX")}
              icon={<Layers className="h-3.5 w-3.5" />}
            />
            <StatCard
              accent="lime"
              label="SKUs con stock"
              value={data.indicators.skusWithStock.toLocaleString("es-MX")}
              icon={<Box className="h-3.5 w-3.5" />}
            />
            <StatCard
              accent="gold"
              label="Por reponer"
              value={data.indicators.toRestockCount.toLocaleString("es-MX")}
              icon={<AlertTriangle className="h-3.5 w-3.5" />}
            />
            <StatCard
              accent="brand"
              label="Costo actual"
              value={formatMxn(data.indicators.totalCurrentCost)}
              icon={<TrendingDown className="h-3.5 w-3.5" />}
            />
          </div>

          <Card className="overflow-hidden border-transparent shadow-layered">
            <div className="px-4 py-3 border-b border-brand/40 bg-brand rounded-t-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[10px] font-bold uppercase tracking-widest text-white">
                  Inventario de Compras — Almacén
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-white text-[9px] font-bold text-brand">
                  {filteredInventory.length}
                </span>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-soft/50" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar SKU, descripción, proveedor..."
                  className="h-8 w-full pl-8 pr-3 bg-white border-none rounded-full text-[12px] font-medium text-ink placeholder:text-ink-soft/50 outline-none"
                />
              </div>
            </div>

            <div className="px-4 py-2 bg-canvas/40 border-b border-line flex flex-wrap items-center gap-4 text-[10px] font-bold uppercase tracking-wider text-ink-soft">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-white border border-line" />
                Datos del egreso (solo lectura)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-amber-100 border border-amber-300" />
                Campos operativos editables
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-sky-100 border border-sky-300" />
                Cálculos automáticos
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="h-10 bg-canvas/50 border-b border-line text-[10px] font-bold uppercase tracking-wider text-ink-soft whitespace-nowrap">
                    <th className="px-3">Concepto / Categoría</th>
                    <th className="px-3">Proyecto</th>
                    <th className="px-3">Forma de pago</th>
                    <th className="px-3 text-right">Precio unitario</th>
                    <th className="px-3">Descripción</th>
                    <th className="px-3">Fecha egreso</th>
                    <th className="px-3 text-center">Documento</th>
                    <th className="px-3 text-center">Activo fijo</th>
                    <th className="px-3 bg-sky-50/70">SKU</th>
                    <th className="px-3 bg-amber-50/70">Proveedor</th>
                    <th className="px-3 bg-amber-50/70">Fecha entrada</th>
                    <th className="px-3 bg-amber-50/70">Quién lo solicitó</th>
                    <th className="px-3 text-right bg-amber-50/70">Cantidad</th>
                    <th className="px-3 bg-amber-50/70">Unidad</th>
                    <th className="px-3 text-right bg-sky-50/70">Precio unit. c/IVA</th>
                    <th className="px-3 text-right bg-sky-50/70">IVA incluido</th>
                    <th className="px-3 text-right bg-sky-50/70">Costo unit. s/IVA</th>
                    <th className="px-3 text-right bg-sky-50/70">Costo total c/IVA</th>
                    <th className="px-3 text-right bg-sky-50/70">Stock actual</th>
                    <th className="px-3 text-right bg-amber-50/70">Stock mínimo</th>
                    <th className="px-3 text-right bg-sky-50/70">Reponer</th>
                    <th className="px-3 text-right bg-amber-50/70">Depreciación</th>
                    <th className="px-3 text-right bg-sky-50/70">Costo actual</th>
                    {canUpdate && <th className="px-3 text-right">Editar</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5">
                  {filteredInventory.length === 0 ? (
                    <tr>
                      <td
                        colSpan={canUpdate ? 24 : 23}
                        className="py-16 text-center text-ink-soft/60 italic font-bold uppercase text-[11px]"
                      >
                        No hay activos fijos registrados en Almacén. Marca un egreso como «Activo fijo = Sí» en la pestaña Egresos.
                      </td>
                    </tr>
                  ) : (
                    filteredInventory.map((row) => (
                      <tr
                        key={row.id}
                        className="hover:bg-brand-mint/15 transition-colors bg-white"
                      >
                        <td className="px-3 py-2.5 min-w-[170px] max-w-[220px]">
                          <p className="font-bold text-ink truncate" title={row.budgetConceptName || "Sin concepto"}>
                            {row.budgetConceptName || "Sin concepto"}
                          </p>
                          <span className="text-[10px] text-ink-soft">
                            {row.budgetGroupName
                              ? BUDGET_GROUP_LABELS[row.budgetGroupName] || row.budgetGroupName
                              : "N/A"}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-ink-soft">
                          {row.projectName || "—"}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {PAYMENT_METHOD_LABELS[row.paymentMethod || ""] || "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-ink whitespace-nowrap">
                          {formatMxn(row.unitPriceOriginal)}
                        </td>
                        <td className="px-3 py-2.5 min-w-[160px] max-w-[220px]">
                          <p className="font-semibold text-ink line-clamp-2 break-words" title={row.description}>
                            {row.description}
                          </p>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-ink-soft uppercase">
                          {formatDateShort(row.expenseDate)}
                        </td>
                        <td className="px-3 py-2.5 text-center whitespace-nowrap">
                          {row.receiptUrl ? (
                            <a
                              href={row.receiptUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="h-7 w-7 inline-flex items-center justify-center rounded-full bg-brand-mint/30 text-brand hover:bg-brand-mint/60"
                              title="Ver documento"
                            >
                              <FileText className="h-3.5 w-3.5" />
                            </a>
                          ) : row.legacyReceipt ? (
                            <span className="text-[10px] font-mono text-ink-soft">{row.legacyReceipt}</span>
                          ) : (
                            <span className="text-ink-soft/40">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-center whitespace-nowrap">
                          {canUpdate ? (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleToggleFixedAsset(row)}
                              title="Cambiar clasificación de Activo fijo"
                              className="inline-flex items-center rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 px-2.5 py-0.5 text-[10px] font-bold uppercase hover:bg-amber-100 hover:text-amber-900 hover:border-amber-300 transition-colors"
                            >
                              Sí
                            </button>
                          ) : (
                            <Badge variant="success" className="rounded-full px-2.5 py-0.5 text-[10px]">
                              Sí
                            </Badge>
                          )}
                        </td>
                        <td className="px-3 py-2.5 bg-sky-50/40 whitespace-nowrap">
                          <span className="font-mono font-extrabold text-brand">
                            {row.sku}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 bg-amber-50/40 min-w-[120px] whitespace-nowrap">
                          {row.supplier || <span className="text-ink-soft/40 italic">—</span>}
                        </td>
                        <td className="px-3 py-2.5 bg-amber-50/40 whitespace-nowrap uppercase text-ink-soft">
                          {formatDateShort(row.entryDate)}
                        </td>
                        <td className="px-3 py-2.5 bg-amber-50/40 min-w-[130px] whitespace-nowrap">
                          {row.requestedBy || <span className="text-ink-soft/40 italic">—</span>}
                        </td>
                        <td className="px-3 py-2.5 bg-amber-50/40 text-right font-mono font-bold whitespace-nowrap">
                          {row.quantity}
                        </td>
                        <td className="px-3 py-2.5 bg-amber-50/40 whitespace-nowrap">
                          {row.unit}
                        </td>
                        <td className="px-3 py-2.5 bg-sky-50/40 text-right font-mono whitespace-nowrap">
                          {formatMxn(row.unitPriceWithIva)}
                        </td>
                        <td className="px-3 py-2.5 bg-sky-50/40 text-right font-mono text-ink-soft whitespace-nowrap">
                          {formatMxn(row.ivaIncluded)}
                        </td>
                        <td className="px-3 py-2.5 bg-sky-50/40 text-right font-mono whitespace-nowrap">
                          {formatMxn(row.unitCostWithoutIva)}
                        </td>
                        <td className="px-3 py-2.5 bg-sky-50/40 text-right font-mono font-bold text-ink whitespace-nowrap">
                          {formatMxn(row.totalCostWithIva)}
                        </td>
                        <td className="px-3 py-2.5 bg-sky-50/40 text-right font-mono font-extrabold whitespace-nowrap">
                          {row.currentStock}
                        </td>
                        <td className="px-3 py-2.5 bg-amber-50/40 text-right font-mono font-bold whitespace-nowrap">
                          {row.minStock}
                        </td>
                        <td className="px-3 py-2.5 bg-sky-50/40 text-right font-mono font-bold whitespace-nowrap">
                          <span className={row.restockQty > 0 ? "text-amber-700" : "text-ink-soft/60"}>
                            {row.restockQty}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 bg-amber-50/40 text-right font-mono font-bold whitespace-nowrap">
                          {Math.round(row.depreciation * 10000) / 100}%
                        </td>
                        <td className="px-3 py-2.5 bg-sky-50/40 text-right font-mono font-extrabold text-brand whitespace-nowrap">
                          {formatMxn(row.currentCost)}
                        </td>
                        {canUpdate && (
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openEditModal(row)}
                              className="h-7 w-7 inline-flex items-center justify-center rounded-full bg-cyan-100 text-cyan-800 hover:bg-cyan-200 transition-colors"
                              title="Editar campos operativos"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: ENTRADAS Y SALIDAS ALMACÉN                                     */}
      {/* ===================================================================== */}
      {activeTab === "movimientos" && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard
              accent="brand"
              label="SKUs activos (con stock)"
              value={data.indicators.skusWithStock}
              icon={<Box className="h-3.5 w-3.5" />}
            />
            <StatCard
              accent="lime"
              label="Unidades disponibles"
              value={data.indicators.availableUnits}
              icon={<Package className="h-3.5 w-3.5" />}
            />
            <StatCard
              accent="gold"
              label="Agotados"
              value={data.indicators.outOfStockCount}
              icon={<AlertTriangle className="h-3.5 w-3.5" />}
            />
            <StatCard
              accent="cyan"
              label="Por reponer"
              value={data.indicators.toRestockCount}
              icon={<ArrowDownUp className="h-3.5 w-3.5" />}
            />
          </div>

          <Card className="overflow-hidden border-transparent shadow-layered">
            <div className="px-4 py-3 border-b border-brand/40 bg-brand rounded-t-card flex items-center justify-between">
              <h2 className="text-[10px] font-bold uppercase tracking-widest text-white">
                Control de Existencias por SKU
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-white text-[9px] font-bold text-brand">
                {data.stockSummaryRows.length}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="h-10 bg-canvas/40 border-b border-line text-[10px] font-bold uppercase tracking-wider text-ink-soft whitespace-nowrap">
                    <th className="px-4">SKU</th>
                    <th className="px-4">Descripción</th>
                    <th className="px-4 text-right">Comprado</th>
                    <th className="px-4 text-right">Stock inventario</th>
                    <th className="px-4 text-right">Entradas</th>
                    <th className="px-4 text-right">Salidas</th>
                    <th className="px-4 text-right">Bajas</th>
                    <th className="px-4 text-right">Stock actual</th>
                    <th className="px-4 text-center">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5">
                  {data.stockSummaryRows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-ink-soft/60 italic text-[11px] font-bold uppercase">
                        Sin SKUs en inventario
                      </td>
                    </tr>
                  ) : (
                    data.stockSummaryRows.map((row) => (
                      <tr key={row.warehouseItemId} className="hover:bg-brand-mint/15 bg-white">
                        <td className="px-4 py-2.5 font-mono font-extrabold text-brand whitespace-nowrap">
                          {row.sku}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-ink max-w-[260px] truncate" title={row.description}>
                          {row.description}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono">{row.purchasedQty}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-ink-soft">{row.inventoryStock}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-emerald-700 font-bold">{row.entriesQty}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-amber-700 font-bold">{row.exitsQty}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-danger font-bold">{row.bajasQty}</td>
                        <td className="px-4 py-2.5 text-right font-mono font-extrabold text-ink">{row.currentStock}</td>
                        <td className="px-4 py-2.5 text-center whitespace-nowrap">
                          <Badge
                            variant={statusBadgeVariant(row.status)}
                            className="rounded-full px-2.5 py-0.5 text-[9px] font-extrabold tracking-widest"
                          >
                            {row.status}
                          </Badge>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="overflow-hidden border-transparent shadow-layered">
            <div className="px-4 py-3 border-b border-brand/40 bg-brand rounded-t-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h2 className="text-[10px] font-bold uppercase tracking-widest text-white">
                  Bitácora de Movimientos (Entradas, Salidas y Bajas)
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-white text-[9px] font-bold text-brand">
                  {filteredMovements.length}
                </span>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-soft/50" />
                <input
                  type="text"
                  value={movementSearch}
                  onChange={(e) => setMovementSearch(e.target.value)}
                  placeholder="Buscar folio, SKU, responsable..."
                  className="h-8 w-full pl-8 pr-3 bg-white border-none rounded-full text-[12px] font-medium text-ink placeholder:text-ink-soft/50 outline-none"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="h-10 bg-canvas/40 border-b border-line text-[10px] font-bold uppercase tracking-wider text-ink-soft whitespace-nowrap">
                    <th className="px-3">Folio</th>
                    <th className="px-3 text-center">Tipo</th>
                    <th className="px-3">Fecha</th>
                    <th className="px-3">SKU</th>
                    <th className="px-3">Área / Proyecto</th>
                    <th className="px-3">Responsable</th>
                    <th className="px-3 text-right">Bueno</th>
                    <th className="px-3 text-right">Regular</th>
                    <th className="px-3 text-right">Extraviado</th>
                    <th className="px-3 text-right">Dañado</th>
                    <th className="px-3 text-right">Total</th>
                    <th className="px-3">Observaciones</th>
                    <th className="px-3 text-right">Vale</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5">
                  {filteredMovements.length === 0 ? (
                    <tr>
                      <td colSpan={13} className="py-12 text-center text-ink-soft/60 italic text-[11px] font-bold uppercase">
                        No hay movimientos registrados todavía
                      </td>
                    </tr>
                  ) : (
                    filteredMovements.map((m) => (
                      <tr key={m.id} className="hover:bg-brand-mint/15 bg-white">
                        <td className="px-3 py-2.5 font-mono font-extrabold text-brand whitespace-nowrap">
                          {m.folio}
                        </td>
                        <td className="px-3 py-2.5 text-center whitespace-nowrap">
                          <Badge
                            variant={movementBadgeVariant(m.type)}
                            className="rounded-full px-2.5 py-0.5 text-[9px] font-extrabold tracking-widest"
                          >
                            {m.type}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap uppercase text-ink-soft">
                          {formatDateShort(m.date)}
                        </td>
                        <td className="px-3 py-2.5 font-mono font-bold whitespace-nowrap">
                          {m.sku}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-ink-soft">
                          {m.areaOrProject || "—"}
                        </td>
                        <td className="px-3 py-2.5 font-semibold whitespace-nowrap">
                          {m.responsible || "(Sin responsable)"}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">{m.goodQty}</td>
                        <td className="px-3 py-2.5 text-right font-mono">{m.regularQty}</td>
                        <td className="px-3 py-2.5 text-right font-mono">{m.lostQty}</td>
                        <td className="px-3 py-2.5 text-right font-mono">{m.damagedQty}</td>
                        <td className="px-3 py-2.5 text-right font-mono font-extrabold text-ink">
                          {m.totalQty}
                        </td>
                        <td className="px-3 py-2.5 max-w-[200px] truncate text-ink-soft" title={m.notes || ""}>
                          {m.notes || "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          {allowedTabs.includes("vale") ? (
                            <button
                              type="button"
                              onClick={() => {
                                setVoucherTypeFilter("ALL");
                                setSelectedFolio(m.folio);
                                handleSelectTab("vale");
                              }}
                              className="inline-flex items-center gap-1 rounded-full border border-brand/30 bg-brand/5 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-brand hover:bg-brand hover:text-white transition-colors"
                            >
                              <FileCheck2 className="h-3 w-3" />
                              Ver vale
                            </button>
                          ) : (
                            <span className="text-[10px] text-ink-soft/40">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="overflow-hidden border-transparent shadow-layered">
            <div className="px-4 py-3 border-b border-brand/40 bg-brand rounded-t-card flex items-center justify-between">
              <h2 className="text-[10px] font-bold uppercase tracking-widest text-white flex items-center gap-2">
                <Users className="h-3.5 w-3.5" />
                Reporte por Responsable — Costo por Precio Unitario c/IVA
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-white text-[9px] font-bold text-brand">
                {data.responsibleSummary.length}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="h-10 bg-canvas/40 border-b border-line text-[10px] font-bold uppercase tracking-wider text-ink-soft whitespace-nowrap">
                    <th className="px-3">Responsable</th>
                    <th className="px-3 text-right">Movimientos</th>
                    <th className="px-3 text-right">Unid. entradas</th>
                    <th className="px-3 text-right">Costo entradas</th>
                    <th className="px-3 text-right">Unid. salidas</th>
                    <th className="px-3 text-right">Costo salidas</th>
                    <th className="px-3 text-right">Unid. bajas</th>
                    <th className="px-3 text-right">Costo bajas</th>
                    <th className="px-3 text-right">Adeudo (salidas − entradas)</th>
                    <th className="px-3 text-center">Estatus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5">
                  {data.responsibleSummary.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-12 text-center text-ink-soft/60 italic text-[11px] font-bold uppercase">
                        Sin movimientos para generar reporte por responsable
                      </td>
                    </tr>
                  ) : (
                    data.responsibleSummary.map((r) => (
                      <tr key={r.responsible} className="hover:bg-brand-mint/15 bg-white">
                        <td className="px-3 py-2.5 font-bold text-ink whitespace-nowrap">
                          {r.responsible}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">{r.movementsCount}</td>
                        <td className="px-3 py-2.5 text-right font-mono">{r.entriesUnits}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-emerald-700">
                          {formatMxn(r.entriesCost)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">{r.exitsUnits}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-amber-700">
                          {formatMxn(r.exitsCost)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">{r.bajasUnits}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-danger">
                          {formatMxn(r.bajasCost)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-extrabold">
                          {formatMxn(r.debtAmount)}
                        </td>
                        <td className="px-3 py-2.5 text-center whitespace-nowrap">
                          <Badge
                            variant={r.status === "CON ADEUDO" ? "danger" : "success"}
                            className="rounded-full px-2.5 py-0.5 text-[9px] font-extrabold tracking-widest"
                          >
                            {r.status}
                          </Badge>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: FORMATO VALE                                                   */}
      {/* ===================================================================== */}
      {activeTab === "vale" && (
        <div className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-xl border border-line bg-white p-4 shadow-xs print:hidden">
            <div className="flex flex-wrap items-center gap-3">
              {/* Filtro por tipo de vale */}
              <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-line bg-canvas/50 p-1">
                {(
                  [
                    { id: "ALL", label: "Todos", count: data.movements.length },
                    {
                      id: "ENTRADA",
                      label: "Entradas",
                      count: data.movements.filter((m) => m.type === "ENTRADA").length,
                    },
                    {
                      id: "SALIDA",
                      label: "Salidas",
                      count: data.movements.filter((m) => m.type === "SALIDA").length,
                    },
                    {
                      id: "BAJA",
                      label: "Bajas",
                      count: data.movements.filter((m) => m.type === "BAJA").length,
                    },
                  ] as const
                ).map((opt) => {
                  const active = voucherTypeFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setVoucherTypeFilter(opt.id)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider transition-colors",
                        active
                          ? "bg-brand text-white shadow-xs"
                          : "text-ink-soft hover:text-brand hover:bg-white",
                      )}
                    >
                      <span>{opt.label}</span>
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.2 text-[9px] font-extrabold",
                          active ? "bg-white/20 text-white" : "bg-white text-ink-soft",
                        )}
                      >
                        {opt.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="text-[10px] font-bold uppercase tracking-widest text-ink-soft">
                  No. de Vale:
                </label>
                <select
                  value={activeVoucher?.folio ?? ""}
                  onChange={(e) => setSelectedFolio(e.target.value)}
                  disabled={filteredVoucherMovements.length === 0}
                  className="h-9 min-w-[240px] rounded-md border border-amber-300 bg-amber-50 px-3 text-xs font-mono font-bold text-ink outline-none disabled:opacity-50"
                >
                  {filteredVoucherMovements.length === 0 ? (
                    <option value="">Sin vales de este tipo</option>
                  ) : (
                    filteredVoucherMovements.map((m) => (
                      <option key={m.id} value={m.folio}>
                        {m.folio} · {m.type} · {m.sku} ({m.responsible || "Sin resp."})
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            {activeVoucher && (
              <Button
                type="button"
                onClick={() => window.print()}
                className="h-9 px-5 text-[10px] font-bold uppercase tracking-widest gap-2 bg-brand text-white hover:bg-brand-accent shrink-0 self-start lg:self-auto"
              >
                <Printer className="h-4 w-4" />
                Imprimir Vale
              </Button>
            )}
          </div>

          {!activeVoucher ? (
            <Card className="p-12 text-center text-ink-soft/70">
              <FileCheck2 className="h-10 w-10 mx-auto mb-2 opacity-40" />
              <p className="text-sm font-bold text-ink">No hay movimientos disponibles para generar un vale</p>
              <p className="text-xs mt-1">
                Registra una entrada, salida o baja en la pestaña «Entradas y salidas» para consultar e imprimir su vale oficial.
              </p>
            </Card>
          ) : (
            <Card className="p-6 sm:p-8 border border-line bg-white shadow-sm max-w-4xl mx-auto print:shadow-none print:border-black/30">
              <div className="border-b-2 border-brand pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-ink-soft">
                    {data.condominiumName} · Control de Almacén
                  </p>
                  <h2 className="text-xl sm:text-2xl font-black text-brand uppercase tracking-tight">
                    VALE DE ENTRADA / SALIDA DE ALMACÉN
                  </h2>
                </div>
                <div className="text-left sm:text-right">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-ink-soft">
                    No. de Vale
                  </p>
                  <p className="text-lg font-mono font-black text-brand">
                    {activeVoucher.folio}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-5 text-xs border-b border-line">
                <div className="rounded-lg bg-canvas/40 border border-line/60 p-3">
                  <span className="block text-[10px] font-bold uppercase tracking-widest text-ink-soft">
                    Tipo de movimiento
                  </span>
                  <span className="mt-1 inline-block font-extrabold text-sm text-ink">
                    {activeVoucher.type}
                  </span>
                </div>
                <div className="rounded-lg bg-canvas/40 border border-line/60 p-3">
                  <span className="block text-[10px] font-bold uppercase tracking-widest text-ink-soft">
                    Fecha
                  </span>
                  <span className="mt-1 inline-block font-bold text-sm text-ink uppercase">
                    {formatDateShort(activeVoucher.date)}
                  </span>
                </div>
                <div className="rounded-lg bg-canvas/40 border border-line/60 p-3">
                  <span className="block text-[10px] font-bold uppercase tracking-widest text-ink-soft">
                    SKU
                  </span>
                  <span className="mt-1 inline-block font-mono font-extrabold text-sm text-brand">
                    {activeVoucher.sku}
                  </span>
                </div>
                <div className="rounded-lg bg-canvas/40 border border-line/60 p-3">
                  <span className="block text-[10px] font-bold uppercase tracking-widest text-ink-soft">
                    Descripción
                  </span>
                  <span className="mt-1 inline-block font-bold text-sm text-ink">
                    {activeVoucher.description}
                  </span>
                </div>
                <div className="rounded-lg bg-canvas/40 border border-line/60 p-3">
                  <span className="block text-[10px] font-bold uppercase tracking-widest text-ink-soft">
                    Área / Proyecto
                  </span>
                  <span className="mt-1 inline-block font-semibold text-sm text-ink">
                    {activeVoucher.areaOrProject || "—"}
                  </span>
                </div>
                <div className="rounded-lg bg-canvas/40 border border-line/60 p-3">
                  <span className="block text-[10px] font-bold uppercase tracking-widest text-ink-soft">
                    Responsable
                  </span>
                  <span className="mt-1 inline-block font-bold text-sm text-ink">
                    {activeVoucher.responsible || "(Sin responsable)"}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-5 py-5 border-b border-line">
                <div className="md:col-span-7 overflow-hidden rounded-lg border border-line">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-brand text-white text-[10px] font-bold uppercase tracking-widest">
                        <th className="px-4 py-2.5">Condición</th>
                        <th className="px-4 py-2.5 text-right">Cantidad</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/60">
                      <tr>
                        <td className="px-4 py-2 font-semibold">Bueno</td>
                        <td className="px-4 py-2 text-right font-mono font-bold">{activeVoucher.goodQty}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2 font-semibold">Regular</td>
                        <td className="px-4 py-2 text-right font-mono font-bold">{activeVoucher.regularQty}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2 font-semibold">Extraviado</td>
                        <td className="px-4 py-2 text-right font-mono font-bold">{activeVoucher.lostQty}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2 font-semibold">Dañado</td>
                        <td className="px-4 py-2 text-right font-mono font-bold">{activeVoucher.damagedQty}</td>
                      </tr>
                      <tr className="bg-canvas/70 font-extrabold">
                        <td className="px-4 py-2.5 uppercase tracking-wider text-brand">Total</td>
                        <td className="px-4 py-2.5 text-right font-mono text-sm text-brand">
                          {activeVoucher.totalQty}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="md:col-span-5 space-y-3">
                  <div className="rounded-lg border border-line bg-sky-50/50 p-4">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-ink-soft">
                      Stock actual del SKU
                    </p>
                    <p className="text-3xl font-mono font-black text-brand mt-1">
                      {activeVoucher.skuCurrentStock}
                    </p>
                  </div>
                  <div className="rounded-lg border border-line bg-canvas/40 p-4">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-ink-soft mb-1.5">
                      Estado del SKU
                    </p>
                    <Badge
                      variant={statusBadgeVariant(activeVoucher.skuStatus)}
                      className="rounded-full px-3 py-1 text-[10px] font-extrabold tracking-widest"
                    >
                      {activeVoucher.skuStatus}
                    </Badge>
                  </div>
                </div>
              </div>

              <div className="py-4 border-b border-line">
                <p className="text-[10px] font-bold uppercase tracking-widest text-ink-soft mb-1">
                  Observaciones
                </p>
                <p className="text-xs text-ink min-h-[32px]">
                  {activeVoucher.notes || "Sin observaciones adicionales."}
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 pt-12 pb-2 text-center">
                {["Entregó", "Recibió", "Autorizó", "Vo. Bo. Almacén"].map((role) => (
                  <div key={role} className="space-y-1">
                    <div className="border-t border-ink/50 pt-2">
                      <p className="text-[11px] font-bold text-ink">{role}</p>
                      <p className="text-[10px] text-ink-soft">Nombre y firma</p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* MODAL: EDITAR CAMPOS OPERATIVOS DEL INVENTARIO */}
      <Modal
        isOpen={Boolean(editingItem)}
        onClose={() => setEditingItem(null)}
        title={editingItem ? `Editar inventario · ${editingItem.sku}` : "Editar inventario"}
        size="lg"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setEditingItem(null)}
              className="h-8 text-[10px] font-bold uppercase"
            >
              Cancelar
            </Button>
            <Button
              disabled={isPending}
              onClick={handleSaveItem}
              className="h-8 px-6 text-[10px] font-bold uppercase"
            >
              {isPending ? "Guardando..." : "Guardar cambios"}
            </Button>
          </>
        }
      >
        {editingItem && (
          <div className="space-y-4 pt-2">
            <div className="rounded-lg border border-line bg-canvas/50 p-3 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div>
                <span className="block text-[9px] font-bold uppercase tracking-widest text-ink-soft">SKU (permanente)</span>
                <span className="font-mono font-extrabold text-brand">{editingItem.sku}</span>
              </div>
              <div className="sm:col-span-2">
                <span className="block text-[9px] font-bold uppercase tracking-widest text-ink-soft">Descripción (solo lectura)</span>
                <span className="font-bold text-ink">{editingItem.description}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Proveedor"
                value={editSupplier}
                onChange={(e) => setEditSupplier(e.target.value)}
                placeholder="Ej. Home Depot"
              />
              <Input
                label="Fecha entrada"
                type="date"
                value={editEntryDate}
                onChange={(e) => setEditEntryDate(e.target.value)}
              />
            </div>

            <Input
              label="Quién lo solicitó"
              value={editRequestedBy}
              onChange={(e) => setEditRequestedBy(e.target.value)}
              placeholder="Ej. Oficina de administración"
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Input
                label="Cantidad"
                type="number"
                min="0"
                step="1"
                value={editQuantity}
                onChange={(e) => setEditQuantity(e.target.value)}
              />
              <Input
                label="Unidad"
                value={editUnit}
                onChange={(e) => setEditUnit(e.target.value)}
                placeholder="Pieza, Caja, Litro..."
              />
              <Input
                label="Stock mínimo"
                type="number"
                min="0"
                step="1"
                value={editMinStock}
                onChange={(e) => setEditMinStock(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Depreciación (%)"
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={editDepreciationPct}
                onChange={(e) => setEditDepreciationPct(e.target.value)}
              />
              {editPreview && (
                <div className="rounded-lg border border-sky-200 bg-sky-50/50 p-3 text-xs space-y-1">
                  <p className="text-[9px] font-bold uppercase tracking-widest text-brand">
                    Vista previa calculada
                  </p>
                  <p>
                    IVA incluido: <strong className="font-mono">{formatMxn(editPreview.ivaIncluded)}</strong> · s/IVA:{" "}
                    <strong className="font-mono">{formatMxn(editPreview.unitCostWithoutIva)}</strong>
                  </p>
                  <p>
                    Costo actual: <strong className="font-mono text-brand">{formatMxn(editPreview.currentCost)}</strong> · Reponer:{" "}
                    <strong className="font-mono">{editPreview.restockQty}</strong>
                  </p>
                </div>
              )}
            </div>

            {editError && (
              <div className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-xs font-bold text-danger">
                {editError}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* MODAL: REGISTRAR MOVIMIENTO */}
      <Modal
        isOpen={isMoveModalOpen}
        onClose={() => setIsMoveModalOpen(false)}
        title="Registrar Movimiento de Almacén"
        size="lg"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setIsMoveModalOpen(false)}
              className="h-8 text-[10px] font-bold uppercase"
            >
              Cancelar
            </Button>
            <Button
              disabled={isPending || moveTotalPreview <= 0 || !moveItemId}
              onClick={handleCreateMovement}
              className="h-8 px-6 text-[10px] font-bold uppercase"
            >
              {isPending ? "Registrando..." : "Registrar movimiento"}
            </Button>
          </>
        }
      >
        <div className="space-y-4 pt-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold uppercase tracking-widest text-ink-soft/70 leading-none">
                Tipo de movimiento
              </label>
              <select
                value={moveType}
                onChange={(e) => setMoveType(e.target.value as WarehouseMovementType)}
                className="h-9 w-full rounded-md border border-line bg-card px-3 text-[13px] font-medium outline-none"
              >
                <option value="ENTRADA">ENTRADA (Folio VE-SV-...)</option>
                <option value="SALIDA">SALIDA (Folio VS-SV-...)</option>
                <option value="BAJA">BAJA (Folio VB-SV-...)</option>
              </select>
            </div>
            <Input
              label="Fecha"
              type="date"
              value={moveDate}
              onChange={(e) => setMoveDate(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-bold uppercase tracking-widest text-ink-soft/70 leading-none">
              SKU
            </label>
            <select
              value={moveItemId}
              onChange={(e) => setMoveItemId(e.target.value)}
              className="h-9 w-full rounded-md border border-line bg-card px-3 text-[13px] font-medium outline-none"
            >
              {data.inventoryRows.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.sku} — {row.description} (Stock actual: {row.currentStock})
                </option>
              ))}
            </select>
            {selectedMoveItem && (
              <p className="text-[11px] text-ink-soft">
                Stock disponible actual: <strong className="font-mono text-ink">{selectedMoveItem.currentStock}</strong> · Estado:{" "}
                <strong>{selectedMoveItem.status}</strong>
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Área / Proyecto"
              value={moveArea}
              onChange={(e) => setMoveArea(e.target.value)}
              placeholder="Ej. Mantenimiento"
            />
            <Input
              label="Responsable"
              value={moveResponsible}
              onChange={(e) => setMoveResponsible(e.target.value)}
              placeholder="Nombre del responsable"
            />
          </div>

          <div className="space-y-2 pt-2 border-t border-line/50">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-ink-soft">
                Cantidades por condición
              </span>
              <span className="text-xs font-mono font-extrabold text-brand">
                Total: {moveTotalPreview}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Input
                label="Bueno"
                type="number"
                min="0"
                step="1"
                value={moveGood}
                onChange={(e) => setMoveGood(e.target.value)}
              />
              <Input
                label="Regular"
                type="number"
                min="0"
                step="1"
                value={moveRegular}
                onChange={(e) => setMoveRegular(e.target.value)}
              />
              <Input
                label="Extraviado"
                type="number"
                min="0"
                step="1"
                value={moveLost}
                onChange={(e) => setMoveLost(e.target.value)}
              />
              <Input
                label="Dañado"
                type="number"
                min="0"
                step="1"
                value={moveDamaged}
                onChange={(e) => setMoveDamaged(e.target.value)}
              />
            </div>
          </div>

          <Textarea
            label="Observaciones"
            value={moveNotes}
            onChange={(e) => setMoveNotes(e.target.value)}
            placeholder="Notas del movimiento..."
            className="min-h-14"
          />

          {moveError && (
            <div className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-xs font-bold text-danger">
              {moveError}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
