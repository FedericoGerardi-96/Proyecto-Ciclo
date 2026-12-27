import { createHash } from 'node:crypto';
import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { ScopedDb } from '../../prisma/scoped-db.js';
import type { TenantContext } from '../tenancy/tenant-context.js';
import { LOGO_MAX_SIDE, readLogoImage } from './logo-image.js';

/**
 * Logo de la empresa activa (ADR-008). Único lugar que sabe dónde se guarda la
 * imagen: pasar a un almacenamiento de objetos cambia solo este archivo.
 */
@Injectable()
export class LogoService {
  constructor(private readonly db: ScopedDb) {}

  async read(ctx: TenantContext): Promise<{ content: Uint8Array; contentType: string }> {
    const logo = await this.db.forTenant(ctx, (tx) =>
      tx.tenantLogo.findUnique({
        where: { tenantId: ctx.tenantId },
        select: { content: true, contentType: true },
      }),
    );
    if (!logo) {
      throw new NotFoundException({ code: 'LOGO_NOT_FOUND', message: 'La empresa no tiene logo' });
    }
    return logo;
  }

  /** `body` es un Buffer solo si el cliente mandó uno de los tipos admitidos. */
  async replace(ctx: TenantContext, body: unknown): Promise<void> {
    const image = Buffer.isBuffer(body) ? readLogoImage(body) : null;
    if (!Buffer.isBuffer(body) || !image) {
      throw new UnprocessableEntityException({
        code: 'LOGO_INVALID',
        message: 'El logo tiene que ser una imagen PNG o JPG',
      });
    }
    if (image.width > LOGO_MAX_SIDE || image.height > LOGO_MAX_SIDE) {
      throw new UnprocessableEntityException({
        code: 'LOGO_TOO_LARGE',
        message: `El logo puede medir hasta ${LOGO_MAX_SIDE} píxeles de lado`,
      });
    }

    const data = { content: new Uint8Array(body), contentType: image.contentType };
    const logoObjectKey = createHash('sha256').update(body).digest('hex');
    await this.db.forTenant(ctx, async (tx) => {
      await tx.tenantLogo.upsert({
        where: { tenantId: ctx.tenantId },
        create: { tenantId: ctx.tenantId, ...data },
        update: data,
      });
      await tx.tenantSettings.upsert({
        where: { tenantId: ctx.tenantId },
        create: { tenantId: ctx.tenantId, logoObjectKey },
        update: { logoObjectKey },
      });
    });
  }

  /** Quitarlo dos veces no es un error. */
  async remove(ctx: TenantContext): Promise<void> {
    await this.db.forTenant(ctx, async (tx) => {
      await tx.tenantLogo.deleteMany({ where: { tenantId: ctx.tenantId } });
      await tx.tenantSettings.updateMany({ where: { tenantId: ctx.tenantId }, data: { logoObjectKey: null } });
    });
  }
}
