import { ServiceType } from '../../../generated/prisma/enums.js';
import { CHECKLIST_TEMPLATES, checklistFor } from './checklist-templates.js';
import { formatWorkOrderNumber } from './work-order-number.js';

describe('plantillas de checklist', () => {
  it('hay una plantilla para cada tipo de servicio, con al menos un paso obligatorio', () => {
    for (const type of Object.values(ServiceType)) {
      const template = CHECKLIST_TEMPLATES[type];
      expect(template.length, type).toBeGreaterThan(0);
      expect(
        template.some((step) => step.required),
        type,
      ).toBe(true);
    }
  });

  it('los textos entran en la columna (160) y no se repiten dentro de una plantilla', () => {
    for (const [type, template] of Object.entries(CHECKLIST_TEMPLATES)) {
      const labels = template.map((step) => step.label);
      expect(new Set(labels).size, type).toBe(labels.length);
      for (const label of labels) {
        expect(label.trim().length).toBeGreaterThan(0);
        expect(label.length).toBeLessThanOrEqual(160);
      }
    }
  });

  it('numera los pasos desde 1, en orden', () => {
    const items = checklistFor('PREVENTIVE_MAINTENANCE');
    expect(items.map((i) => i.position)).toEqual(
      items.map((_, index) => index + 1),
    );
    expect(items[0]).toEqual({
      position: 1,
      label: 'Limpiar filtros',
      required: true,
    });
  });
});

describe('número de orden', () => {
  it('se muestra con al menos cuatro dígitos', () => {
    expect(formatWorkOrderNumber(1)).toBe('#0001');
    expect(formatWorkOrderNumber(42)).toBe('#0042');
    expect(formatWorkOrderNumber(12345)).toBe('#12345');
  });
});
