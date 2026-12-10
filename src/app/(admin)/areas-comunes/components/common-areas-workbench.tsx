"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ClipboardList,
  DollarSign,
  Edit3,
  Globe,
  History,
  Layers,
  MapPin,
  Plus,
  Search,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/shared/utils/cn";
import {
  PAYMENT_STATUS_LABELS,
  REFUND_STATUS_LABELS,
  REQUEST_STATUS_LABELS,
  SUGGESTED_COMMON_AREAS,
  type CommonAreaCatalogDTO,
  type CommonAreaPaymentStatus,
  type CommonAreaRefundStatus,
  type CommonAreaRequestDTO,
  type CommonAreaRequestStatus,
  type CommonAreasAdminDashboardData,
} from "@/modules/common-areas/domain/common-areas";
import { computeCalendarAdminMetrics } from "@/modules/common-areas/domain/common-area-rules";
import {
  createAdminCommonAreaRequestAction,
  createCommonAreaAuthRoleAction,
  createCommonAreaUsageTypeAction,
  saveCommonAreaCatalogAction,
  toggleCommonAreaAuthRoleAction,
  toggleCommonAreaCatalogAction,
  toggleCommonAreaUsageTypeAction,
  updateAdminCommonAreaRequestAction,
} from "../actions";

type ActiveTab = "catalogos" | "solicitudes" | "calendario";

interface CommonAreasWorkbenchProps {
  data: CommonAreasAdminDashboardData;
  canCreate: boolean;
  canUpdate: boolean;
}

const MONTH_NAMES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

const WEEKDAY_SHORT = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

