import type { Lang } from "@/lib/booking/i18n";

/* Online randevu sayfasında "masaj" kelimesi geçmez, "vücut bakımı" yazılır (Adem, 27.12.2026).
   Yalnız bu sayfanın görünümü: CRM, takvim ve raporlardaki adlar aynı kalır. */

export const isMassage = (s: string) => /masaj|massage|массаж/i.test(s.replace(/İ/g, "i"));

/** Ad zaten bir bölge söylüyorsa yalnız "Bakımı" denir (Kafa Bakımı); "Tüm Vücut Vücut Bakımı" olmasın */
export function bodyCare(text: string, lang: Lang): string {
  if (!isMassage(text)) return text;
  const outside = text.replace(/\([^)]*\)/g, "");
  if (lang === "tr") {
    const part = /Vücut|Yüz|Sırt|Kafa|Ayak|Omuz/i.test(outside);
    return text
      .replace(/(Aroma|Chiro)masaj[ıi]?/gi, "$1 Vücut Bakımı")
      .replace(/masaj[ıi]?|massage/gi, part ? "Bakımı" : "Vücut Bakımı");
  }
  if (lang === "en") {
    const part = /\b(body|face|back|head|foot|neck)\b/i.test(outside);
    return text.replace(/chiromassage/gi, "Chiro Body Care").replace(/massage/gi, part ? "Care" : "Body Care");
  }
  const upper = (m: string, s: string) => (m[0] === "М" ? s[0].toUpperCase() + s.slice(1) : s);
  return text
    .replace(/массажн\p{L}+ /giu, "")
    .replace(/массаж всего тела/gi, (m) => upper(m, "уход за всем телом"))
    .replace(/массаж стоп/gi, (m) => upper(m, "уход за стопами"))
    .replace(/массаж головы/gi, (m) => upper(m, "уход за головой"))
    .replace(/массаж шеи и плеч/gi, (m) => upper(m, "уход за шеей и плечами"))
    .replace(/(арома|хиро)массаж/gi, "$1-уход за телом")
    .replace(/массаж/gi, (m) => upper(m, "уход за телом"));
}
