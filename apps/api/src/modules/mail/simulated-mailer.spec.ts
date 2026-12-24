import { Logger } from '@nestjs/common';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AppConfig } from '../../config/app-config.service.js';
import { MailModule } from './mail.module.js';
import type { Mailer } from './mailer.js';
import { SimulatedMailer, UnavailableMailer } from './simulated-mailer.js';

const message = {
  to: 'ana@climasur.example',
  subject: 'Asunto',
  text: 'Enlace: https://x.example/#secreto',
};

describe('Emails', () => {
  afterEach(() => vi.restoreAllMocks());

  it('en desarrollo muestra el email rotulado como simulación y lo agrega al archivo', async () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockReturnValue(undefined);
    const dir = await mkdtemp(join(tmpdir(), 'ciclo-mail-'));
    try {
      const file = join(dir, 'emails.jsonl');
      const mailer = new SimulatedMailer(file);
      await mailer.send(message);
      await mailer.send(message);
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining('No se mandó ningún email'),
      );
      const lines = (await readFile(file, 'utf8')).trim().split('\n');
      expect(lines.map((line) => JSON.parse(line) as unknown)).toEqual([
        message,
        message,
      ]);
    } finally {
      await rm(dir, { recursive: true });
    }
  });

  it('en producción nunca usa la simulación', async () => {
    const [provider] = Reflect.getMetadata('providers', MailModule) as [
      { useFactory: (config: AppConfig) => Mailer },
    ];
    const mailer = provider.useFactory({ isProduction: true } as AppConfig);
    expect(mailer).toBeInstanceOf(UnavailableMailer);
    expect(mailer.available).toBe(false);
    await expect(mailer.send(message)).rejects.toThrow('proveedor de email');
  });
});