function formatMxn(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDateShort(isoDate: string | null): string {
  if (!isoDate) return "—";
  try {
    return new Date(`${isoDate.slice(0, 10)}T00:00:00.000Z`).toLocaleDateString("es-MX", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  } catch {
    return isoDate;
  }
}

function statusBadgeVariant(
  status: CommonAreaRequestStatus,
): "success" | "brand" | "warning" | "danger" | "outline" {
  switch (status) {
    case "APROBADA":
      return "success";
    case "PENDIENTE":
      return "warning";
    case "RECHAZADA":
    case "CANCELADA":
      return "danger";
    case "FINALIZADA":
      return "brand";
    default:
      return "outline";
  }
}

function paymentBadgeVariant(
  status: CommonAreaPaymentStatus,
): "success" | "warning" | "danger" {
  switch (status) {
    case "PAGADO":
      return "success";
    case "RECHAZADO":
      return "danger";
    default:
      return "warning";
  }
}

function getTodayIso(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function CommonAreasWorkbench({
  data,
  canCreate,
  canUpdate,
}: CommonAreasWorkbenchProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<ActiveTab>("solicitudes");
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // ---- Filtros de Catálogos ----
  const [catSearch, setCatSearch] = useState("");
  const [catLocationFilter, setCatLocationFilter] = useState("ALL");
  const [catAreaFilter, setCatAreaFilter] = useState("ALL");

  // ---- Modal Catálogo Área Común ----
  const [areaModalOpen, setAreaModalOpen] = useState(false);
  const [editingArea, setEditingArea] = useState<CommonAreaCatalogDTO | null>(null);
  const [areaForm, setAreaForm] = useState({
    locationName: "",
    name: "",
    defaultAuthRoleId: "",
    maxCapacity: "",
    feeAmount: "",
    depositAmount: "",
    allowedStartTime: "",
    allowedEndTime: "",
    usageRules: "",
  });

  // ---- Mini formularios Roles & Tipos de uso ----
  const [newRoleName, setNewRoleName] = useState("");
  const [newUsageTypeName, setNewUsageTypeName] = useState("");

  // ---- Filtros de Solicitudes ----
  const [reqSearch, setReqSearch] = useState("");
  const [reqLocationFilter, setReqLocationFilter] = useState("ALL");
  const [reqAreaFilter, setReqAreaFilter] = useState("ALL");
  const [reqStatusFilter, setReqStatusFilter] = useState<string>("ALL");
  const [reqSourceFilter, setReqSourceFilter] = useState<string>("ALL");
  const [reqPage, setReqPage] = useState(1);

  // ---- Modal Solicitud ----
  const [reqModalOpen, setReqModalOpen] = useState(false);
  const [editingReq, setEditingReq] = useState<CommonAreaRequestDTO | null>(null);
  const [reqForm, setReqForm] = useState({
    locationName: "",
    commonAreaId: "",
    usageTypeId: "",
    privateAreaId: "",
    requesterName: "",
    requesterContact: "",
    requestDate: getTodayIso(),
    usageDate: getTodayIso(),
    startTime: "10:00",
    endTime: "12:00",
    attendeesCount: "",
    status: "PENDIENTE" as CommonAreaRequestStatus,
    authRoleId: "",
    reviewDate: "",
    adminNotes: "",
    costAmount: "",
    paymentStatus: "PENDIENTE" as CommonAreaPaymentStatus,
    depositAmount: "",
    refundStatus: "NO_APLICABLE" as CommonAreaRefundStatus,
  });

  // ---- Calendario ----
  const todayIso = getTodayIso();
  const [calYear, setCalYear] = useState(() => Number.parseInt(todayIso.slice(0, 4), 10));
  const [calMonth, setCalMonth] = useState(() => Number.parseInt(todayIso.slice(5, 7), 10) - 1);
  const [calLocationFilter, setCalLocationFilter] = useState("ALL");
  const [calAreaFilter, setCalAreaFilter] = useState("ALL");

  // Listas dinámicas derivadas de los catálogos reales
  const distinctLocations = useMemo(() => {
    const set = new Set<string>();
    for (const a of data.commonAreas) set.add(a.locationName);
    for (const r of data.requests) set.add(r.locationName);
    return Array.from(set).sort((a, b) => a.localeCompare(b, "es-MX", { numeric: true }));
  }, [data.commonAreas, data.requests]);

  const distinctAreaNames = useMemo(() => {
    const set = new Set<string>();
    for (const a of data.commonAreas) set.add(a.name);
    for (const r of data.requests) set.add(r.commonAreaName);
    return Array.from(set).sort((a, b) => a.localeCompare(b, "es-MX"));
  }, [data.commonAreas, data.requests]);

  // ---- Datos filtrados: Catálogos ----
  const filteredCatalogAreas = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    return data.commonAreas.filter((a) => {
      if (catLocationFilter !== "ALL" && a.locationName !== catLocationFilter) return false;
      if (catAreaFilter !== "ALL" && a.name !== catAreaFilter) return false;
      if (
        q &&
        !`${a.locationName} ${a.name} ${a.defaultAuthRoleName ?? ""} ${a.usageRules ?? ""}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data.commonAreas, catLocationFilter, catAreaFilter, catSearch]);

  // ---- Datos filtrados: Solicitudes ----
  const filteredRequests = useMemo(() => {
    const q = reqSearch.trim().toLowerCase();
    return data.requests.filter((r) => {
      if (reqLocationFilter !== "ALL" && r.locationName !== reqLocationFilter) return false;
      if (reqAreaFilter !== "ALL" && r.commonAreaName !== reqAreaFilter) return false;
      if (reqStatusFilter !== "ALL" && r.status !== reqStatusFilter) return false;
      if (reqSourceFilter !== "ALL" && r.source !== reqSourceFilter) return false;
      if (
        q &&
        !`${r.folio} ${r.locationName} ${r.commonAreaName} ${r.requesterName} ${r.requesterContact ?? ""} ${r.privateAreaLabel ?? ""} ${r.usageTypeName ?? ""}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [
    data.requests,
    reqSearch,
    reqLocationFilter,
    reqAreaFilter,
    reqStatusFilter,
    reqSourceFilter,
  ]);

  const pageSize = 20;
  const totalPages = Math.max(1, Math.ceil(filteredRequests.length / pageSize));
  const safePage = Math.min(reqPage, totalPages);
  const paginatedRequests = filteredRequests.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  // ---- Datos filtrados: Calendario ----
  const monthPrefix = `${calYear}-${String(calMonth + 1).padStart(2, "0")}`;
  const calendarMonthRequests = useMemo(() => {
    return data.requests
      .filter((r) => {
        if (!r.usageDate.startsWith(monthPrefix)) return false;
        if (calLocationFilter !== "ALL" && r.locationName !== calLocationFilter) return false;
        if (calAreaFilter !== "ALL" && r.commonAreaName !== calAreaFilter) return false;
        return true;
      })
      .sort((a, b) =>
        a.usageDate === b.usageDate
          ? a.startTime.localeCompare(b.startTime)
          : a.usageDate.localeCompare(b.usageDate),
      );
  }, [data.requests, monthPrefix, calLocationFilter, calAreaFilter]);

  const calendarMetrics = useMemo(
    () => computeCalendarAdminMetrics(calendarMonthRequests),
    [calendarMonthRequests],
  );

  const areaSummaryMonth = useMemo(() => {
    const map = new Map<string, { area: string; count: number; amount: number }>();
    for (const r of calendarMonthRequests) {
      const key = `${r.locationName} · ${r.commonAreaName}`;
      const cur = map.get(key) ?? { area: key, count: 0, amount: 0 };
      cur.count += 1;
      if (r.status !== "RECHAZADA" && r.status !== "CANCELADA" && r.costAmount) {
        cur.amount += r.costAmount;
      }
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [calendarMonthRequests]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(Date.UTC(calYear, calMonth, 1));
    const startWeekday = firstDay.getUTCDay();
    const daysInMonth = new Date(Date.UTC(calYear, calMonth + 1, 0)).getUTCDate();
    const cells: Array<{ day: number | null; iso: string | null }> = [];
    for (let i = 0; i < startWeekday; i++) cells.push({ day: null, iso: null });
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        day: d,
        iso: `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
      });
    }
    while (cells.length % 7 !== 0) cells.push({ day: null, iso: null });
    return cells;
  }, [calYear, calMonth]);

  const requestsByDay = useMemo(() => {
    const map = new Map<string, CommonAreaRequestDTO[]>();
    for (const r of calendarMonthRequests) {
      const list = map.get(r.usageDate) ?? [];
      list.push(r);
      map.set(r.usageDate, list);
    }
    return map;
  }, [calendarMonthRequests]);

  // ---- Handlers Catálogo ----
  const openCreateAreaModal = () => {
    setEditingArea(null);
    setAreaForm({
      locationName: distinctLocations[0] ?? data.condominiumName,
      name: "",
      defaultAuthRoleId: data.authRoles.find((r) => r.isActive)?.id ?? "",
      maxCapacity: "",
      feeAmount: "",
      depositAmount: "",
      allowedStartTime: "",
      allowedEndTime: "",
      usageRules: "",
    });
    setAreaModalOpen(true);
  };

  const openEditAreaModal = (area: CommonAreaCatalogDTO) => {
    setEditingArea(area);
    setAreaForm({
      locationName: area.locationName,
      name: area.name,
      defaultAuthRoleId: area.defaultAuthRoleId ?? "",
      maxCapacity: area.maxCapacity !== null ? String(area.maxCapacity) : "",
      feeAmount: area.feeAmount !== null ? String(area.feeAmount) : "",
      depositAmount: area.depositAmount !== null ? String(area.depositAmount) : "",
      allowedStartTime: area.allowedStartTime ?? "",
      allowedEndTime: area.allowedEndTime ?? "",
      usageRules: area.usageRules ?? "",
    });
    setAreaModalOpen(true);
  };

  const handleSaveArea = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await saveCommonAreaCatalogAction({
        id: editingArea?.id,
        locationName: areaForm.locationName,
        name: areaForm.name,
        defaultAuthRoleId: areaForm.defaultAuthRoleId || null,
        maxCapacity: areaForm.maxCapacity.trim()
          ? Number.parseInt(areaForm.maxCapacity, 10)
          : null,
        feeAmount: areaForm.feeAmount.trim()
          ? Number.parseFloat(areaForm.feeAmount)
          : null,
        depositAmount: areaForm.depositAmount.trim()
          ? Number.parseFloat(areaForm.depositAmount)
          : null,
        allowedStartTime: areaForm.allowedStartTime.trim() || null,
        allowedEndTime: areaForm.allowedEndTime.trim() || null,
        usageRules: areaForm.usageRules.trim() || null,
        isActive: editingArea?.isActive ?? true,
      });
      if (res.ok) {
        setAreaModalOpen(false);
        setFeedback({
          type: "success",
          text: editingArea
            ? "Área común actualizada correctamente."
            : "Área común agregada al catálogo.",
        });
        router.refresh();
      } else {
        setFeedback({ type: "error", text: res.error });
      }
    });
  };

  // ---- Handlers Solicitud ----
  const availableAreasForReqLocation = useMemo(() => {
    if (!reqForm.locationName) return data.commonAreas;
    return data.commonAreas.filter((a) => a.locationName === reqForm.locationName);
  }, [data.commonAreas, reqForm.locationName]);

  const openCreateRequestModal = () => {
    const firstActiveArea = data.commonAreas.find((a) => a.isActive) ?? data.commonAreas[0];
    setEditingReq(null);
    setReqForm({
      locationName: firstActiveArea?.locationName ?? "",
      commonAreaId: firstActiveArea?.id ?? "",
      usageTypeId: data.usageTypes.find((t) => t.isActive)?.id ?? "",
      privateAreaId: "",
      requesterName: "",
      requesterContact: "",
      requestDate: getTodayIso(),
      usageDate: getTodayIso(),
      startTime: firstActiveArea?.allowedStartTime ?? "10:00",
      endTime: "12:00",
      attendeesCount: "",
      status: "PENDIENTE",
      authRoleId: firstActiveArea?.defaultAuthRoleId ?? "",
      reviewDate: "",
      adminNotes: "",
      costAmount: firstActiveArea?.feeAmount !== null && firstActiveArea?.feeAmount !== undefined
        ? String(firstActiveArea.feeAmount)
        : "",
      paymentStatus: "PENDIENTE",
      depositAmount:
        firstActiveArea?.depositAmount !== null && firstActiveArea?.depositAmount !== undefined
          ? String(firstActiveArea.depositAmount)
          : "",
      refundStatus: "NO_APLICABLE",
    });
    setReqModalOpen(true);
  };

  const openEditRequestModal = (req: CommonAreaRequestDTO) => {
    setEditingReq(req);
    setReqForm({
      locationName: req.locationName,
      commonAreaId: req.commonAreaId,
      usageTypeId: req.usageTypeId ?? "",
      privateAreaId: req.privateAreaId ?? "",
      requesterName: req.requesterName,
      requesterContact: req.requesterContact ?? "",
      requestDate: req.requestDate,
      usageDate: req.usageDate,
      startTime: req.startTime,
      endTime: req.endTime,
      attendeesCount: req.attendeesCount !== null ? String(req.attendeesCount) : "",
      status: req.status,
      authRoleId: req.authRoleId ?? "",
      reviewDate: req.reviewDate ?? "",
      adminNotes: req.adminNotes ?? "",
      costAmount: req.costAmount !== null ? String(req.costAmount) : "",
      paymentStatus: req.paymentStatus,
      depositAmount: req.depositAmount !== null ? String(req.depositAmount) : "",
      refundStatus: req.refundStatus,
    });
    setReqModalOpen(true);
  };

  const handleSaveRequest = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const payload = {
        commonAreaId: reqForm.commonAreaId,
        usageTypeId: reqForm.usageTypeId || null,
        privateAreaId: reqForm.privateAreaId || null,
        requesterName: reqForm.requesterName,
        requesterContact: reqForm.requesterContact || null,
        requestDate: reqForm.requestDate,
        usageDate: reqForm.usageDate,
        startTime: reqForm.startTime,
        endTime: reqForm.endTime,
        attendeesCount: reqForm.attendeesCount.trim()
          ? Number.parseInt(reqForm.attendeesCount, 10)
          : null,
        status: reqForm.status,
        authRoleId: reqForm.authRoleId || null,
        reviewDate: reqForm.reviewDate.trim() || null,
        adminNotes: reqForm.adminNotes.trim() || null,
        costAmount: reqForm.costAmount.trim() ? Number.parseFloat(reqForm.costAmount) : null,
        paymentStatus: reqForm.paymentStatus,
        depositAmount: reqForm.depositAmount.trim()
          ? Number.parseFloat(reqForm.depositAmount)
          : null,
        refundStatus: reqForm.refundStatus,
      };

      const res = editingReq
        ? await updateAdminCommonAreaRequestAction(editingReq.id, payload)
        : await createAdminCommonAreaRequestAction(payload);

      if (res.ok) {
        setReqModalOpen(false);
        const baseText = editingReq
          ? `Solicitud ${res.folio} actualizada correctamente.`
          : `Solicitud ${res.folio} creada correctamente.`;
        setFeedback({
          type: "success",
          text: res.pendingConflictWarning
            ? `${baseText} ${res.pendingConflictWarning}`
            : baseText,
        });
        router.refresh();
      } else {
        setFeedback({ type: "error", text: res.error });
      }
    });
  };

  const stepMonth = (delta: number) => {
    const next = new Date(Date.UTC(calYear, calMonth + delta, 1));
    setCalYear(next.getUTCFullYear());
    setCalMonth(next.getUTCMonth());
  };

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={cn(
            "flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-bold",
            feedback.type === "success"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-danger/30 bg-danger/5 text-danger",
          )}
        >
          <span className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Navegación en 3 secciones principales */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-1.5 rounded-2xl bg-canvas border border-line/80 shadow-xs">
        {(
          [
            {
              id: "solicitudes" as const,
              label: `Solicitudes (${data.requests.length})`,
              icon: ClipboardList,
            },
            {
              id: "calendario" as const,
              label: "Calendario",
              icon: CalendarIcon,
            },
            {
              id: "catalogos" as const,
              label: `Catálogos (${data.commonAreas.length})`,
              icon: Layers,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "flex items-center justify-center gap-2 h-11 px-4 rounded-xl text-xs font-extrabold uppercase tracking-widest transition-all cursor-pointer",
                active
                  ? "bg-brand text-white shadow-md"
                  : "text-ink-soft hover:text-ink hover:bg-white/70",
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* ===================== PESTAÑA 1: CATÁLOGOS ===================== */}
      {activeTab === "catalogos" && (
        <div className="space-y-6">
          <Card className="border-transparent shadow-layered overflow-hidden">
            <CardHeader className="px-5 py-4 border-b border-brand/30 bg-brand text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <CardTitle className="text-xs font-extrabold uppercase tracking-widest text-white flex items-center gap-2">
                <MapPin className="h-4 w-4 text-[#e5c58d]" />
                Catálogo de Condominios / Ubicaciones y Áreas Comunes
              </CardTitle>
              {canCreate && (
                <Button
                  type="button"
                  onClick={openCreateAreaModal}
                  className="h-9 px-4 rounded-full bg-[#e5c58d] text-brand-deep hover:bg-white text-[10px] font-extrabold uppercase tracking-widest gap-1.5"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Nueva área común
                </Button>
              )}
            </CardHeader>

            <CardContent className="p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="relative">
                  <Search className="h-4 w-4 text-ink-soft absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    value={catSearch}
                    onChange={(e) => setCatSearch(e.target.value)}
                    placeholder="Buscar ubicación, área o reglas..."
                    className="pl-9 h-10"
                  />
                </div>
                <select
                  value={catLocationFilter}
                  onChange={(e) => setCatLocationFilter(e.target.value)}
                  className="h-10 rounded-lg border border-line bg-white px-3 text-xs font-semibold text-ink"
                >
                  <option value="ALL">Condominio / ubicación: Todos</option>
                  {distinctLocations.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
                <select
                  value={catAreaFilter}
                  onChange={(e) => setCatAreaFilter(e.target.value)}
                  className="h-10 rounded-lg border border-line bg-white px-3 text-xs font-semibold text-ink"
                >
                  <option value="ALL">Área común: Todos</option>
                  {distinctAreaNames.map((areaName) => (
                    <option key={areaName} value={areaName}>
                      {areaName}
                    </option>
                  ))}
                </select>
              </div>

              {filteredCatalogAreas.length === 0 ? (
                <div className="rounded-xl border border-dashed border-line bg-canvas/40 p-10 text-center space-y-2">
                  <p className="text-sm font-bold text-ink">
                    No hay áreas comunes configuradas con los filtros actuales
                  </p>
                  <p className="text-xs text-ink-soft max-w-md mx-auto">
                    Agrega las relaciones reales de Condominio / ubicación y Área común. Las
                    áreas sugeridas no se activan automáticamente hasta que las configures.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="h-10 bg-canvas/50 border-b border-line text-[10px] font-bold uppercase tracking-widest text-ink-soft">
                        <th className="px-3">Condominio / ubicación</th>
                        <th className="px-3">Área común</th>
                        <th className="px-3">Rol autorización</th>
                        <th className="px-3">Aforo</th>
                        <th className="px-3">Cuota / Depósito</th>
                        <th className="px-3">Horario permitido</th>
                        <th className="px-3">Estado</th>
                        {canUpdate && <th className="px-3 text-right">Acciones</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/60">
                      {filteredCatalogAreas.map((area) => (
                        <tr key={area.id} className="hover:bg-canvas/40">
                          <td className="px-3 py-3 font-bold text-ink">{area.locationName}</td>
                          <td className="px-3 py-3 font-bold text-brand">{area.name}</td>
                          <td className="px-3 py-3 text-ink-soft">
                            {area.defaultAuthRoleName ?? "Sin asignar"}
                          </td>
                          <td className="px-3 py-3 tabular-nums">
                            {area.maxCapacity !== null ? `${area.maxCapacity} pers.` : "Sin configurar"}
                          </td>
                          <td className="px-3 py-3 tabular-nums">
                            <span className="block">Cuota: {formatMxn(area.feeAmount)}</span>
                            <span className="text-[11px] text-ink-soft">
                              Depósito: {formatMxn(area.depositAmount)}
                            </span>
                          </td>
                          <td className="px-3 py-3 tabular-nums text-ink-soft">
                            {area.allowedStartTime && area.allowedEndTime
                              ? `${area.allowedStartTime} - ${area.allowedEndTime}`
                              : "Sin configurar"}
                          </td>
                          <td className="px-3 py-3">
                            <Badge variant={area.isActive ? "success" : "outline"}>
                              {area.isActive ? "Disponible" : "Inactiva"}
                            </Badge>
                          </td>
                          {canUpdate && (
                            <td className="px-3 py-3 text-right whitespace-nowrap space-x-2">
                              <Button
                                type="button"
                                variant="outline"
                                onClick={() => openEditAreaModal(area)}
                                className="h-8 px-3 text-[10px] font-bold uppercase"
                              >
                                <Edit3 className="h-3.5 w-3.5 mr-1" />
                                Editar
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                disabled={isPending}
                                onClick={() => {
                                  startTransition(async () => {
                                    const res = await toggleCommonAreaCatalogAction(
                                      area.id,
                                      !area.isActive,
                                    );
                                    if (res.ok) router.refresh();
                                    else setFeedback({ type: "error", text: res.error });
                                  });
                                }}
                                className="h-8 px-3 text-[10px] font-bold uppercase"
                              >
                                {area.isActive ? "Desactivar" : "Activar"}
                              </Button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Subcatálogos configurables: Roles de autorización y Tipos de uso */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <Card className="border-line/70 shadow-xs">
              <CardHeader className="px-5 py-3.5 border-b border-line bg-canvas/40">
                <CardTitle className="text-xs font-extrabold uppercase tracking-widest text-brand flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4" />
                  Roles de autorización
                </CardTitle>
              </CardHeader>
              <CardContent className="p-5 space-y-3">
                {canCreate && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!newRoleName.trim()) return;
                      startTransition(async () => {
                        const res = await createCommonAreaAuthRoleAction(newRoleName);
                        if (res.ok) {
                          setNewRoleName("");
                          router.refresh();
                        } else {
                          setFeedback({ type: "error", text: res.error });
                        }
                      });
                    }}
                    className="flex gap-2"
                  >
                    <Input
                      value={newRoleName}
                      onChange={(e) => setNewRoleName(e.target.value)}
                      placeholder="Nuevo rol (ej. Comité de vigilancia)"
                      className="h-9 text-xs"
                    />
                    <Button type="submit" disabled={isPending} className="h-9 px-4 text-[10px] font-bold uppercase bg-brand text-white">
                      Agregar
                    </Button>
                  </form>
                )}
                <div className="divide-y divide-line/60">
                  {data.authRoles.map((role) => (
                    <div key={role.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <span className={cn("font-semibold", !role.isActive && "line-through text-ink-soft")}>
                        {role.name}
                      </span>
                      {canUpdate && (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() =>
                            startTransition(async () => {
                              const res = await toggleCommonAreaAuthRoleAction(role.id, !role.isActive);
                              if (res.ok) router.refresh();
                              else setFeedback({ type: "error", text: res.error });
                            })
                          }
                          className="text-[10px] font-bold uppercase text-brand hover:underline"
                        >
                          {role.isActive ? "Desactivar" : "Activar"}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="border-line/70 shadow-xs">
              <CardHeader className="px-5 py-3.5 border-b border-line bg-canvas/40">
                <CardTitle className="text-xs font-extrabold uppercase tracking-widest text-brand flex items-center gap-2">
                  <Layers className="h-4 w-4" />
                  Tipos de uso
                </CardTitle>
              </CardHeader>
              <CardContent className="p-5 space-y-3">
                {canCreate && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!newUsageTypeName.trim()) return;
                      startTransition(async () => {
                        const res = await createCommonAreaUsageTypeAction(newUsageTypeName);
                        if (res.ok) {
                          setNewUsageTypeName("");
                          router.refresh();
                        } else {
                          setFeedback({ type: "error", text: res.error });
                        }
                      });
                    }}
                    className="flex gap-2"
                  >
                    <Input
                      value={newUsageTypeName}
                      onChange={(e) => setNewUsageTypeName(e.target.value)}
                      placeholder="Nuevo tipo de uso (ej. Taller)"
                      className="h-9 text-xs"
                    />
                    <Button type="submit" disabled={isPending} className="h-9 px-4 text-[10px] font-bold uppercase bg-brand text-white">
                      Agregar
                    </Button>
                  </form>
                )}
                <div className="divide-y divide-line/60">
                  {data.usageTypes.map((ut) => (
                    <div key={ut.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <span className={cn("font-semibold", !ut.isActive && "line-through text-ink-soft")}>
                        {ut.name}
                      </span>
                      {canUpdate && (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() =>
                            startTransition(async () => {
                              const res = await toggleCommonAreaUsageTypeAction(ut.id, !ut.isActive);
                              if (res.ok) router.refresh();
                              else setFeedback({ type: "error", text: res.error });
                            })
                          }
                          className="text-[10px] font-bold uppercase text-brand hover:underline"
                        >
                          {ut.isActive ? "Desactivar" : "Activar"}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* ===================== PESTAÑA 2: SOLICITUDES ===================== */}
      {activeTab === "solicitudes" && (
        <Card className="border-transparent shadow-layered overflow-hidden">
          <CardHeader className="px-5 py-4 border-b border-brand/30 bg-brand text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <CardTitle className="text-xs font-extrabold uppercase tracking-widest text-white flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-[#e5c58d]" />
              Solicitudes de Áreas Comunes ({filteredRequests.length})
            </CardTitle>
            {canCreate && (
              <Button
                type="button"
                onClick={openCreateRequestModal}
                disabled={data.commonAreas.length === 0}
                className="h-9 px-4 rounded-full bg-[#e5c58d] text-brand-deep hover:bg-white text-[10px] font-extrabold uppercase tracking-widest gap-1.5"
              >
                <Plus className="h-3.5 w-3.5" />
                Nueva solicitud
              </Button>
            )}
          </CardHeader>

          <CardContent className="p-5 space-y-4">
            {data.commonAreas.length === 0 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 font-semibold">
                Primero configura al menos un área común en la pestaña <strong>Catálogos</strong>{" "}
                para poder registrar o recibir solicitudes.
              </div>
            )}

            {/* Filtros */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <div className="relative">
                <Search className="h-4 w-4 text-ink-soft absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={reqSearch}
                  onChange={(e) => {
                    setReqSearch(e.target.value);
                    setReqPage(1);
                  }}
                  placeholder="Folio, residente, área..."
                  className="pl-9 h-9 text-xs"
                />
              </div>
              <select
                value={reqLocationFilter}
                onChange={(e) => {
                  setReqLocationFilter(e.target.value);
                  setReqPage(1);
                }}
                className="h-9 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold"
              >
                <option value="ALL">Ubicación: Todas</option>
                {distinctLocations.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
              <select
                value={reqAreaFilter}
                onChange={(e) => {
                  setReqAreaFilter(e.target.value);
                  setReqPage(1);
                }}
                className="h-9 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold"
              >
                <option value="ALL">Área común: Todas</option>
                {distinctAreaNames.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              <select
                value={reqStatusFilter}
                onChange={(e) => {
                  setReqStatusFilter(e.target.value);
                  setReqPage(1);
                }}
                className="h-9 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold"
              >
                <option value="ALL">Estado: Todos</option>
                {(Object.keys(REQUEST_STATUS_LABELS) as CommonAreaRequestStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {REQUEST_STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
              <select
                value={reqSourceFilter}
                onChange={(e) => {
                  setReqSourceFilter(e.target.value);
                  setReqPage(1);
                }}
                className="h-9 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold"
              >
                <option value="ALL">Origen: Todos</option>
                <option value="MINISITIO">Minisitio (Residente)</option>
                <option value="ADMIN">Administración</option>
              </select>
            </div>

            {/* Tabla escritorio */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="h-10 bg-canvas/50 border-b border-line text-[10px] font-bold uppercase tracking-widest text-ink-soft">
                    <th className="px-3">Folio / Origen</th>
                    <th className="px-3">Condominio / Área</th>
                    <th className="px-3">Solicitante / Unidad</th>
                    <th className="px-3">Fecha y Horario</th>
                    <th className="px-3">Asistentes / Aforo</th>
                    <th className="px-3">Estado / Autorización</th>
                    <th className="px-3">Finanzas (Costo / Depósito)</th>
                    <th className="px-3">Controles automáticos</th>
                    <th className="px-3 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {paginatedRequests.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-ink-soft italic">
                        Sin solicitudes para los filtros seleccionados.
                      </td>
                    </tr>
                  ) : (
                    paginatedRequests.map((r) => (
                      <tr key={r.id} className="hover:bg-canvas/40 align-top">
                        <td className="px-3 py-3 whitespace-nowrap">
                          <span className="font-mono font-extrabold text-brand block">
                            {r.folio}
                          </span>
                          <Badge
                            variant={r.source === "MINISITIO" ? "brand" : "outline"}
                            className="mt-1 text-[9px] px-2 py-0.5 inline-flex items-center gap-1"
                          >
                            {r.source === "MINISITIO" && <Globe className="h-2.5 w-2.5" />}
                            {r.source === "MINISITIO" ? "Minisitio" : "Admin"}
                          </Badge>
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-bold text-ink">{r.commonAreaName}</p>
                          <p className="text-[11px] text-ink-soft">{r.locationName}</p>
                          {r.usageTypeName && (
                            <span className="text-[10px] text-brand font-semibold">
                              {r.usageTypeName}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-bold text-ink">{r.requesterName}</p>
                          {r.privateAreaLabel && (
                            <p className="text-[11px] font-semibold text-brand">
                              {r.privateAreaLabel}
                            </p>
                          )}
                          {r.requesterContact && (
                            <p className="text-[11px] text-ink-soft">{r.requesterContact}</p>
                          )}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap tabular-nums">
                          <p className="font-bold text-ink">{formatDateShort(r.usageDate)}</p>
                          <p className="text-[11px] text-ink-soft">
                            {r.startTime} - {r.endTime}
                          </p>
                          <p className="text-[10px] text-ink-soft/80">
                            Sol.: {formatDateShort(r.requestDate)}
                          </p>
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-bold tabular-nums">
                            {r.attendeesCount !== null ? `${r.attendeesCount} pers.` : "—"}
                          </p>
                          <span
                            className={cn(
                              "text-[10px] font-semibold block",
                              r.capacityControl.isOk ? "text-ink-soft" : "text-danger",
                            )}
                          >
                            {r.capacityControl.label}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <Badge variant={statusBadgeVariant(r.status)}>
                            {REQUEST_STATUS_LABELS[r.status]}
                          </Badge>
                          <p className="text-[11px] text-ink-soft mt-1">
                            {r.authRoleName ?? "Sin responsable"}
                          </p>
                          {r.reviewDate && (
                            <p className="text-[10px] text-ink-soft/80">
                              Rev.: {formatDateShort(r.reviewDate)}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap tabular-nums">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold">{formatMxn(r.costAmount)}</span>
                            <Badge variant={paymentBadgeVariant(r.paymentStatus)} className="text-[9px]">
                              {PAYMENT_STATUS_LABELS[r.paymentStatus]}
                            </Badge>
                          </div>
                          <p className="text-[11px] text-ink-soft mt-1">
                            Dep.: {formatMxn(r.depositAmount)} · Dev.:{" "}
                            <strong>{REFUND_STATUS_LABELS[r.refundStatus]}</strong>
                          </p>
                        </td>
                        <td className="px-3 py-3 space-y-1">
                          <span
                            className={cn(
                              "block text-[10px] font-bold",
                              r.conflictControl.code === "SIN_CRUCE"
                                ? "text-emerald-700"
                                : r.conflictControl.approvedConflictingFolios.length > 0
                                  ? "text-danger"
                                  : "text-amber-700",
                            )}
                          >
                            • {r.conflictControl.label}
                          </span>
                          <span
                            className={cn(
                              "block text-[10px] font-semibold",
                              r.scheduleControl.isOk ? "text-ink-soft" : "text-amber-700",
                            )}
                          >
                            • Horario: {r.scheduleControl.label}
                          </span>
                          <span
                            className={cn(
                              "block text-[10px] font-semibold",
                              r.dateControl.isOk ? "text-ink-soft" : "text-amber-700",
                            )}
                          >
                            • Fechas: {r.dateControl.label}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => openEditRequestModal(r)}
                            className="h-8 px-3 text-[10px] font-bold uppercase"
                          >
                            {canUpdate ? "Revisar / Editar" : "Ver detalle"}
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Tarjetas móvil / tablet */}
            <div className="lg:hidden space-y-3">
              {paginatedRequests.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-line bg-white p-4 space-y-2.5 shadow-xs text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono font-extrabold text-brand">{r.folio}</span>
                      <p className="font-bold text-ink text-sm">
                        {r.commonAreaName} · {r.locationName}
                      </p>
                      <p className="text-ink-soft">
                        {r.requesterName} {r.privateAreaLabel ? `(${r.privateAreaLabel})` : ""}
                      </p>
                    </div>
                    <Badge variant={statusBadgeVariant(r.status)}>
                      {REQUEST_STATUS_LABELS[r.status]}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap gap-3 text-[11px] text-ink-soft">
                    <span>
                      {formatDateShort(r.usageDate)} · {r.startTime}-{r.endTime}
                    </span>
                    <span>Costo: {formatMxn(r.costAmount)} ({PAYMENT_STATUS_LABELS[r.paymentStatus]})</span>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-line/60">
                    <span
                      className={cn(
                        "text-[11px] font-bold",
                        r.conflictControl.code === "SIN_CRUCE"
                          ? "text-emerald-700"
                          : "text-danger",
                      )}
                    >
                      {r.conflictControl.label}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => openEditRequestModal(r)}
                      className="h-8 px-3 text-[10px] font-bold uppercase"
                    >
                      {canUpdate ? "Revisar / Editar" : "Ver"}
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-2 border-t border-line/60 text-xs">
                <span className="text-ink-soft">
                  Página {safePage} de {totalPages}
                </span>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={safePage <= 1}
                    onClick={() => setReqPage((p) => Math.max(1, p - 1))}
                    className="h-8 px-3 text-[10px] uppercase font-bold"
                  >
                    Anterior
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={safePage >= totalPages}
                    onClick={() => setReqPage((p) => Math.min(totalPages, p + 1))}
                    className="h-8 px-3 text-[10px] uppercase font-bold"
                  >
                    Siguiente
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* ===================== PESTAÑA 3: CALENDARIO ===================== */}
      {activeTab === "calendario" && (
        <div className="space-y-5">
          {/* Controles de mes y filtros */}
          <Card className="border-line/70 shadow-xs">
            <CardContent className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => stepMonth(-1)}
                  className="h-9 w-9 p-0 rounded-full"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <h2 className="min-w-[180px] text-center text-sm sm:text-base font-extrabold uppercase tracking-tight text-brand">
                  {MONTH_NAMES[calMonth]} {calYear}
                </h2>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => stepMonth(1)}
                  className="h-9 w-9 p-0 rounded-full"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select
                  value={calLocationFilter}
                  onChange={(e) => setCalLocationFilter(e.target.value)}
                  className="h-9 rounded-lg border border-line bg-white px-3 text-xs font-semibold"
                >
                  <option value="ALL">Condominio / ubicación: Todos</option>
                  {distinctLocations.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
                <select
                  value={calAreaFilter}
                  onChange={(e) => setCalAreaFilter(e.target.value)}
                  className="h-9 rounded-lg border border-line bg-white px-3 text-xs font-semibold"
                >
                  <option value="ALL">Área común: Todos</option>
                  {distinctAreaNames.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
            </CardContent>
          </Card>

          {/* 7 Indicadores administrativos */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {[
              { label: "Solicitudes", value: String(calendarMetrics.totalRequests), icon: ClipboardList },
              { label: "Aprobadas", value: String(calendarMetrics.approvedCount), icon: CheckCircle2 },
              { label: "Pendientes", value: String(calendarMetrics.pendingCount), icon: Clock },
              { label: "Rech. / Canc.", value: String(calendarMetrics.rejectedOrCancelledCount), icon: X },
              { label: "Asistentes", value: String(calendarMetrics.totalAttendees), icon: Users },
              { label: "Cobrado", value: formatMxn(calendarMetrics.collectedAmount), icon: DollarSign },
              { label: "Por cobrar", value: formatMxn(calendarMetrics.pendingAmount), icon: DollarSign },
            ].map((kpi) => {
              const Icon = kpi.icon;
              return (
                <Card key={kpi.label} className="border-line/70 shadow-xs">
                  <CardContent className="p-3.5 space-y-1">
                    <span className="text-[9px] font-extrabold uppercase tracking-widest text-ink-soft flex items-center gap-1">
                      <Icon className="h-3 w-3 text-brand" />
                      {kpi.label}
                    </span>
                    <p className="text-base font-extrabold text-ink tabular-nums">{kpi.value}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Grid mensual + Resumen por área */}
          <div className="grid grid-cols-1 xl:grid-cols-[1fr_280px] gap-5">
            <Card className="border-transparent shadow-layered overflow-hidden">
              <div className="grid grid-cols-7 bg-brand text-white text-center text-[10px] font-bold uppercase tracking-widest py-2.5">
                {WEEKDAY_SHORT.map((d) => (
                  <div key={d}>{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 divide-x divide-y divide-line/60 bg-white">
                {calendarCells.map((cell, idx) => {
                  const dayItems = cell.iso ? (requestsByDay.get(cell.iso) ?? []) : [];
                  return (
                    <div
                      key={idx}
                      className={cn(
                        "min-h-[96px] p-1.5 space-y-1",
                        !cell.day && "bg-canvas/40",
                        cell.iso === todayIso && "bg-brand-mint/10",
                      )}
                    >
                      {cell.day && (
                        <div className="flex items-center justify-between">
                          <span
                            className={cn(
                              "text-[11px] font-extrabold tabular-nums",
                              cell.iso === todayIso ? "text-brand" : "text-ink-soft",
                            )}
                          >
                            {cell.day}
                          </span>
                          {dayItems.length > 0 && (
                            <span className="text-[9px] font-bold text-brand">
                              {dayItems.length}
                            </span>
                          )}
                        </div>
                      )}
                      {dayItems.slice(0, 3).map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => openEditRequestModal(ev)}
                          className={cn(
                            "w-full text-left truncate rounded px-1.5 py-0.5 text-[10px] font-bold transition-opacity hover:opacity-80 cursor-pointer",
                            ev.status === "APROBADA" && "bg-emerald-100 text-emerald-900",
                            ev.status === "PENDIENTE" && "bg-amber-100 text-amber-950",
                            (ev.status === "RECHAZADA" || ev.status === "CANCELADA") &&
                              "bg-rose-100 text-rose-900 line-through",
                            ev.status === "FINALIZADA" && "bg-slate-200 text-slate-800",
                          )}
                          title={`${ev.folio} · ${ev.startTime}-${ev.endTime} ${ev.commonAreaName}`}
                        >
                          {ev.startTime} {ev.commonAreaName}
                        </button>
                      ))}
                      {dayItems.length > 3 && (
                        <span className="block text-[9px] font-bold text-ink-soft pl-1">
                          +{dayItems.length - 3} más
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </Card>

            <Card className="border-line/70 shadow-xs h-fit">
              <CardHeader className="px-4 py-3 border-b border-line bg-canvas/40">
                <CardTitle className="text-[11px] font-extrabold uppercase tracking-widest text-brand">
                  Resumen por área común
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-2.5 text-xs">
                {areaSummaryMonth.length === 0 ? (
                  <p className="text-ink-soft italic">Sin reservas este mes.</p>
                ) : (
                  areaSummaryMonth.map((item) => (
                    <div
                      key={item.area}
                      className="flex items-center justify-between gap-2 pb-2 border-b border-line/50 last:border-0"
                    >
                      <div>
                        <p className="font-bold text-ink">{item.area}</p>
                        <p className="text-[11px] text-ink-soft">
                          {item.count} solicitud{item.count === 1 ? "" : "es"}
                        </p>
                      </div>
                      <span className="font-bold text-brand tabular-nums">
                        {formatMxn(item.amount)}
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          {/* Tabla de detalle mensual */}
          <Card className="border-transparent shadow-layered overflow-hidden">
            <CardHeader className="px-5 py-3.5 border-b border-brand/30 bg-brand text-white">
              <CardTitle className="text-xs font-extrabold uppercase tracking-widest text-white">
                Detalle del mes ({calendarMonthRequests.length})
              </CardTitle>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="h-10 bg-canvas/50 border-b border-line text-[10px] font-bold uppercase tracking-widest text-ink-soft">
                    <th className="px-3">Folio</th>
                    <th className="px-3">Fecha de uso</th>
                    <th className="px-3">Horario</th>
                    <th className="px-3">Área común</th>
                    <th className="px-3">Área privativa</th>
                    <th className="px-3">Tipo de uso</th>
                    <th className="px-3">Solicitante</th>
                    <th className="px-3">Estado</th>
                    <th className="px-3">Pago</th>
                    <th className="px-3 text-right">Detalle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {calendarMonthRequests.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-10 text-center text-ink-soft italic">
                        Sin solicitudes para el mes y filtros seleccionados.
                      </td>
                    </tr>
                  ) : (
                    calendarMonthRequests.map((r) => (
                      <tr key={r.id} className="hover:bg-canvas/40">
                        <td className="px-3 py-2.5 font-mono font-bold text-brand">{r.folio}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap">{formatDateShort(r.usageDate)}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                          {r.startTime} - {r.endTime}
                        </td>
                        <td className="px-3 py-2.5 font-semibold">
                          {r.commonAreaName}{" "}
                          <span className="text-ink-soft">({r.locationName})</span>
                        </td>
                        <td className="px-3 py-2.5">{r.privateAreaLabel ?? "—"}</td>
                        <td className="px-3 py-2.5">{r.usageTypeName ?? "—"}</td>
                        <td className="px-3 py-2.5 font-semibold">{r.requesterName}</td>
                        <td className="px-3 py-2.5">
                          <Badge variant={statusBadgeVariant(r.status)}>
                            {REQUEST_STATUS_LABELS[r.status]}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge variant={paymentBadgeVariant(r.paymentStatus)}>
                            {PAYMENT_STATUS_LABELS[r.paymentStatus]}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => openEditRequestModal(r)}
                            className="h-7 px-2.5 text-[10px] font-bold uppercase"
                          >
                            Abrir
                          </Button>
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

      {/* ===================== MODAL: CREAR / EDITAR ÁREA COMÚN ===================== */}
      {areaModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="w-full max-w-xl rounded-2xl bg-white shadow-2xl overflow-hidden my-8">
            <div className="px-5 py-4 bg-brand text-white flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-widest">
                {editingArea ? "Editar área común" : "Configurar nueva área común"}
              </h3>
              <button type="button" onClick={() => setAreaModalOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveArea} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Condominio / ubicación *
                  </label>
                  <Input
                    required
                    value={areaForm.locationName}
                    onChange={(e) => setAreaForm({ ...areaForm, locationName: e.target.value })}
                    placeholder="Ej. E1, E2, Val'Quirico"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Nombre del área común *
                  </label>
                  <Input
                    required
                    value={areaForm.name}
                    onChange={(e) => setAreaForm({ ...areaForm, name: e.target.value })}
                    placeholder="Selecciona sugerencia o escribe nombre"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="font-bold uppercase text-[10px] text-ink-soft block">
                  Sugerencias rápidas (opcional)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {SUGGESTED_COMMON_AREAS.map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => setAreaForm({ ...areaForm, name: sug })}
                      className={cn(
                        "px-2.5 py-1 rounded-full border text-[10px] font-bold transition-colors",
                        areaForm.name === sug
                          ? "bg-brand text-white border-brand"
                          : "bg-canvas border-line text-ink-soft hover:border-brand",
                      )}
                    >
                      {sug}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Rol de autorización predeterminado
                  </label>
                  <select
                    value={areaForm.defaultAuthRoleId}
                    onChange={(e) =>
                      setAreaForm({ ...areaForm, defaultAuthRoleId: e.target.value })
                    }
                    className="w-full h-10 rounded-lg border border-line bg-white px-3 text-xs"
                  >
                    <option value="">Sin asignar</option>
                    {data.authRoles
                      .filter((r) => r.isActive)
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Aforo máximo (opcional)
                  </label>
                  <Input
                    type="number"
                    min={1}
                    value={areaForm.maxCapacity}
                    onChange={(e) => setAreaForm({ ...areaForm, maxCapacity: e.target.value })}
                    placeholder="Sin configurar"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Costo / cuota MXN (opcional)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min={0}
                    value={areaForm.feeAmount}
                    onChange={(e) => setAreaForm({ ...areaForm, feeAmount: e.target.value })}
                    placeholder="Sin configurar"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Depósito requerido MXN (opcional)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min={0}
                    value={areaForm.depositAmount}
                    onChange={(e) => setAreaForm({ ...areaForm, depositAmount: e.target.value })}
                    placeholder="Sin configurar"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Horario permitido inicio
                  </label>
                  <Input
                    type="time"
                    value={areaForm.allowedStartTime}
                    onChange={(e) =>
                      setAreaForm({ ...areaForm, allowedStartTime: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Horario permitido fin
                  </label>
                  <Input
                    type="time"
                    value={areaForm.allowedEndTime}
                    onChange={(e) => setAreaForm({ ...areaForm, allowedEndTime: e.target.value })}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-bold uppercase text-[10px] text-ink-soft">
                  Condiciones / restricciones de uso
                </label>
                <textarea
                  rows={2}
                  value={areaForm.usageRules}
                  onChange={(e) => setAreaForm({ ...areaForm, usageRules: e.target.value })}
                  className="w-full rounded-lg border border-line p-2.5 text-xs"
                  placeholder="Reglamento o condiciones aplicables..."
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-line">
                <Button type="button" variant="outline" onClick={() => setAreaModalOpen(false)}>
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={isPending}
                  className="bg-brand text-white hover:bg-brand-accent gap-1.5"
                >
                  <Check className="h-4 w-4" />
                  {isPending ? "Guardando..." : "Guardar"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================== MODAL: CREAR / REVISAR SOLICITUD ===================== */}
      {reqModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="w-full max-w-3xl rounded-2xl bg-white shadow-2xl overflow-hidden my-8">
            <div className="px-5 py-4 bg-brand text-white flex items-center justify-between">
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-widest">
                  {editingReq ? `Solicitud ${editingReq.folio}` : "Nueva solicitud manual"}
                </h3>
                {editingReq && (
                  <span className="text-[10px] text-white/80">
                    Origen: {editingReq.source === "MINISITIO" ? "Minisitio (Residente)" : "Administración"}
                  </span>
                )}
              </div>
              <button type="button" onClick={() => setReqModalOpen(false)}>
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveRequest} className="p-5 space-y-4 text-xs max-h-[82vh] overflow-y-auto">
              {/* Controles calculados en tiempo de edición */}
              {editingReq && (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 rounded-xl border border-line bg-canvas/50 p-3">
                  <div>
                    <span className="text-[9px] font-bold uppercase text-ink-soft block">Cruce</span>
                    <span
                      className={cn(
                        "font-extrabold",
                        editingReq.conflictControl.code === "SIN_CRUCE"
                          ? "text-emerald-700"
                          : editingReq.conflictControl.approvedConflictingFolios.length > 0
                            ? "text-danger"
                            : "text-amber-700",
                      )}
                    >
                      {editingReq.conflictControl.label}
                    </span>
                  </div>
                  <div>
                    <span className="text-[9px] font-bold uppercase text-ink-soft block">Horario</span>
                    <span className={editingReq.scheduleControl.isOk ? "font-bold text-ink" : "font-bold text-amber-700"}>
                      {editingReq.scheduleControl.label}
                    </span>
                  </div>
                  <div>
                    <span className="text-[9px] font-bold uppercase text-ink-soft block">Fechas</span>
                    <span className={editingReq.dateControl.isOk ? "font-bold text-ink" : "font-bold text-amber-700"}>
                      {editingReq.dateControl.label}
                    </span>
                  </div>
                  <div>
                    <span className="text-[9px] font-bold uppercase text-ink-soft block">Aforo</span>
                    <span className={editingReq.capacityControl.isOk ? "font-bold text-ink" : "font-bold text-danger"}>
                      {editingReq.capacityControl.label}
                    </span>
                  </div>
                </div>
              )}

              {/* Observaciones originales del residente (solo lectura) */}
              {editingReq?.residentNotes && (
                <div className="rounded-xl border border-brand/20 bg-brand/5 p-3">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-brand block mb-1">
                    Observaciones originales del residente (no modificables)
                  </span>
                  <p className="text-ink">{editingReq.residentNotes}</p>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Condominio / ubicación *
                  </label>
                  <select
                    required
                    value={reqForm.locationName}
                    onChange={(e) => {
                      const nextLoc = e.target.value;
                      const firstArea = data.commonAreas.find((a) => a.locationName === nextLoc);
                      setReqForm({
                        ...reqForm,
                        locationName: nextLoc,
                        commonAreaId: firstArea?.id ?? "",
                      });
                    }}
                    className="w-full h-9 rounded-lg border border-line bg-white px-2.5 text-xs"
                  >
                    <option value="">Seleccionar...</option>
                    {distinctLocations.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Área común *
                  </label>
                  <select
                    required
                    value={reqForm.commonAreaId}
                    onChange={(e) => {
                      const area = data.commonAreas.find((a) => a.id === e.target.value);
                      setReqForm({
                        ...reqForm,
                        commonAreaId: e.target.value,
                        authRoleId: reqForm.authRoleId || area?.defaultAuthRoleId || "",
                      });
                    }}
                    className="w-full h-9 rounded-lg border border-line bg-white px-2.5 text-xs"
                  >
                    <option value="">Seleccionar...</option>
                    {availableAreasForReqLocation.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} {!a.isActive ? "(Inactiva)" : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Tipo de uso
                  </label>
                  <select
                    value={reqForm.usageTypeId}
                    onChange={(e) => setReqForm({ ...reqForm, usageTypeId: e.target.value })}
                    className="w-full h-9 rounded-lg border border-line bg-white px-2.5 text-xs"
                  >
                    <option value="">Sin especificar</option>
                    {data.usageTypes
                      .filter((t) => t.isActive || t.id === reqForm.usageTypeId)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Área privativa
                  </label>
                  <select
                    value={reqForm.privateAreaId}
                    onChange={(e) => setReqForm({ ...reqForm, privateAreaId: e.target.value })}
                    className="w-full h-9 rounded-lg border border-line bg-white px-2.5 text-xs"
                  >
                    <option value="">Sin asignar</option>
                    {data.privateAreas.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Nombre del solicitante *
                  </label>
                  <Input
                    required
                    value={reqForm.requesterName}
                    onChange={(e) => setReqForm({ ...reqForm, requesterName: e.target.value })}
                    className="h-9"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Contacto
                  </label>
                  <Input
                    value={reqForm.requesterContact}
                    onChange={(e) => setReqForm({ ...reqForm, requesterContact: e.target.value })}
                    placeholder="Teléfono o correo"
                    className="h-9"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Fecha solicitud *
                  </label>
                  <Input
                    type="date"
                    required
                    value={reqForm.requestDate}
                    onChange={(e) => setReqForm({ ...reqForm, requestDate: e.target.value })}
                    className="h-9"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Fecha de uso *
                  </label>
                  <Input
                    type="date"
                    required
                    value={reqForm.usageDate}
                    onChange={(e) => setReqForm({ ...reqForm, usageDate: e.target.value })}
                    className="h-9"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Hora inicio *
                  </label>
                  <Input
                    type="time"
                    required
                    value={reqForm.startTime}
                    onChange={(e) => setReqForm({ ...reqForm, startTime: e.target.value })}
                    className="h-9"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Hora fin *
                  </label>
                  <Input
                    type="time"
                    required
                    value={reqForm.endTime}
                    onChange={(e) => setReqForm({ ...reqForm, endTime: e.target.value })}
                    className="h-9"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Asistentes
                  </label>
                  <Input
                    type="number"
                    min={1}
                    value={reqForm.attendeesCount}
                    onChange={(e) => setReqForm({ ...reqForm, attendeesCount: e.target.value })}
                    className="h-9"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-line/60">
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Estado *
                  </label>
                  <select
                    value={reqForm.status}
                    onChange={(e) =>
                      setReqForm({ ...reqForm, status: e.target.value as CommonAreaRequestStatus })
                    }
                    className="w-full h-9 rounded-lg border border-line bg-white px-2.5 text-xs font-bold"
                  >
                    {(Object.keys(REQUEST_STATUS_LABELS) as CommonAreaRequestStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {REQUEST_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Responsable de autorización
                  </label>
                  <select
                    value={reqForm.authRoleId}
                    onChange={(e) => setReqForm({ ...reqForm, authRoleId: e.target.value })}
                    className="w-full h-9 rounded-lg border border-line bg-white px-2.5 text-xs"
                  >
                    <option value="">Sin asignar</option>
                    {data.authRoles
                      .filter((r) => r.isActive || r.id === reqForm.authRoleId)
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Fecha de revisión
                  </label>
                  <Input
                    type="date"
                    value={reqForm.reviewDate}
                    onChange={(e) => setReqForm({ ...reqForm, reviewDate: e.target.value })}
                    className="h-9"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Costo MXN
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min={0}
                    value={reqForm.costAmount}
                    onChange={(e) => setReqForm({ ...reqForm, costAmount: e.target.value })}
                    className="h-9"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Pago
                  </label>
                  <select
                    value={reqForm.paymentStatus}
                    onChange={(e) =>
                      setReqForm({
                        ...reqForm,
                        paymentStatus: e.target.value as CommonAreaPaymentStatus,
                      })
                    }
                    className="w-full h-9 rounded-lg border border-line bg-white px-2.5 text-xs"
                  >
                    {(Object.keys(PAYMENT_STATUS_LABELS) as CommonAreaPaymentStatus[]).map((ps) => (
                      <option key={ps} value={ps}>
                        {PAYMENT_STATUS_LABELS[ps]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Depósito MXN
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min={0}
                    value={reqForm.depositAmount}
                    onChange={(e) => setReqForm({ ...reqForm, depositAmount: e.target.value })}
                    className="h-9"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold uppercase text-[10px] text-ink-soft">
                    Devolución de pago
                  </label>
                  <select
                    value={reqForm.refundStatus}
                    onChange={(e) =>
                      setReqForm({
                        ...reqForm,
                        refundStatus: e.target.value as CommonAreaRefundStatus,
                      })
                    }
                    className="w-full h-9 rounded-lg border border-line bg-white px-2.5 text-xs"
                  >
                    {(Object.keys(REFUND_STATUS_LABELS) as CommonAreaRefundStatus[]).map((rs) => (
                      <option key={rs} value={rs}>
                        {REFUND_STATUS_LABELS[rs]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-bold uppercase text-[10px] text-ink-soft">
                  Observaciones administrativas
                </label>
                <textarea
                  rows={2}
                  value={reqForm.adminNotes}
                  onChange={(e) => setReqForm({ ...reqForm, adminNotes: e.target.value })}
                  className="w-full rounded-lg border border-line p-2.5 text-xs"
                />
              </div>

              {/* Historial de modificaciones */}
              {editingReq && editingReq.auditLogs.length > 0 && (
                <div className="rounded-xl border border-line bg-canvas/30 p-3 space-y-2">
                  <p className="text-[10px] font-extrabold uppercase tracking-widest text-ink-soft flex items-center gap-1.5">
                    <History className="h-3.5 w-3.5 text-brand" />
                    Historial de cambios
                  </p>
                  <div className="space-y-1.5 max-h-32 overflow-y-auto">
                    {editingReq.auditLogs.map((log) => (
                      <div key={log.id} className="text-[11px] flex justify-between gap-2">
                        <span>
                          <strong>{log.actorName}:</strong> {log.summary}
                        </span>
                        <span className="text-ink-soft whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString("es-MX", {
                            dateStyle: "short",
                            timeStyle: "short",
                            timeZone: "America/Mexico_City",
                          })}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-line">
                <Button type="button" variant="outline" onClick={() => setReqModalOpen(false)}>
                  Cerrar
                </Button>
                {(editingReq ? canUpdate : canCreate) && (
                  <Button
                    type="submit"
                    disabled={isPending}
                    className="bg-brand text-white hover:bg-brand-accent gap-1.5"
                  >
                    <Check className="h-4 w-4" />
                    {isPending ? "Guardando..." : "Guardar solicitud"}
                  </Button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
