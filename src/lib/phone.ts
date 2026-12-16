/* Telefon numaraları: tek kayıt biçimi uluslararası E.164 → "+905321234567".
   Ekranda ülke seçici + ulusal numara; başındaki 0 (ülke içi arama öneki) otomatik atılır. */

export type Country = { iso: string; dial: string; min: number; max: number; trunk0?: boolean };

// [iso, ülke kodu, ulusal numara en az–en çok hane]. trunk0: ülke içinde numaralar 0 ile yazılır (0 atılır).
const RAW: [string, string, number, number, boolean?][] = [
  ["TR", "90", 10, 10, true], ["GB", "44", 9, 10, true], ["DE", "49", 7, 12, true], ["RU", "7", 10, 10], ["UA", "380", 9, 9, true],
  ["NL", "31", 9, 9, true], ["PL", "48", 9, 9], ["IE", "353", 7, 9, true], ["US", "1", 10, 10], ["IR", "98", 10, 10, true],
  ["KZ", "7", 10, 10], ["AZ", "994", 9, 9, true], ["GE", "995", 9, 9, true], ["BY", "375", 9, 9], ["FR", "33", 9, 9, true],
  ["IT", "39", 6, 11], ["ES", "34", 9, 9], ["BE", "32", 8, 9, true], ["AT", "43", 7, 13, true], ["CH", "41", 9, 9, true],
  ["SE", "46", 7, 9, true], ["NO", "47", 8, 8], ["DK", "45", 8, 8], ["FI", "358", 6, 10, true], ["CA", "1", 10, 10],
  ["AU", "61", 9, 9, true], ["NZ", "64", 8, 10, true], ["IL", "972", 8, 9, true], ["SA", "966", 9, 9, true], ["AE", "971", 8, 9, true],
  ["QA", "974", 8, 8], ["KW", "965", 8, 8], ["BH", "973", 8, 8], ["OM", "968", 8, 8], ["JO", "962", 8, 9, true],
  ["LB", "961", 7, 8, true], ["IQ", "964", 10, 10, true], ["SY", "963", 9, 9, true], ["EG", "20", 10, 10, true], ["CY", "357", 8, 8],
  ["GR", "30", 10, 10], ["BG", "359", 8, 9, true], ["RO", "40", 9, 9, true], ["HU", "36", 8, 9], ["CZ", "420", 9, 9],
  ["SK", "421", 9, 9, true], ["SI", "386", 8, 8, true], ["HR", "385", 8, 9, true], ["RS", "381", 8, 9, true], ["BA", "387", 8, 8, true],
  ["ME", "382", 8, 8, true], ["MK", "389", 8, 8, true], ["AL", "355", 8, 9, true], ["XK", "383", 8, 8, true], ["MD", "373", 8, 8, true],
  ["LT", "370", 8, 8], ["LV", "371", 8, 8], ["EE", "372", 7, 8], ["PT", "351", 9, 9], ["LU", "352", 6, 11],
  ["MT", "356", 8, 8], ["IS", "354", 7, 7], ["AM", "374", 8, 8, true], ["TM", "993", 8, 8], ["UZ", "998", 9, 9],
  ["KG", "996", 9, 9, true], ["TJ", "992", 9, 9], ["MN", "976", 8, 8], ["AF", "93", 9, 9, true], ["PK", "92", 10, 10, true],
  ["IN", "91", 10, 10, true], ["BD", "880", 10, 10, true], ["LK", "94", 9, 9, true], ["NP", "977", 8, 10], ["CN", "86", 11, 11, true],
  ["HK", "852", 8, 8], ["TW", "886", 9, 9, true], ["JP", "81", 9, 10, true], ["KR", "82", 9, 10, true], ["TH", "66", 8, 9, true],
  ["VN", "84", 9, 10, true], ["MY", "60", 9, 10, true], ["SG", "65", 8, 8], ["ID", "62", 9, 12, true], ["PH", "63", 10, 10, true],
  ["MA", "212", 9, 9, true], ["DZ", "213", 9, 9, true], ["TN", "216", 8, 8], ["LY", "218", 9, 9, true], ["NG", "234", 10, 10, true],
  ["KE", "254", 9, 9, true], ["ZA", "27", 9, 9, true], ["ET", "251", 9, 9, true], ["GH", "233", 9, 9, true], ["SD", "249", 9, 9, true],
  ["MX", "52", 10, 10], ["BR", "55", 10, 11], ["AR", "54", 10, 11], ["CL", "56", 9, 9], ["CO", "57", 10, 10],
  ["PE", "51", 9, 9], ["VE", "58", 10, 10, true], ["CU", "53", 8, 8], ["DO", "1", 10, 10], ["JM", "1", 10, 10],
];
export const COUNTRIES: Country[] = RAW.map(([iso, dial, min, max, trunk0]) => ({ iso, dial, min, max, trunk0: !!trunk0 }));
/** Listenin başında gösterilenler (salona en çok gelen ülkeler) */
export const FAVORITES = ["TR", "GB", "DE", "RU", "UA", "NL", "PL", "IE", "US", "IR"];
const BY_ISO = new Map(COUNTRIES.map((c) => [c.iso, c]));
export const countryByIso = (iso: string) => BY_ISO.get(iso) ?? BY_ISO.get("TR")!;

