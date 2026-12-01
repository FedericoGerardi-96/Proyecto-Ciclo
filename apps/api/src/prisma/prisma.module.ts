import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';
import { ScopedDb } from './scoped-db.js';

@Global()
@Module({
  providers: [PrismaService, ScopedDb],
  exports: [PrismaService, ScopedDb],
})
export class PrismaModule {}
