import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Donde la API de las pruebas deja los emails simulados (`MAIL_OUTBOX_FILE`). */
export const OUTBOX_FILE = join(tmpdir(), 'ciclo-e2e-emails.jsonl');

interface SimulatedEmail {
  to: string;
  subject: string;
  text: string;
}

export async function emailsTo(address: string): Promise<SimulatedEmail[]> {
  const content = await readFile(OUTBOX_FILE, 'utf8').catch(() => '');
  return content
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as SimulatedEmail)
    .filter((email) => email.to === address);
}