/** Aynı kodu paylaşan ülkelerde (+1, +7) varsayılan */
const DIAL_DEFAULT: Record<string, string> = { "1": "US", "7": "RU" };

export function flag(iso: string) {
  return iso.length === 2 ? String.fromCodePoint(...[...iso.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : "🌐";
}

const digits = (s: string) => s.replace(/\D/g, "");

/** "+44 7700 900123" gibi uluslararası yazımdan ülkeyi ve ulusal numarayı çıkarır (en uzun kod eşleşmesi). */
export function splitInternational(raw: string): { iso: string; national: string } | null {
  const s = raw.trim();
  if (!/^(\+|00)/.test(s)) return null;
  const d = digits(s.startsWith("00") ? s.slice(2) : s);
  for (const len of [3, 2, 1]) {
    const code = d.slice(0, len);
    const hit = COUNTRIES.filter((c) => c.dial === code);
    if (!hit.length) continue;
    let rest = d.slice(len);
    let iso = DIAL_DEFAULT[code] ?? hit[0].iso;
    if (code === "7" && /^[67]/.test(rest)) iso = "KZ"; // Kazakistan +7 6xx/7xx
    const c = countryByIso(iso);
    if (c.trunk0 && rest.startsWith("0")) rest = rest.slice(1); // "+90 0532…" gibi hatalı yazım
    return { iso, national: rest };
  }
  return null;
}

/** Ulusal numarayı temizler: yalnız rakam, ülke içi 0 öneki atılır. */
export function cleanNational(iso: string, raw: string) {
  let d = digits(raw);
  const c = countryByIso(iso);
  if (c.trunk0) d = d.replace(/^0+/, "");
  else if (iso === "US" || iso === "CA") d = d.replace(/^1(?=\d{10}$)/, "");
  return d;
}

export function toE164(iso: string, national: string) {
  const n = cleanNational(iso, national);
  return n ? `+${countryByIso(iso).dial}${n}` : "";
}

/** Kayıtlı değeri (E.164 ya da eski serbest yazım) ülke + ulusal numaraya ayırır. */
export function parseStored(value: string | null | undefined, fallbackIso = "TR"): { iso: string; national: string } {
  const v = (value ?? "").trim();
  if (!v) return { iso: fallbackIso, national: "" };
  const intl = splitInternational(v);
  if (intl) return intl;
  const d = digits(v);
  if (/^0?5\d{9}$/.test(d)) return { iso: "TR", national: d.replace(/^0/, "") };
  if (/^90\d{10}$/.test(d)) return { iso: "TR", national: d.slice(2) };
  return splitInternational("+" + d) ?? { iso: fallbackIso, national: d };
}

export type PhoneCheck = { ok: true } | { ok: false; reason: "short" | "long" | "tr_prefix" };
export function checkNational(iso: string, national: string): PhoneCheck {
  const n = cleanNational(iso, national), c = countryByIso(iso);
  if (!n) return { ok: true };
  if (n.length < c.min) return { ok: false, reason: "short" };
  if (n.length > c.max) return { ok: false, reason: "long" };
  if (iso === "TR" && !/^[2-58]/.test(n)) return { ok: false, reason: "tr_prefix" };
  return { ok: true };
}

/** Ekranda okunaklı gösterim: "+90 532 123 45 67" (TR), diğerleri 3'erli gruplar */
export function formatPhone(e164: string | null | undefined) {
  if (!e164) return "";
  const p = parseStored(e164);
  const c = countryByIso(p.iso), n = p.national;
  if (!n) return e164;
  if (p.iso === "TR" && n.length === 10) return `+90 ${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6, 8)} ${n.slice(8)}`;
  return `+${c.dial} ${n.replace(/(\d{3})(?=\d{3,})/g, "$1 ")}`;
}
