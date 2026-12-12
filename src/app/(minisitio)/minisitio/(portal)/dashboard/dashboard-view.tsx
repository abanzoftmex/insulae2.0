"use client";

/**
 * Panel de Control del condómino. Los datos llegan cargados desde page.tsx; la vista usa el
 * mismo sistema visual que el panel administrativo (StatCard, Card con cabecera de marca,
 * Badge) para que el portal y la administración se lean igual.
 */
import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  CalendarDays,
  CheckCircle2,
  Home,
  Layers,
  MailPlus,
  Megaphone,
  PiggyBank,
  UserRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useMinisitioAuth } from "@/components/minisitio/use-minisitio-auth";
import { msPath } from "@/components/minisitio/paths";
import { useMinisitioStore } from "@/stores/minisitio.store";
import type { DashboardSummary } from "@/modules/minisitio/infrastructure/queries/dashboard.queries";
import type { RentalsList } from "@/modules/minisitio/infrastructure/queries/rentals.queries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { cn } from "@/shared/utils/cn";
import { useDisplayTimeZone, useHydrated } from "../_lib/client-dates";

type DashboardData = Pick<
  DashboardSummary,
  | "notificaciones"
  | "saldoPendiente"
  | "saldoVencido"
  | "saldoAFavor"
  | "totalM2"
  | "totalIndiviso"
  | "totalPropiedades"
  | "totalArrendamientos"
  | "propiedadesConSaldo"
  | "propiedadesSinSaldo"
>;

// Datos por defecto si el resumen no se pudo cargar: la pantalla queda en ceros.
const EMPTY_DASHBOARD_DATA: DashboardData = {
  notificaciones: [],
  saldoPendiente: 0,
  saldoVencido: 0,
  saldoAFavor: 0,
  totalM2: 0,
  totalIndiviso: 0,
  totalPropiedades: 0,
  totalArrendamientos: 0,
  propiedadesConSaldo: 0,
  propiedadesSinSaldo: 0,
};

interface ComerciosData {
  totalComercios: number;
  comerciosActivos: number;
  conSaldoPendiente: number;
  totalSaldoPendiente: number;
  totalSaldoVencido: number;
  totalM2: number;
  totalIndiviso: number;
}

const EMPTY_COMERCIOS_DATA: ComerciosData = {
  totalComercios: 0,
  comerciosActivos: 0,
  conSaldoPendiente: 0,
  totalSaldoPendiente: 0,
  totalSaldoVencido: 0,
  totalM2: 0,
  totalIndiviso: 0,
};

/** Totales de comercios a partir del listado de arrendamientos. */
function computeComerciosData(data: RentalsList): ComerciosData {
  const arrendamientos = data.arrendamientos;
  return {
    totalComercios: arrendamientos.length,
    comerciosActivos: arrendamientos.filter((a) => a.id_cat_status_comercios === 1).length,
    conSaldoPendiente: arrendamientos.filter((a) => Number(a.saldo_pendiente || 0) > 0).length,
    totalSaldoPendiente: arrendamientos.reduce((sum, a) => sum + Number(a.saldo_pendiente || 0), 0),
    totalSaldoVencido: data.saldoVencidoData?.totalSaldoVencido || 0,
    totalM2: arrendamientos.reduce((sum, a) => sum + Number(a.superficie || 0), 0),
    totalIndiviso: arrendamientos.reduce((sum, a) => sum + Number(a.indiviso || 0), 0),
  };
}

const formatCurrency = (amount: number | string) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(parseFloat(String(amount)) || 0);

const USER_TYPE_LABEL: Record<string, string> = {
  both: "Propietario y Comercio",
  propietario: "Propietario",
  arrendatario: "Comercio",
};

// ─── piezas ─────────────────────────────────────────────────────────────────

function PanelCard({
  title,
  subtitle,
  action,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("overflow-hidden border-transparent shadow-layered", className)}>
      <CardHeader className="px-4 py-3 border-b border-brand/40 bg-brand rounded-t-card flex flex-row items-center justify-between gap-3 space-y-0">
        <div className="min-w-0">
          <CardTitle className="text-[10px] font-bold uppercase tracking-widest text-white">{title}</CardTitle>
          {subtitle && <p className="text-[9px] text-white/70 font-semibold uppercase tracking-wider mt-0.5">{subtitle}</p>}
        </div>
        {action}
      </CardHeader>
      <CardContent className="p-4">{children}</CardContent>
    </Card>
  );
}

function HeaderLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-3 py-1 text-[9px] font-bold uppercase tracking-widest text-brand transition-colors hover:bg-brand-mint"
    >
      {label} <ArrowRight className="h-3 w-3" />
    </Link>
  );
}

