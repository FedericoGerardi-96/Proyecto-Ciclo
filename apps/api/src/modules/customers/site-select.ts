import type { Prisma } from '../../generated/prisma/client.js';
import type { SiteResponse } from './dto/sites.dto.js';

/** Columnas de una sede en las respuestas, con la cantidad de equipos. */
export const SITE_SELECT = {
  id: true,
  name: true,
  streetAddress: true,
  addressDetails: true,
  locality: true,
  province: true,
  postalCode: true,
  accessNotes: true,
  _count: { select: { equipment: true } },
} satisfies Prisma.CustomerSiteSelect;

export type SiteRow = Prisma.CustomerSiteGetPayload<{ select: typeof SITE_SELECT }>;

export function toSiteResponse({ _count, ...site }: SiteRow): SiteResponse {
  return { ...site, equipmentCount: _count.equipment };
}
