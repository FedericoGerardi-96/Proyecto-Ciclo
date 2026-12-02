import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, type UrlTree } from '@angular/router';
import { authGuard, guestGuard } from './auth.guards';

/** Corre el guard como lo hace el router (en contexto de inyección). */
const run = (guard: typeof authGuard) =>
  TestBed.runInInjectionContext(() => guard({} as never, {} as never)) as Promise<boolean | UrlTree>;

describe('guards de sesión', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const respondMe = async (status: 200 | 401, slugs: string[] = []) => {
    // Deja que el guard llegue al request antes de responder.
    await Promise.resolve();
    const req = http.expectOne('/api/v1/me');
    if (status === 401) {
      req.flush({ error: { code: 'UNAUTHENTICATED' } }, { status: 401, statusText: 'Unauthorized' });
    } else {
      req.flush({
        user: { id: 'u', email: 'ana@climasur.example', displayName: 'Ana' },
        memberships: slugs.map((slug) => ({
          id: slug,
          role: 'OWNER',
          tenant: { id: slug, name: slug, slug, status: 'ACTIVE', primaryColor: '#0E7490', primaryContrastColor: '#FFFFFF' },
        })),
      });
    }
  };

  it('sin sesión, la ruta privada redirige al login', async () => {
    const result = run(authGuard);
    await respondMe(401);
    const tree = (await result) as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(tree)).toBe('/login');
  });

  it('con sesión, deja pasar a la ruta privada', async () => {
    const result = run(authGuard);
    await respondMe(200, ['climasur']);
    expect(await result).toBe(true);
  });

  it('con sesión, el login redirige a su empresa', async () => {
    const result = run(guestGuard);
    await respondMe(200, ['climasur']);
    const tree = (await result) as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(tree)).toBe('/climasur');
  });

  it('sin sesión, el login se muestra', async () => {
    const result = run(guestGuard);
    await respondMe(401);
    expect(await result).toBe(true);
  });
});
