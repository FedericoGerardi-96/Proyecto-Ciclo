import { PasswordService } from './password.service.js';

describe('PasswordService', () => {
  const passwords = new PasswordService();

  it('genera hashes Argon2id con los parámetros de OWASP y sal aleatoria', async () => {
    const a = await passwords.hash('una-clave-larga');
    const b = await passwords.hash('una-clave-larga');

    expect(a).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(a).not.toBe(b);
  });

  it('verifica la contraseña correcta y rechaza una incorrecta', async () => {
    const stored = await passwords.hash('una-clave-larga');
    await expect(passwords.verify(stored, 'una-clave-larga')).resolves.toBe(true);
    await expect(passwords.verify(stored, 'otra-clave-larga')).resolves.toBe(false);
  });

  it('rechaza cuando no hay hash (usuario inexistente o sin contraseña)', async () => {
    await expect(passwords.verify(null, 'cualquiera')).resolves.toBe(false);
    await expect(passwords.verify(undefined, 'cualquiera')).resolves.toBe(false);
  });

  it('rechaza un hash corrupto en lugar de lanzar', async () => {
    await expect(passwords.verify('no-es-un-hash', 'cualquiera')).resolves.toBe(false);
  });
});
