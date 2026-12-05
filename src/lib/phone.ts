// Phone numbers from the call log ("098765 43210"), WhatsApp notifications ("+91 98765 43210")
// and typed demo numbers all become one id: digits only, with the country code.
// Default country code comes from PHONE_COUNTRY_CODE (India = 91).

export function normalizePhone(raw: string, countryCode = process.env.PHONE_COUNTRY_CODE || "91"): string | null {
  const s = raw.trim();
  if (!/^[+0-9][0-9 ()-]*$/.test(s)) return null; // a contact name, not a number
  let d = s.replace(/\D/g, "");
  if (s.startsWith("+")) return d.length >= 8 && d.length <= 15 ? d : null;
  if (d.startsWith("00")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = countryCode + d.slice(1);
  else if (d.length === 10) d = countryCode + d;
  return d.length >= 4 && d.length <= 15 ? d : null;
}

/** wa.me link that opens a WhatsApp chat with the text typed in (the person still presses send). */
export const waLink = (digits: string, text?: string) =>
  `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;

/** Constant-time compare for webhook secrets. */
export function sameSecret(a: string | null | undefined, b: string | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}
