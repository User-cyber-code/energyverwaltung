/** Phone numbers as WhatsApp uses them: digits only, with the country code. */

/** "0151 2345-6789", "+49 151 23456789" and "0049…" → "4915123456789"; a leading 0 means Germany. */
export function normalizePhone(phone: string): string {
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\(0\)/g, "").replace(/\D/g, "");
  if (trimmed.startsWith("+")) return digits;
  if (digits.startsWith("00")) return digits.slice(2);
  return digits.startsWith("0") ? `49${digits.slice(1)}` : digits;
}

/** "4915123456789" → "+49 151 23456789", other countries → "+<digits>". */
export function formatPhone(digits: string): string {
  const german = digits.match(/^49(\d{3})(\d+)$/);
  return german ? `+49 ${german[1]} ${german[2]}` : digits ? `+${digits}` : "";
}
