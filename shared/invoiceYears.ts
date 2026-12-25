/** Bills by year. Used by the list "Rechnungen" and by the ZIP download, so both contain the same bills. */

/** Choice that shows the bills of every year. */
export const ALL_YEARS = "alle";

/** "12.02.2026" → "2026"; empty if the text does not end with a year. */
function yearOfDate(date: string): string {
  return date.trim().match(/\d{4}$/)?.[0] ?? "";
}

/** The bills whose document date lies in the chosen year. */
export function filterInvoicesByYear<T extends { date: string }>(invoices: T[], year: string): T[] {
  return year === ALL_YEARS ? invoices : invoices.filter((invoice) => yearOfDate(invoice.date) === year);
}

/** Years to choose from, newest first: the current one and every year with a bill. */
export function listInvoiceYears(invoices: { date: string }[]): string[] {
  const years = new Set([String(new Date().getFullYear()), ...invoices.map((invoice) => yearOfDate(invoice.date))]);
  years.delete("");
  return [...years].sort().reverse();
}
