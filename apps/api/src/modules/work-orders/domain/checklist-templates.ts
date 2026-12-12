import type { ServiceType } from '../../../generated/prisma/enums.js';

/**
 * Checklist por tipo de servicio (decisión 2 del plan del Hito 3: fijo, en
 * código). Se copia a la orden al crearla, así cambiar una plantilla no altera
 * las órdenes existentes.
 *
 * SUPUESTO a validar en el Hito 0: los pasos son genéricos del rubro, no un
 * protocolo técnico. No reemplazan el criterio del técnico ni las indicaciones
 * del fabricante.
 */
export interface ChecklistTemplateItem {
  label: string;
  /** Obligatorio para finalizar la orden. */
  required: boolean;
}

const item = (label: string, required = true): ChecklistTemplateItem => ({
  label,
  required,
});

const CLOSING = [
  item('Probar el funcionamiento con el cliente presente'),
  item('Dejar el lugar limpio'),
];

export const CHECKLIST_TEMPLATES: Readonly<
  Record<ServiceType, readonly ChecklistTemplateItem[]>
> = {
  INSTALLATION: [
    item('Confirmar con el cliente la ubicación de las unidades'),
    item('Fijar soportes y unidades'),
    item('Conectar cañerías, desagüe y cableado'),
    item('Verificar ausencia de pérdidas'),
    item('Registrar marca, modelo y número de serie del equipo', false),
    ...CLOSING,
  ],
  PREVENTIVE_MAINTENANCE: [
    item('Limpiar filtros'),
    item('Limpiar serpentinas y bandeja de condensado'),
    item('Verificar desagüe'),
    item('Revisar conexiones eléctricas'),
    item('Medir temperatura de salida del aire', false),
    ...CLOSING,
  ],
  REPAIR: [
    item('Verificar la falla informada'),
    item('Identificar la causa'),
    item('Reparar o reemplazar la pieza'),
    item('Anotar repuestos usados en materiales', false),
    ...CLOSING,
  ],
  INSPECTION: [
    item('Revisar el estado general del equipo'),
    item('Verificar funcionamiento en frío y calor', false),
    item('Anotar hallazgos y recomendaciones'),
  ],
  OTHER: [item('Describir el trabajo realizado en el resultado')],
};

/** Ítems listos para guardar en una orden nueva (posiciones desde 1). */
export function checklistFor(
  serviceType: ServiceType,
): { position: number; label: string; required: boolean }[] {
  return CHECKLIST_TEMPLATES[serviceType].map((entry, index) => ({
    position: index + 1,
    ...entry,
  }));
}
