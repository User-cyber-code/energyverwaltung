/** German formatting helpers used when turning database rows into DTOs. */

const TIME_ZONE = "Europe/Berlin";

const dateTimeFormat = new Intl.DateTimeFormat("de-DE", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const dateFormat = new Intl.DateTimeFormat("de-DE", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const euroFormat = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });

/** Formats a timestamp as "31.08.2026, 16:42" in German local time. */
export function formatDateTime(value: Date): string {
  return dateTimeFormat.format(value);
}

/** Formats a date as "31.08.2026" in German local time. */
export function formatDate(value: Date): string {
  return dateFormat.format(value);
}

/** Formats euro cents as "99,00 €". */
export function formatEuroCents(cents: number): string {
  return euroFormat.format(cents / 100).replace(/\u00a0/g, " ");
}
