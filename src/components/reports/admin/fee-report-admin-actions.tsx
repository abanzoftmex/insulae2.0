import Link from "next/link";
import { Pencil, Images, Wallet, Briefcase, Store, Plus, FileText, Shield, Download, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Acciones de los reportes de cuotas que solo existen en el panel administrativo (enlaces a
 * edición de áreas, seguridad, etc.). El minisitio de condóminos no las monta.
 */

export function FeeReportAdminHeaderActions() {
  return (
    <>
      <Button variant="outline" size="sm" className="h-8 gap-2 px-3 text-[10px] font-bold uppercase rounded-full border-[#c8b8a0] bg-white text-[#5a4838] hover:bg-[#faf6f0]">
        <Download className="h-3.5 w-3.5" /> Exportar
      </Button>
      <Button variant="outline" size="sm" className="h-8 gap-2 px-3 text-[10px] font-bold uppercase rounded-full border-[#c8b8a0] bg-white text-[#5a4838] hover:bg-[#faf6f0]">
        <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> Plantilla
      </Button>
      <Button variant="dark" size="sm" asChild className="h-8 gap-2 px-4 text-[10px] font-bold uppercase rounded-full bg-[#4c4a24] text-white hover:bg-[#3b3a1c]">
        <Link href="/listado-seguridad"><Shield className="h-3.5 w-3.5" /> Seguridad</Link>
      </Button>
      <Button variant="dark" size="sm" asChild className="h-8 gap-2 px-4 text-[10px] font-bold uppercase rounded-full bg-[#4c4a24] text-white hover:bg-[#3b3a1c]">
        <Link href="/reporte-condominio"><FileText className="h-3.5 w-3.5" /> Reporte</Link>
      </Button>
    </>
  );
}

export function renderFeeReportAdminRowActions(areaId: string, isChild: boolean) {
  return (
    <div className="flex flex-wrap gap-1 w-[80px]">
      <Link
        href={`/areas-privativas/${areaId}`}
        title="Editar base"
        className="h-6 w-6 flex items-center justify-center rounded border border-[#c8b8a0]/30 bg-[#faf6f0] text-[#7a5e44] hover:bg-[#7a5e44] hover:text-white transition-all"
      >
        <Pencil className="h-3 w-3" />
      </Link>
      <Link
        href={`/areas-privativas/${areaId}/imagenes`}
        title="Galería"
        className="h-6 w-6 flex items-center justify-center rounded border border-cyan-200 bg-cyan-50 text-cyan-600 hover:bg-cyan-600 hover:text-white transition-all"
      >
        <Images className="h-3 w-3" />
      </Link>
      <Link
        href={`/areas-privativas/listado-pagos?id=${areaId}&opc=1`}
        title="Pagos propietario"
        className="h-6 w-6 flex items-center justify-center rounded border border-purple-200 bg-purple-50 text-purple-600 hover:bg-purple-600 hover:text-white transition-all"
      >
        <Wallet className="h-3 w-3" />
      </Link>
      {isChild && (
        <Link
          href={`/areas-privativas/listado-pagos?id=${areaId}&opc=2`}
          title="Pagos comercio"
          className="h-6 w-6 flex items-center justify-center rounded border border-[#e9d5ff] bg-[#f3e8ff] text-[#9333ea] hover:bg-[#9333ea] hover:text-white transition-all"
        >
          <Briefcase className="h-3 w-3" />
        </Link>
      )}
      <Link
        href={`/areas-privativas/${areaId}/arrendamiento`}
        title="Arrendamiento"
        className="h-6 w-6 flex items-center justify-center rounded border border-lime-200 bg-lime-50 text-lime-700 hover:bg-lime-600 hover:text-white transition-all"
      >
        <Store className="h-3 w-3" />
      </Link>
      {!isChild && (
        <Link
          href={`/areas-privativas/nueva?parentId=${areaId}`}
          title="Agregar FAP"
          className="h-6 w-6 flex items-center justify-center rounded border border-green-700 bg-green-600 text-white hover:bg-green-700 transition-all"
        >
          <Plus className="h-3 w-3" />
        </Link>
      )}
    </div>
  );
}
