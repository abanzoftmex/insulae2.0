"use client";

import { useState, useTransition, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Ban,
  CheckCircle2,
  Palette,
  Pencil,
  Pin,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import type {
  ModuleCatalog,
  Role,
  RoleDeactivationImpact,
} from "@/modules/role/domain/role.types";
import { summarizeRolePermissions } from "@/modules/role/domain/role-permissions-summary";
import { partitionCatalogModules } from "@/shared/application/auth/module-catalog-presentation";
import {
  isReservedSystemRole,
  getRoleVisualCategory,
  getRoleVisualCategoryLabel,
  type RoleVisualCategory,
} from "@/modules/role/domain/role-protection";
import {
  deactivateRoleAction,
  deleteRoleAction,
  getRoleDeactivationImpactAction,
} from "../actions";
import { DeactivateRoleModal } from "./deactivate-role-modal";
import { RolePermissionsModal } from "./role-permissions-modal";
import { isPinnedMasterRole, pinMasterRoleFirst } from "./role-list-ordering";
import { cn } from "@/shared/utils/cn";

interface Props {
  roles: Role[];
  modules: ModuleCatalog[];
  condominiumId: string;
  canCreate?: boolean;
  canUpdate?: boolean;
  canDelete?: boolean;
}

interface NotificationState {
  type: "success" | "error";
  title: string;
  detail: string;
}

type StatusFilter = "all" | "active" | "inactive";

function CrudCountPill({
  count,
  tone,
}: {
  count: number;
  tone: "read" | "create" | "update" | "delete";
}) {
  const toneClass =
    count === 0
      ? "bg-[#f3f4f6] border-[#e5e7eb] text-[#6b7280]"
      : tone === "read"
        ? "bg-[#ecfdf5] border-[#bbf7d0] text-[#15803d]"
        : tone === "create"
          ? "bg-[#ecfeff] border-[#bae6fd] text-[#0369a1]"
          : tone === "update"
            ? "bg-[#fffbeb] border-[#fde68a] text-[#b45309]"
            : "bg-[#fff1f2] border-[#fecdd3] text-[#be123c]";

  return (
    <span
      className={cn(
        "inline-flex min-w-[42px] items-center justify-center rounded-lg border px-2.5 py-1 text-xs font-bold tabular-nums",
        toneClass,
      )}
    >
      {count}
    </span>
  );
}

export function RoleList({
  roles,
  modules,
  condominiumId,
  canCreate = true,
  canUpdate = true,
  canDelete = true,
}: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<"all" | RoleVisualCategory>("all");
  const [notification, setNotification] = useState<NotificationState | null>(null);
  const [detailRole, setDetailRole] = useState<Role | null>(null);

  // Deactivate modal state
  const [targetRole, setTargetRole] = useState<Role | null>(null);
  const [isDeactivateModalOpen, setIsDeactivateModalOpen] = useState(false);
  const [isLoadingImpact, setIsLoadingImpact] = useState(false);
  const [impact, setImpact] = useState<RoleDeactivationImpact | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [isDeactivating, setIsDeactivating] = useState(false);

  const canDeactivate = canUpdate && canDelete;

  const { operationalModules } = useMemo(
    () => partitionCatalogModules(modules),
    [modules],
  );

  const stats = useMemo(() => {
    let admin = 0;
    let patrimonial = 0;
    let minisitio = 0;
    let active = 0;
    for (const r of roles) {
      if (r.isActive) active++;
      const cat = getRoleVisualCategory(r);
      if (cat === "ADMINISTRATIVO") admin++;
      else if (cat === "PATRIMONIAL") patrimonial++;
      else if (cat === "MINISITIO") minisitio++;
    }
    return {
      total: roles.length,
      active,
      inactive: roles.length - active,
      admin,
      patrimonial,
      minisitio,
    };
  }, [roles]);

  const filtered = useMemo(() => {
    const term = search.toLowerCase().trim();
    const matching = roles.filter((r) => {
      const cat = getRoleVisualCategory(r);
      if (categoryFilter !== "all" && cat !== categoryFilter) return false;
      if (statusFilter === "active" && !r.isActive) return false;
      if (statusFilter === "inactive" && r.isActive) return false;
      return (
        !term ||
        [
          r.name,
          r.description || "",
          getRoleVisualCategoryLabel(cat),
          r.isActive ? "activo" : "inactivo bloqueado",
        ].some((f) => f.toLowerCase().includes(term))
      );
    });
    return pinMasterRoleFirst(matching);
  }, [roles, search, statusFilter, categoryFilter]);

  const handleOpenDeactivateModal = (role: Role) => {
    if (!canDeactivate || !role.isActive || isReservedSystemRole(role)) return;
    setTargetRole(role);
    setImpact(null);
    setModalError(null);
    setIsDeactivateModalOpen(true);
    setIsLoadingImpact(true);

    getRoleDeactivationImpactAction(role.id, condominiumId)
      .then((res) => {
        if (res.success) {
          setImpact(res.impact);
        } else {
          setModalError(res.error);
        }
      })
      .catch((err) => {
        setModalError(
          err instanceof Error
            ? err.message
            : "No se pudo consultar el impacto de desactivación."
        );
      })
      .finally(() => {
        setIsLoadingImpact(false);
      });
  };

  const handleCloseDeactivateModal = () => {
    if (isDeactivating) return;
    setIsDeactivateModalOpen(false);
    setTargetRole(null);
    setImpact(null);
    setModalError(null);
  };

  const handleConfirmDeactivate = async () => {
    if (!targetRole || isDeactivating) return;
    setModalError(null);
    setIsDeactivating(true);

    try {
      const res = await deactivateRoleAction(targetRole.id, condominiumId);
      if (res.success) {
        const {
          roleName,
          disabledPermissionsCount,
          deactivatedUsersCount,
          retainedUsersCount,
        } = res.data;

        setIsDeactivateModalOpen(false);
        setTargetRole(null);
        setImpact(null);
        if (statusFilter === "active") {
          setStatusFilter("all");
        }

        const parts = [
          `Rol «${roleName}» desactivado`,
          `${disabledPermissionsCount} registro${disabledPermissionsCount !== 1 ? "s" : ""} de permiso deshabilitado${disabledPermissionsCount !== 1 ? "s" : ""}`,
          `${deactivatedUsersCount} usuario${deactivatedUsersCount !== 1 ? "s" : ""} desactivado${deactivatedUsersCount !== 1 ? "s" : ""}`,
        ];
        if (retainedUsersCount > 0) {
          parts.push(
            `${retainedUsersCount} usuario${retainedUsersCount !== 1 ? "s" : ""} mantenido${retainedUsersCount !== 1 ? "s" : ""} activo${retainedUsersCount !== 1 ? "s" : ""} por otro rol`
          );
        }

        setNotification({
          type: "success",
          title: "Rol bloqueado y desactivado correctamente",
          detail: `${parts.join(" · ")}.`,
        });

        startTransition(() => {
          router.refresh();
        });
      } else {
        setModalError(res.error);
      }
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : "Ocurrió un error inesperado al desactivar el rol."
      );
    } finally {
      setIsDeactivating(false);
    }
  };

  const handleDelete = (role: Role) => {
    if (!canDelete || !role.isActive || isReservedSystemRole(role)) return;
    if (!confirm(`¿Eliminar el rol «${role.name}»?`)) return;
    startTransition(async () => {
      const res = await deleteRoleAction(role.id, condominiumId);
      if (res.success) {
        setNotification({
          type: "success",
          title: "Rol eliminado",
          detail: `El rol «${role.name}» pasó a estado inactivo.`,
        });
        router.refresh();
      } else {
        setNotification({
          type: "error",
          title: "No se pudo eliminar el rol",
          detail: res.error || "Ocurrió un error al eliminar el rol.",
        });
      }
    });
  };

  const isTotalSelected = categoryFilter === "all" && statusFilter === "all";

  return (
    <div className="space-y-5">
      {/* Barra unificada de indicadores y filtros */}
      <div
        className="rounded-2xl border border-[#e5e9ee] bg-white p-2 shadow-2xs grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1"
        role="group"
        aria-label="Indicadores y filtros de roles"
      >
        <button
          type="button"
          onClick={() => {
            setCategoryFilter("all");
            setStatusFilter("all");
          }}
          aria-pressed={isTotalSelected}
          className={cn(
            "text-left rounded-xl px-4 py-3 transition-colors cursor-pointer",
            isTotalSelected ? "bg-[#eef2f6]" : "hover:bg-[#f6f8fa]",
          )}
        >
          <p className="text-2xl font-bold tracking-tight text-[#1f2f37] tabular-nums leading-none">
            {stats.total}
          </p>
          <p className="mt-1.5 text-xs font-medium text-[#5b6470]">Total de roles</p>
        </button>

        <button
          type="button"
          onClick={() =>
            setCategoryFilter((prev) =>
              prev === "ADMINISTRATIVO" ? "all" : "ADMINISTRATIVO",
            )
          }
          aria-pressed={categoryFilter === "ADMINISTRATIVO"}
          className={cn(
            "text-left rounded-xl px-4 py-3 transition-colors cursor-pointer",
            categoryFilter === "ADMINISTRATIVO" ? "bg-[#eef2f6]" : "hover:bg-[#f6f8fa]",
          )}
        >
          <p className="text-2xl font-bold tracking-tight text-[#1f2f37] tabular-nums leading-none">
            {stats.admin}
          </p>
          <p className="mt-1.5 text-xs font-medium text-[#5b6470]">Administrativos</p>
        </button>

        <button
          type="button"
          onClick={() =>
            setCategoryFilter((prev) =>
              prev === "PATRIMONIAL" ? "all" : "PATRIMONIAL",
            )
          }
          aria-pressed={categoryFilter === "PATRIMONIAL"}
          className={cn(
            "text-left rounded-xl px-4 py-3 transition-colors cursor-pointer",
            categoryFilter === "PATRIMONIAL" ? "bg-[#eef2f6]" : "hover:bg-[#f6f8fa]",
          )}
        >
          <p className="text-2xl font-bold tracking-tight text-[#1f2f37] tabular-nums leading-none">
            {stats.patrimonial}
          </p>
          <p className="mt-1.5 text-xs font-medium text-[#5b6470]">Patrimoniales</p>
        </button>

        <button
          type="button"
          onClick={() =>
            setCategoryFilter((prev) =>
              prev === "MINISITIO" ? "all" : "MINISITIO",
            )
          }
          aria-pressed={categoryFilter === "MINISITIO"}
          className={cn(
            "text-left rounded-xl px-4 py-3 transition-colors cursor-pointer",
            categoryFilter === "MINISITIO" ? "bg-[#eef2f6]" : "hover:bg-[#f6f8fa]",
          )}
        >
          <p className="text-2xl font-bold tracking-tight text-[#1f2f37] tabular-nums leading-none">
            {stats.minisitio}
          </p>
          <p className="mt-1.5 text-xs font-medium text-[#5b6470]">Solo minisitio</p>
        </button>

        <div className="lg:border-l lg:border-[#e5e9ee] lg:pl-2">
          <button
            type="button"
            onClick={() =>
              setStatusFilter((prev) => (prev === "active" ? "all" : "active"))
            }
            aria-pressed={statusFilter === "active"}
            className={cn(
              "w-full text-left rounded-xl px-4 py-3 transition-colors cursor-pointer",
              statusFilter === "active" ? "bg-[#eef2f6]" : "hover:bg-[#f6f8fa]",
            )}
          >
            <p className="text-2xl font-bold tracking-tight text-[#1f2f37] tabular-nums leading-none">
              {stats.active}
            </p>
            <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-[#5b6470]">
              <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
              Activos
            </p>
          </button>
        </div>

        <button
          type="button"
          onClick={() =>
            setStatusFilter((prev) => (prev === "inactive" ? "all" : "inactive"))
          }
          aria-pressed={statusFilter === "inactive"}
          className={cn(
            "text-left rounded-xl px-4 py-3 transition-colors cursor-pointer",
            statusFilter === "inactive" ? "bg-[#eef2f6]" : "hover:bg-[#f6f8fa]",
          )}
        >
          <p className="text-2xl font-bold tracking-tight text-[#1f2f37] tabular-nums leading-none">
            {stats.inactive}
          </p>
          <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-[#5b6470]">
            <span className="h-2 w-2 rounded-full bg-slate-400 shrink-0" />
            Inactivos
          </p>
        </button>
      </div>

      {notification && (
        <div
          role={notification.type === "error" ? "alert" : "status"}
          aria-live={notification.type === "error" ? "assertive" : "polite"}
          className={
            notification.type === "success"
              ? "flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-950 shadow-2xs"
              : "flex items-start justify-between gap-3 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-danger shadow-2xs"
          }
        >
          <div className="flex items-start gap-2.5 min-w-0">
            {notification.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" aria-hidden="true" />
            ) : (
              <ShieldAlert className="h-4 w-4 shrink-0 text-danger mt-0.5" aria-hidden="true" />
            )}
            <div className="min-w-0 space-y-0.5 text-xs">
              <p className="font-bold">{notification.title}</p>
              <p className="text-[11px] opacity-90 break-words">{notification.detail}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setNotification(null)}
            aria-label="Cerrar notificación"
            className="min-h-7 min-w-7 flex items-center justify-center rounded-full hover:bg-black/5 transition-colors shrink-0"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Tabla principal de Configuración de roles */}
      <div className="overflow-hidden rounded-2xl border border-[#e5e9ee] bg-white shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 border-b border-[#edf0f4]">
          <h2 className="text-[15px] font-bold text-[#1f2f37] tracking-tight">
            Configuración de roles
          </h2>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 w-full sm:w-auto">
            <div className="relative flex-1 sm:flex-initial">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#6b7280]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar rol"
                aria-label="Buscar rol"
                className="h-10 w-full sm:w-64 rounded-xl border border-transparent bg-[#f1f4f7] pl-9 pr-3 text-xs font-medium text-[#1f2f37] placeholder:text-[#6b7280] focus:border-[#cbd5e1] focus:bg-white focus:outline-none transition-colors"
              />
            </div>

            {canCreate && (
              <Link
                href="/listado-roles/nuevo"
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#253742] px-4 text-xs font-semibold text-white hover:bg-[#1b2932] transition-colors shrink-0 shadow-2xs"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Nuevo rol</span>
              </Link>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#edf0f4] text-[11px] font-semibold text-[#6b7280]">
                <th className="py-3 pl-5 pr-3">Rol</th>
                <th className="py-3 px-3">Descripción</th>
                <th className="py-3 px-3">Estado</th>
                <th className="py-3 px-3">Permisos</th>
                <th className="py-3 px-2.5 text-center text-[#15803d]">Leer</th>
                <th className="py-3 px-2.5 text-center text-[#0369a1]">Crear</th>
                <th className="py-3 px-2.5 text-center text-[#b45309]">Editar</th>
                <th className="py-3 px-2.5 text-center text-[#be123c]">Eliminar</th>
                <th className="py-3 pl-3 pr-5 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/80 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 px-5 text-center text-xs text-[#6b7280]">
                    No se encontraron roles que coincidan con el filtro aplicado.
                  </td>
                </tr>
              ) : (
                filtered.map((row, index) => {
                  const isProtected = isReservedSystemRole(row);
                  const category = getRoleVisualCategory(row);
                  const categoryLabel = getRoleVisualCategoryLabel(category);
                  const isPinned = isPinnedMasterRole(row);
                  const summary = summarizeRolePermissions(
                    row.permissions,
                    operationalModules,
                    row.isActive,
                  );
                  const isPanelRole = category === "ADMINISTRATIVO";
                  const rowBg =
                    index % 2 === 0
                      ? "bg-[#f4f7fb]/85 hover:bg-[#ebf1f8]"
                      : "bg-[#fdf7ea]/90 hover:bg-[#f8eed9]";

                  return (
                    <tr
                      key={row.id}
                      className={cn(
                        "transition-colors",
                        rowBg,
                        !row.isActive && "opacity-70",
                      )}
                    >
                      {/* Rol */}
                      <td className="py-4 pl-5 pr-3 align-middle min-w-[210px]">
                        <div className="font-bold text-[13.5px] leading-snug text-[#1f2f37]">
                          {row.name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#6b7280]">
                          <span>{categoryLabel}</span>
                          {isPinned && (
                            <span
                              title="Rol fijado al inicio del listado"
                              className="inline-flex items-center gap-1 text-[#5b6470] font-medium"
                            >
                              <Pin className="h-3 w-3" aria-hidden="true" />
                              Fijado
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Descripción */}
                      <td className="py-4 px-3 align-middle max-w-[200px]">
                        {row.description ? (
                          <span className="font-semibold text-xs text-[#1f2f37] leading-snug">
                            {row.description}
                          </span>
                        ) : (
                          <span className="text-xs text-[#9ca3af] italic">Sin descripción</span>
                        )}
                      </td>

                      {/* Estado */}
                      <td className="py-4 px-3 align-middle whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1f2f37]">
                          <span
                            className={cn(
                              "h-2 w-2 rounded-full shrink-0",
                              row.isActive ? "bg-emerald-500" : "bg-slate-400",
                            )}
                          />
                          {row.isActive ? "Activo" : "Inactivo"}
                        </span>
                      </td>

                      {/* Permisos (clic abre modal de detalle) */}
                      <td className="py-4 px-3 align-middle whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setDetailRole(row)}
                          title={`Ver detalle de permisos del rol ${row.name}`}
                          className="text-left group cursor-pointer focus-visible:outline-none focus-visible:underline"
                        >
                          {!row.isActive ? (
                            <>
                              <div className="text-xs font-semibold text-[#6b7280]">
                                0 <span className="font-normal">de {summary.maxPermissions}</span>
                              </div>
                              <div className="text-[11px] text-[#9ca3af]">Deshabilitados</div>
                            </>
                          ) : !isPanelRole ? (
                            <>
                              <div className="text-xs font-semibold text-[#1f2f37] group-hover:text-brand">
                                {category === "MINISITIO" ? "Solo minisitio" : "Rol patrimonial"}
                              </div>
                              <div className="text-[11px] text-[#6b7280]">Ver detalle</div>
                            </>
                          ) : (
                            <>
                              <div className="text-xs text-[#6b7280] group-hover:text-brand">
                                <span className="font-bold text-[13px] text-[#1f2f37] group-hover:text-brand tabular-nums">
                                  {summary.totalGranted}
                                </span>{" "}
                                de {summary.maxPermissions}
                              </div>
                              <div className="text-[11px] text-[#6b7280] tabular-nums">
                                {summary.modulesWithAccess} módulo{summary.modulesWithAccess !== 1 ? "s" : ""}
                              </div>
                            </>
                          )}
                        </button>
                      </td>

                      {/* Leer / Crear / Editar / Eliminar */}
                      <td className="py-4 px-2.5 align-middle text-center">
                        <CrudCountPill count={isPanelRole ? summary.readCount : 0} tone="read" />
                      </td>
                      <td className="py-4 px-2.5 align-middle text-center">
                        <CrudCountPill count={isPanelRole ? summary.createCount : 0} tone="create" />
                      </td>
                      <td className="py-4 px-2.5 align-middle text-center">
                        <CrudCountPill count={isPanelRole ? summary.updateCount : 0} tone="update" />
                      </td>
                      <td className="py-4 px-2.5 align-middle text-center">
                        <CrudCountPill count={isPanelRole ? summary.deleteCount : 0} tone="delete" />
                      </td>

                      {/* Acciones */}
                      <td className="py-4 pl-3 pr-5 align-middle">
                        <div className="flex items-center justify-end gap-1.5">
                          {canUpdate &&
                            (isProtected ? (
                              <Link
                                href={`/listado-roles/${row.id}`}
                                title={`Rol reservado (${categoryLabel}): personalizar color`}
                                aria-label={`Personalizar color de rol ${row.name}`}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#5b6470] hover:bg-black/5 hover:text-[#1f2f37] transition-colors"
                              >
                                <Palette className="h-4 w-4" aria-hidden="true" />
                              </Link>
                            ) : row.isActive ? (
                              <Link
                                href={`/listado-roles/${row.id}`}
                                title="Editar rol"
                                aria-label={`Editar rol ${row.name}`}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#4b5563] hover:bg-black/5 hover:text-[#1f2f37] transition-colors"
                              >
                                <Pencil className="h-4 w-4" aria-hidden="true" />
                              </Link>
                            ) : (
                              <span
                                title="Un rol inactivo no puede editarse"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#9ca3af]/50 cursor-not-allowed"
                              >
                                <Pencil className="h-4 w-4" aria-hidden="true" />
                              </span>
                            ))}

                          {canDeactivate && (
                            <button
                              type="button"
                              onClick={() => handleOpenDeactivateModal(row)}
                              disabled={!row.isActive || isProtected || isPending || isDeactivating}
                              title={
                                isProtected
                                  ? `Rol reservado (${categoryLabel}): no puede desactivarse`
                                  : row.isActive
                                    ? "Bloquear / Desactivar rol"
                                    : "Este rol ya está desactivado"
                              }
                              aria-label={`Bloquear / desactivar rol ${row.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#4b5563] hover:bg-black/5 hover:text-[#1f2f37] transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <Ban className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}

                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDelete(row)}
                              disabled={!row.isActive || isProtected || isPending || isDeactivating}
                              title={
                                isProtected
                                  ? `Rol reservado (${categoryLabel}): no puede eliminarse`
                                  : row.isActive
                                    ? "Eliminar rol"
                                    : "Este rol ya está inactivo"
                              }
                              aria-label={`Eliminar rol ${row.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#be123c] hover:bg-rose-50 transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pie de conteo */}
      <p className="px-1 text-xs font-medium text-[#6b7280]">
        Mostrando {filtered.length} de {roles.length} roles
      </p>

      <DeactivateRoleModal
        isOpen={isDeactivateModalOpen}
        role={targetRole}
        impact={impact}
        isLoadingImpact={isLoadingImpact}
        isSubmitting={isDeactivating}
        errorMessage={modalError}
        onClose={handleCloseDeactivateModal}
        onConfirm={handleConfirmDeactivate}
      />

      <RolePermissionsModal
        isOpen={detailRole !== null}
        role={detailRole}
        modules={modules}
        canUpdate={canUpdate}
        onClose={() => setDetailRole(null)}
      />
    </div>
  );
}