/** Barra de proporción "al corriente" vs "con saldo". */
function StandingBar({ alCorriente, conSaldo }: { alCorriente: number; conSaldo: number }) {
  const total = alCorriente + conSaldo;
  const pct = total > 0 ? Math.round((alCorriente / total) * 100) : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <p className="text-[10px] font-bold uppercase tracking-widest text-ink-soft/70">Unidades al corriente</p>
        <p className="text-sm font-bold text-brand tabular-nums">{pct}%</p>
      </div>
      <div
        className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-canvas-2"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label="Unidades al corriente"
      >
        <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function MiniStat({
  label,
  value,
  detail,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  detail?: React.ReactNode;
  tone: "danger" | "success" | "neutral";
}) {
  const toneClass = {
    danger: "bg-danger/5 border-danger/20 text-danger",
    success: "bg-emerald-50 border-emerald-200 text-emerald-800",
    neutral: "bg-canvas-2/60 border-line text-ink",
  }[tone];
  return (
    <div className={cn("rounded-xl border p-3", toneClass)}>
      <p className="text-[9px] font-bold uppercase tracking-widest opacity-80">{label}</p>
      <p className="mt-1 text-lg font-bold tabular-nums leading-tight">{value}</p>
      {detail && <p className="mt-0.5 text-[11px] font-semibold opacity-80 tabular-nums">{detail}</p>}
    </div>
  );
}

function UnitsSummary({
  title,
  subtitle,
  href,
  hrefLabel,
  conSaldo,
  alCorriente,
  saldoPendiente,
  totalM2,
  totalIndiviso,
  indivisoLabel,
  numberLocale,
}: {
  title: string;
  subtitle: string;
  href: string;
  hrefLabel: string;
  conSaldo: number;
  alCorriente: number;
  saldoPendiente: number;
  totalM2: number;
  totalIndiviso: number;
  indivisoLabel: string;
  numberLocale: string | undefined;
}) {
  return (
    <PanelCard title={title} subtitle={subtitle} action={<HeaderLink href={href} label={hrefLabel} />}>
      <div className="space-y-4">
        <StandingBar alCorriente={alCorriente} conSaldo={conSaldo} />
        <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-3">
          <MiniStat
            tone={conSaldo > 0 ? "danger" : "neutral"}
            label="Con saldo pendiente"
            value={conSaldo}
            detail={formatCurrency(saldoPendiente)}
          />
          <MiniStat tone="success" label="Al corriente" value={alCorriente} detail="Sin adeudos" />
        </div>
        {totalM2 > 0 && (
          <div className="grid grid-cols-2 gap-3 border-t border-line pt-4">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-widest text-ink-soft/70">Superficie</p>
              <p className="mt-0.5 text-sm font-bold text-ink tabular-nums">{totalM2.toLocaleString(numberLocale)} m²</p>
            </div>
            <div>
              <p className="text-[9px] font-bold uppercase tracking-widest text-ink-soft/70">{indivisoLabel}</p>
              <p className="mt-0.5 text-sm font-bold text-ink tabular-nums">{totalIndiviso.toFixed(4)}%</p>
            </div>
          </div>
        )}
      </div>
    </PanelCard>
  );
}

interface QuickLink {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
}

// ─── vista ────────────────────────────────────────────────────────────────────

export function DashboardView({
  summary,
  rentals,
}: {
  /** `null` si el resumen no se pudo cargar. */
  summary: DashboardSummary | null;
  /** `null` si los arrendamientos no se pudieron cargar. */
  rentals: RentalsList | null;
}) {
  const router = useRouter();
  const { user, userType, updateDashboardData, hasPropiedades, hasComerciosArrendamientos } = useMinisitioAuth();
  const timeZone = useDisplayTimeZone();
  // Hasta hidratar, números con el formato del servidor (es-MX); después, el del navegador.
  const numberLocale = useHydrated() ? undefined : "es-MX";

  const data = summary ?? EMPTY_DASHBOARD_DATA;
  const esPropietario = userType === "propietario" || userType === "both";
  const esComercio = userType === "arrendatario" || userType === "both";
  const verPropiedades = esPropietario && hasPropiedades;
  const verComercios = esComercio && hasComerciosArrendamientos;
  const comercios = rentals && verComercios ? computeComerciosData(rentals) : EMPTY_COMERCIOS_DATA;

  useEffect(() => {
    if (!user) return;

    if (!user.aceptoAvisoPrivacidad) {
      router.push(msPath("/privacy"));
      return;
    }

    if (!summary) return;

    // Se espera a que el shell rehidrate el store: una escritura antes pisaría en
    // sessionStorage las preferencias guardadas.
    const { persist } = useMinisitioStore;
    if (persist.hasHydrated()) {
      updateDashboardData(summary);
      return;
    }
    const unsubscribe = persist.onFinishHydration(() => {
      unsubscribe();
      updateDashboardData(summary);
    });
    return unsubscribe;
  }, [user, router, updateDashboardData, summary]);

  const saldoVencido = data.saldoVencido + (verComercios ? comercios.totalSaldoVencido : 0);
  const saldoPendiente = data.saldoPendiente + (verComercios ? comercios.totalSaldoPendiente : 0);
  const alCorriente = saldoVencido <= 0;

  const unidadesHint = [
    verPropiedades ? `${data.totalPropiedades} ${data.totalPropiedades === 1 ? "propiedad" : "propiedades"}` : null,
    verComercios ? `${comercios.totalComercios} ${comercios.totalComercios === 1 ? "comercio" : "comercios"}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const totalUnidades = (verPropiedades ? data.totalPropiedades : 0) + (verComercios ? comercios.totalComercios : 0);

  const fechaHoy = new Date().toLocaleDateString("es-MX", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone,
  });

  const formatFecha = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleDateString("es-MX", { day: "2-digit", month: "short", year: "numeric", timeZone })
      : "";

  const quickLinks: QuickLink[] = [
    ...(verPropiedades
      ? [{ href: msPath("/propiedades"), label: "Mis propiedades", description: "Estados de cuenta y pagos", icon: Home }]
      : []),
    ...(verComercios
      ? [{ href: msPath("/arrendamientos"), label: "Mis comercios", description: "Estados de cuenta del comercio", icon: Building2 }]
      : []),
    ...(esPropietario
      ? [{ href: msPath("/resumen-financiero"), label: "Reportes condominales", description: "Resumen financiero y cuotas", icon: BarChart3 }]
      : []),
    { href: msPath("/reglamentos"), label: "Documentos", description: "Reglamentos oficiales", icon: BookOpen },
    { href: msPath("/tickets"), label: "Solicitudes", description: "Reportes y seguimiento", icon: MailPlus },
    { href: msPath("/areas-comunes"), label: "Áreas comunes", description: "Reservaciones", icon: CalendarDays },
  ];

  const nombre = user?.razon_social || [user?.nombre, user?.apaterno, user?.amaterno].filter(Boolean).join(" ");

  return (
    <div className="space-y-5 animate-in fade-in duration-500">
      {/* Encabezado */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-brand">
        <div className="flex min-w-0 flex-col gap-2">
          <h1 className="text-2xl sm:text-3xl font-bold text-brand tracking-tighter uppercase">Panel de Control</h1>
          {userType && (
            <Badge variant="brand" className="w-fit rounded-full px-4 py-2 text-[10px] tracking-widest">
              {USER_TYPE_LABEL[userType] ?? "Condómino"}
            </Badge>
          )}
          <p className="text-ink-soft/80 text-[11px] font-bold uppercase tracking-tight" suppressHydrationWarning>
            Resumen general de tu cuenta · {fechaHoy}
          </p>
        </div>
        <Button variant="dark" size="sm" asChild className="h-8 w-fit gap-2 px-4 text-[10px] font-bold uppercase rounded-full shadow-md shadow-brand-deep/25">
          <Link href={msPath("/mi-perfil")}>
            <UserRound className="h-3.5 w-3.5" aria-hidden /> Mi perfil
          </Link>
        </Button>
      </div>

      {/* Bienvenida y estado de cuenta */}
      <Card className="overflow-hidden border-transparent bg-brand-deep text-white shadow-layered">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/10 text-brand-accent">
              <UserRound className="h-6 w-6" aria-hidden />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-widest text-white/60">Bienvenido</p>
              <p className="truncate text-lg font-bold leading-tight">{nombre || "Condómino"}</p>
              {user?.email && <p className="truncate text-xs text-white/70">{user.email}</p>}
            </div>
          </div>
          <div
            className={cn(
              "flex w-fit items-center gap-2 rounded-full px-4 py-2 text-[10px] font-bold uppercase tracking-widest",
              alCorriente ? "bg-emerald-500/15 text-emerald-200" : "bg-danger/20 text-red-100",
            )}
          >
            {alCorriente ? <CheckCircle2 className="h-4 w-4" aria-hidden /> : <AlertTriangle className="h-4 w-4" aria-hidden />}
            {alCorriente ? "Cuenta al corriente" : `Saldo vencido ${formatCurrency(saldoVencido)}`}
          </div>
        </div>
      </Card>

      {/* Indicadores */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard accent="gold" label="Saldo Pendiente" value={formatCurrency(saldoPendiente)} icon={<Wallet className="h-3.5 w-3.5" />} />
        <StatCard
          accent={saldoVencido > 0 ? "gold" : "emerald"}
          label="Saldo Vencido"
          value={formatCurrency(saldoVencido)}
          hint={saldoVencido > 0 ? "Requiere atención" : "Sin vencimientos"}
          icon={<AlertTriangle className="h-3.5 w-3.5" />}
        />
        <StatCard accent="emerald" label="Saldo a Favor" value={formatCurrency(data.saldoAFavor)} icon={<PiggyBank className="h-3.5 w-3.5" />} />
        <StatCard accent="brand" label="Mis Unidades" value={totalUnidades} hint={unidadesHint || undefined} icon={<Layers className="h-3.5 w-3.5" />} />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        {/* Columna principal: estado de las unidades */}
        <div className="space-y-5 xl:col-span-2">
          {verPropiedades && (
            <UnitsSummary
              title="Resumen financiero de propiedades"
              subtitle={`${data.totalPropiedades} ${data.totalPropiedades === 1 ? "propiedad activa" : "propiedades activas"}`}
              href={msPath("/propiedades")}
              hrefLabel="Ver todas"
              conSaldo={data.propiedadesConSaldo}
              alCorriente={data.propiedadesSinSaldo}
              saldoPendiente={data.saldoPendiente}
              totalM2={Number(data.totalM2 || 0)}
              totalIndiviso={Number(data.totalIndiviso || 0)}
              indivisoLabel="Indiviso de áreas privativas"
              numberLocale={numberLocale}
            />
          )}

          {verComercios && (
            <UnitsSummary
              title="Resumen financiero de comercios"
              subtitle={`${comercios.comerciosActivos} de ${comercios.totalComercios} activos`}
              href={msPath("/arrendamientos")}
              hrefLabel="Ver todos"
              conSaldo={comercios.conSaldoPendiente}
              alCorriente={comercios.totalComercios - comercios.conSaldoPendiente}
              saldoPendiente={comercios.totalSaldoPendiente}
              totalM2={comercios.totalM2}
              totalIndiviso={comercios.totalIndiviso}
              indivisoLabel="Indiviso total"
              numberLocale={numberLocale}
            />
          )}

          {!verPropiedades && !verComercios && (
            <PanelCard title="Mis unidades">
              <p className="py-6 text-center text-[11px] font-bold uppercase tracking-widest text-ink-soft/50">
                Aún no tienes propiedades ni comercios asignados
              </p>
            </PanelCard>
          )}

          {/* Accesos rápidos */}
          <PanelCard title="Accesos rápidos">
            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-3">
              {quickLinks.map(({ href, label, description, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  className="group flex items-center gap-3 rounded-xl border border-line bg-canvas p-3 transition-standard hover:border-brand/30 hover:bg-brand-mint/40"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-deep text-brand-mint">
                    <Icon className="h-4 w-4" aria-hidden />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[12px] font-bold text-ink">{label}</span>
                    <span className="block truncate text-[10px] font-semibold uppercase tracking-wide text-ink-soft/70">{description}</span>
                  </span>
                  <ArrowRight className="ml-auto h-3.5 w-3.5 shrink-0 text-ink-soft/40 transition-transform group-hover:translate-x-0.5 group-hover:text-brand" aria-hidden />
                </Link>
              ))}
            </div>
          </PanelCard>
        </div>

        {/* Columna lateral: comunicados */}
        <PanelCard
          title="Comunicados recientes"
          subtitle="Avisos de la administración"
          action={<HeaderLink href={msPath("/comunicados")} label="Ver todos" />}
          className="h-fit"
        >
          {data.notificaciones.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 text-ink-soft/50">
              <Megaphone className="h-6 w-6" aria-hidden />
              <p className="text-[11px] font-bold uppercase tracking-widest">Sin comunicados recientes</p>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {data.notificaciones.map((n) => (
                <li key={n.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="outline" className="rounded-full px-2 py-0.5 text-[8px] tracking-widest">
                      {n.categoria}
                    </Badge>
                    <span className="text-[10px] font-semibold uppercase text-ink-soft/60 tabular-nums" suppressHydrationWarning>
                      {formatFecha(n.fecha)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[13px] font-bold leading-snug text-ink">{n.titulo}</p>
                  {n.mensaje && <p className="mt-0.5 line-clamp-2 text-xs text-ink-soft">{n.mensaje}</p>}
                </li>
              ))}
            </ul>
          )}
        </PanelCard>
      </div>
    </div>
  );
}
