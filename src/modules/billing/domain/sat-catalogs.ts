export interface SatCatalogOption {
  code: string;
  label: string;
  description: string;
}

/**
 * Catálogo SAT de Regímenes Fiscales (CFDI 4.0) relevantes para condominios y personas.
 */
export const SAT_REGIMENES_FISCALES: readonly SatCatalogOption[] = [
  {
    code: "601",
    label: "601 General de Ley Personas Morales",
    description: "Personas morales del régimen general",
  },
  {
    code: "603",
    label: "603 Personas Morales con Fines no Lucrativos",
    description: "Asociaciones civiles y condominios sin fines de lucro",
  },
  {
    code: "605",
    label: "605 Sueldos y Salarios e Ingresos Asimilados a Salarios",
    description: "Personas físicas asalariadas",
  },
  {
    code: "606",
    label: "606 Arrendamiento",
    description: "Personas físicas con ingresos por arrendamiento",
  },
  {
    code: "612",
    label: "612 Personas Físicas con Actividades Empresariales y Profesionales",
    description: "Actividad empresarial y servicios profesionales",
  },
  {
    code: "616",
    label: "616 Sin obligaciones fiscales",
    description: "Receptores sin obligaciones fiscales",
  },
  {
    code: "621",
    label: "621 Incorporación Fiscal",
    description: "Régimen de incorporación fiscal",
  },
  {
    code: "625",
    label: "625 Régimen de las Actividades Empresariales con ingresos a través de Plataformas Tecnológicas",
    description: "Plataformas tecnológicas",
  },
  {
    code: "626",
    label: "626 Régimen Simplificado de Confianza",
    description: "RESICO",
  },
] as const;

/**
 * Catálogo SAT de Usos del CFDI (CFDI 4.0).
 */
export const SAT_USOS_CFDI: readonly SatCatalogOption[] = [
  {
    code: "G03",
    label: "G03 Gastos en general",
    description: "Servicios administrativos, software y operación general",
  },
  {
    code: "G01",
    label: "G01 Adquisición de mercancías",
    description: "Compra de bienes y suministros",
  },
  {
    code: "I04",
    label: "I04 Equipo de cómputo y accesorios",
    description: "Equipos y licenciamiento de activo fijo",
  },
  {
    code: "S01",
    label: "S01 Sin efectos fiscales",
    description: "Comprobante sin deducción fiscal",
  },
  {
    code: "CP01",
    label: "CP01 Pagos",
    description: "Complemento de recepción de pagos",
  },
  {
    code: "D01",
    label: "D01 Honorarios médicos, dentales y gastos hospitalarios",
    description: "Deducción personal aplicable a personas físicas",
  },
] as const;

const REGIMEN_CODE_SET = new Set(SAT_REGIMENES_FISCALES.map((r) => r.code));
const USO_CFDI_CODE_SET = new Set(SAT_USOS_CFDI.map((u) => u.code));

export function isValidSatRegimenFiscal(code: string): boolean {
  return REGIMEN_CODE_SET.has(code.trim());
}

export function isValidSatUsoCfdi(code: string): boolean {
  return USO_CFDI_CODE_SET.has(code.trim().toUpperCase());
}
