/**
 * Fechas y horas «de pared» (sin zona): el día y la ventana de una visita son
 * los de la empresa, no instantes. En la API viajan como `YYYY-MM-DD` y
 * `HH:mm`; Prisma los lee y escribe como `Date` en UTC.
 */

/** Día actual (YYYY-MM-DD) en una zona horaria IANA. */
export function todayIn(timeZone: string, now = new Date()): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** `YYYY-MM-DD` → valor de una columna DATE. */
export function dateToDb(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

/** Columna DATE → `YYYY-MM-DD`. */
export function dateFromDb(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** `HH:mm` → valor de una columna TIME. */
export function timeToDb(time: string): Date {
  return new Date(`1970-01-01T${time}:00Z`);
}

/** Columna TIME → `HH:mm`. */
export function timeFromDb(time: Date): string {
  return time.toISOString().slice(11, 16);
}
