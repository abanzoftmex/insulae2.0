"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ClipboardList,
  MapPin,
  Send,
  Users,
} from "lucide-react";
import {
  REQUEST_STATUS_LABELS,
  type ResidentCommonAreasPortalData,
} from "@/modules/common-areas/domain/common-areas";
import { createResidentCommonAreaRequestAction } from "@/app/(minisitio)/minisitio/_actions/common-areas";

type Tab = "solicitar" | "mis-solicitudes" | "calendario";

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
const WEEKDAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

function getTodayIso(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function formatDateShort(iso: string): string {
  try {
    return new Date(`${iso.slice(0, 10)}T00:00:00.000Z`).toLocaleDateString("es-MX", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  } catch {
    return iso;
  }
}

export function AreasComunesPortalView({
  data,
}: {
  data: ResidentCommonAreasPortalData;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<Tab>("solicitar");
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );

  const [form, setForm] = useState({
    commonAreaId: data.commonAreas[0]?.id ?? "",
    usageTypeId: data.usageTypes[0]?.id ?? "",
    privateAreaId: data.privateAreas.length === 1 ? data.privateAreas[0].id : "",
    requesterName: data.requesterDefaultName,
    requesterContact: data.requesterDefaultContact,
    usageDate: getTodayIso(),
    startTime: "10:00",
    endTime: "12:00",
    attendeesCount: "",
    residentNotes: "",
  });

  const selectedArea = useMemo(
    () => data.commonAreas.find((a) => a.id === form.commonAreaId) ?? null,
    [data.commonAreas, form.commonAreaId],
  );

  // Calendario (solo reservas APROBADAS, sin datos privados ni financieros)
  const todayIso = getTodayIso();
  const [calYear, setCalYear] = useState(() => Number.parseInt(todayIso.slice(0, 4), 10));
  const [calMonth, setCalMonth] = useState(() => Number.parseInt(todayIso.slice(5, 7), 10) - 1);
  const [calAreaFilter, setCalAreaFilter] = useState("ALL");

  const monthPrefix = `${calYear}-${String(calMonth + 1).padStart(2, "0")}`;
  const monthEvents = useMemo(() => {
    return data.approvedCalendar.filter((ev) => {
      if (!ev.usageDate.startsWith(monthPrefix)) return false;
      if (calAreaFilter !== "ALL" && ev.commonAreaId !== calAreaFilter) return false;
      return true;
    });
  }, [data.approvedCalendar, monthPrefix, calAreaFilter]);

  const eventsByDay = useMemo(() => {
    const map = new Map<string, typeof monthEvents>();
    for (const ev of monthEvents) {
      const list = map.get(ev.usageDate) ?? [];
      list.push(ev);
      map.set(ev.usageDate, list);
    }
    return map;
  }, [monthEvents]);

  const calendarCells = useMemo(() => {
    const first = new Date(Date.UTC(calYear, calMonth, 1));
    const startW = first.getUTCDay();
    const totalDays = new Date(Date.UTC(calYear, calMonth + 1, 0)).getUTCDate();
    const cells: Array<{ day: number | null; iso: string | null }> = [];
    for (let i = 0; i < startW; i++) cells.push({ day: null, iso: null });
    for (let d = 1; d <= totalDays; d++) {
      cells.push({
        day: d,
        iso: `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
      });
    }
    while (cells.length % 7 !== 0) cells.push({ day: null, iso: null });
    return cells;
  }, [calYear, calMonth]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await createResidentCommonAreaRequestAction({
        commonAreaId: form.commonAreaId,
        usageTypeId: form.usageTypeId || null,
        privateAreaId: form.privateAreaId || null,
        requesterName: form.requesterName,
        requesterContact: form.requesterContact || null,
        usageDate: form.usageDate,
        startTime: form.startTime,
        endTime: form.endTime,
        attendeesCount: form.attendeesCount.trim()
          ? Number.parseInt(form.attendeesCount, 10)
          : null,
        residentNotes: form.residentNotes.trim() || null,
        idempotencyKey,
      });

      if (res.ok) {
        setFeedback({
          type: "success",
          text: `Solicitud ${res.folio} enviada correctamente. Quedó registrada con estado Pendiente de revisión por Administración.`,
        });
        setForm((prev) => ({ ...prev, attendeesCount: "", residentNotes: "" }));
        setIdempotencyKey(
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        );
        setActiveTab("mis-solicitudes");
        router.refresh();
      } else {
        setFeedback({ type: "error", text: res.error });
      }
    });
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 py-4 px-2 sm:px-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-[#1f2f37] tracking-tight">
          Áreas comunes · {data.condominiumName}
        </h1>
        <p className="text-sm text-slate-600">
          Consulta las áreas disponibles, envía una solicitud de reserva y revisa el
          calendario de reservas aprobadas.
        </p>
      </div>

      {feedback && (
        <div
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.type === "success"
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-rose-300 bg-rose-50 text-rose-900"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5 text-emerald-700" />
          ) : (
            <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-rose-700" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Pestañas */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1.5 rounded-xl bg-slate-100 border border-slate-200">
        {(
          [
            { id: "solicitar" as const, label: "Solicitar área", icon: Send },
            {
              id: "mis-solicitudes" as const,
              label: `Mis solicitudes (${data.myRequests.length})`,
              icon: ClipboardList,
            },
            { id: "calendario" as const, label: "Calendario de reservas", icon: CalendarIcon },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`flex items-center justify-center gap-2 h-10 rounded-lg text-xs font-bold uppercase tracking-wider transition-all ${
                active
                  ? "bg-[#1f2f37] text-white shadow-sm"
                  : "text-slate-600 hover:bg-white hover:text-[#1f2f37]"
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: SOLICITAR ÁREA */}
      {activeTab === "solicitar" && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="px-5 py-4 bg-[#1f2f37] text-white">
            <h2 className="text-sm font-bold uppercase tracking-wider">
              Nueva solicitud de reserva
            </h2>
          </div>

          {data.commonAreas.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Aún no hay áreas comunes habilitadas para reservas en tu condominio.
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold uppercase text-slate-600">
                    Área común *
                  </label>
                  <select
                    required
                    value={form.commonAreaId}
                    onChange={(e) => setForm({ ...form, commonAreaId: e.target.value })}
                    className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    {data.commonAreas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.locationName} · {a.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold uppercase text-slate-600">
                    Tipo de uso
                  </label>
                  <select
                    value={form.usageTypeId}
                    onChange={(e) => setForm({ ...form, usageTypeId: e.target.value })}
                    className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="">Seleccionar...</option>
                    {data.usageTypes.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedArea && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 space-y-1.5">
                  <p className="font-bold text-[#1f2f37] flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5" />
                    {selectedArea.locationName} — {selectedArea.name}
                  </p>
                  <div className="flex flex-wrap gap-4">
                    {selectedArea.maxCapacity !== null && (
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5" /> Aforo máx.:{" "}
                        <strong>{selectedArea.maxCapacity} personas</strong>
                      </span>
                    )}
                    {selectedArea.allowedStartTime && selectedArea.allowedEndTime && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" /> Horario permitido:{" "}
                        <strong>
                          {selectedArea.allowedStartTime} - {selectedArea.allowedEndTime}
                        </strong>
                      </span>
                    )}
                  </div>
                  {selectedArea.usageRules && (
                    <p className="text-slate-600 pt-1">{selectedArea.usageRules}</p>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {data.privateAreas.length > 1 && (
                  <div className="space-y-1">
                    <label className="text-xs font-bold uppercase text-slate-600">
                      Área privativa *
                    </label>
                    <select
                      required
                      value={form.privateAreaId}
                      onChange={(e) => setForm({ ...form, privateAreaId: e.target.value })}
                      className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
                    >
                      <option value="">Seleccionar unidad...</option>
                      {data.privateAreas.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-xs font-bold uppercase text-slate-600">
                    Nombre del solicitante *
                  </label>
                  <input
                    required
                    value={form.requesterName}
                    onChange={(e) => setForm({ ...form, requesterName: e.target.value })}
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold uppercase text-slate-600">
                    Contacto (teléfono o correo)
                  </label>
                  <input
                    value={form.requesterContact}
                    onChange={(e) => setForm({ ...form, requesterContact: e.target.value })}
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold uppercase text-slate-600">
                    Fecha de uso *
                  </label>
                  <input
                    type="date"
                    required
                    min={todayIso}
                    value={form.usageDate}
                    onChange={(e) => setForm({ ...form, usageDate: e.target.value })}
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold uppercase text-slate-600">
                    Hora de inicio *
                  </label>
                  <input
                    type="time"
                    required
                    value={form.startTime}
                    onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold uppercase text-slate-600">
                    Hora de fin *
                  </label>
                  <input
                    type="time"
                    required
                    value={form.endTime}
                    onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold uppercase text-slate-600">
                    Asistentes
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={selectedArea?.maxCapacity ?? undefined}
                    value={form.attendeesCount}
                    onChange={(e) => setForm({ ...form, attendeesCount: e.target.value })}
                    placeholder="Ej. 15"
                    className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold uppercase text-slate-600">
                  Observaciones iniciales (opcional)
                </label>
                <textarea
                  rows={2}
                  value={form.residentNotes}
                  onChange={(e) => setForm({ ...form, residentNotes: e.target.value })}
                  placeholder="Comentarios adicionales para Administración..."
                  className="w-full rounded-lg border border-slate-300 p-3 text-sm"
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-200">
                <p className="text-xs text-slate-500">
                  Tu solicitud se enviará con estado <strong>Pendiente</strong> y será
                  revisada por Administración.
                </p>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex items-center justify-center gap-2 h-11 px-6 rounded-full bg-[#1f2f37] text-white text-xs font-bold uppercase tracking-wider hover:bg-[#2d434e] disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  {isPending ? "Enviando..." : "Enviar solicitud"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* TAB 2: MIS SOLICITUDES */}
      {activeTab === "mis-solicitudes" && (
        <div className="space-y-3">
          {data.myRequests.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Aún no has enviado solicitudes de áreas comunes.
            </div>
          ) : (
            data.myRequests.map((req) => (
              <div
                key={req.id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#1f2f37]">
                      {req.folio}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        req.status === "APROBADA"
                          ? "bg-emerald-100 text-emerald-800"
                          : req.status === "PENDIENTE"
                            ? "bg-amber-100 text-amber-900"
                            : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {REQUEST_STATUS_LABELS[req.status]}
                    </span>
                  </div>
                  <p className="font-bold text-slate-900">
                    {req.commonAreaName} · {req.locationName}
                  </p>
                  <p className="text-xs text-slate-600">
                    {formatDateShort(req.usageDate)} · {req.startTime} - {req.endTime}
                    {req.usageTypeName ? ` · ${req.usageTypeName}` : ""}
                    {req.attendeesCount ? ` · ${req.attendeesCount} asistentes` : ""}
                  </p>
                </div>
                <div className="text-xs text-slate-500 sm:text-right">
                  {req.privateAreaLabel && <p className="font-semibold">{req.privateAreaLabel}</p>}
                  <p>Solicitada: {formatDateShort(req.requestDate)}</p>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: CALENDARIO (SOLO RESERVAS APROBADAS, SIN DATOS PRIVADOS) */}
      {activeTab === "calendario" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const d = new Date(Date.UTC(calYear, calMonth - 1, 1));
                  setCalYear(d.getUTCFullYear());
                  setCalMonth(d.getUTCMonth());
                }}
                className="h-9 w-9 rounded-full border border-slate-300 flex items-center justify-center hover:bg-slate-50"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[160px] text-center font-bold uppercase text-sm text-[#1f2f37]">
                {MONTH_NAMES[calMonth]} {calYear}
              </span>
              <button
                type="button"
                onClick={() => {
                  const d = new Date(Date.UTC(calYear, calMonth + 1, 1));
                  setCalYear(d.getUTCFullYear());
                  setCalMonth(d.getUTCMonth());
                }}
                className="h-9 w-9 rounded-full border border-slate-300 flex items-center justify-center hover:bg-slate-50"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <select
              value={calAreaFilter}
              onChange={(e) => setCalAreaFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold"
            >
              <option value="ALL">Todas las áreas comunes</option>
              {data.commonAreas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.locationName} · {a.name}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
            <div className="grid grid-cols-7 bg-[#1f2f37] text-white text-center text-[10px] font-bold uppercase py-2">
              {WEEKDAYS.map((w) => (
                <div key={w}>{w}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 divide-x divide-y divide-slate-200">
              {calendarCells.map((cell, idx) => {
                const items = cell.iso ? (eventsByDay.get(cell.iso) ?? []) : [];
                return (
                  <div
                    key={idx}
                    className={`min-h-[82px] p-1.5 space-y-1 ${!cell.day ? "bg-slate-50" : ""}`}
                  >
                    {cell.day && (
                      <span className="text-[11px] font-bold text-slate-500 block">
                        {cell.day}
                      </span>
                    )}
                    {items.slice(0, 3).map((ev) => (
                      <div
                        key={ev.id}
                        className="rounded bg-emerald-100 text-emerald-900 px-1.5 py-0.5 text-[10px] font-bold truncate"
                        title={`${ev.startTime}-${ev.endTime} · ${ev.commonAreaName}`}
                      >
                        {ev.startTime}-{ev.endTime} {ev.commonAreaName}
                      </div>
                    ))}
                    {items.length > 3 && (
                      <span className="text-[9px] text-slate-500 font-bold">
                        +{items.length - 3} más
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <p className="text-xs text-slate-500">
            Por privacidad, este calendario muestra únicamente los horarios con reserva{" "}
            <strong>Aprobada</strong>, sin exponer datos personales ni financieros de otros
            residentes.
          </p>
        </div>
      )}
    </div>
  );
}
