/* Mesaj şablonları: değişken doldurma, dil seçimi, WhatsApp tıkla-gönder bağlantısı. */
import { fmtDate, fmtTime } from "@/lib/format";

export type MsgKind = "reminder" | "thanks" | "birthday" | "winback" | "online_confirmed" | "created" | "cancelled" | "rebook" | "rescheduled" | "holiday_newyear" | "holiday_valentine" | "holiday_womens" | "holiday_mothers" | "holiday_ramazan" | "holiday_kurban" | "holiday_christmas" | "holiday_orthodox";
export type MsgLocale = "tr" | "en" | "ru";
/** Günlük listeler (Sohbetler sayfası) */
export const KINDS: { key: MsgKind; label: string; hint: string }[] = [
  { key: "reminder", label: "Hatırlatma", hint: "Seçilen günün randevuları (varsayılan: yarın)" },
  { key: "thanks", label: "Teşekkür / yorum", hint: "Seçilen gün tamamlanan ziyaretler" },
  { key: "birthday", label: "Doğum günü", hint: "Önümüzdeki 7 gün içinde doğum günü olanlar" },
  { key: "winback", label: "Geri kazanım", hint: "Son ziyareti 60 günden eski, pazarlama izni olan müşteriler" },
];
/** Bir olayla kendiliğinden giden mesajlar (WhatsApp köprüsü üzerinden) */
export const EVENT_KINDS: { key: MsgKind; label: string; hint: string }[] = [
  { key: "created", label: "Randevu oluşturuldu", hint: "Salonda randevu oluşturulunca müşteriye gider" },
  { key: "online_confirmed", label: "Online randevu onayı", hint: "Online talep onaylanınca müşteriye hemen gider" },
  { key: "rescheduled", label: "Randevu saati değişti", hint: "Randevunun günü/saati değişince müşteriye gider" },
  { key: "cancelled", label: "Randevu iptali", hint: "Randevu iptal edilince müşteriye gider" },
  { key: "rebook", label: "İptal sonrası davet", hint: "İptalden 1 gün sonra yeniden randevu daveti" },
];
/** Özel gün tebrikleri (tüm müşterilere; dakikada en fazla ~3 mesaj) */
export const HOLIDAY_KINDS: { key: MsgKind; label: string; hint: string }[] = [
  { key: "holiday_newyear", label: "Yılbaşı", hint: "31 Aralık, 10:00'dan itibaren" },
  { key: "holiday_valentine", label: "Sevgililer Günü", hint: "14 Şubat" },
  { key: "holiday_womens", label: "Kadınlar Günü", hint: "8 Mart, kadın müşterilere" },
  { key: "holiday_mothers", label: "Anneler Günü", hint: "Mayıs'ın 2. pazarı, kadın müşterilere" },
  { key: "holiday_ramazan", label: "Ramazan Bayramı", hint: "Bayramın 1. günü, Türk müşterilere" },
  { key: "holiday_kurban", label: "Kurban Bayramı", hint: "Bayramın 1. günü, Türk müşterilere" },
  { key: "holiday_christmas", label: "Noel", hint: "25 Aralık, İngilizce konuşan müşterilere" },
  { key: "holiday_orthodox", label: "Ortodoks Noeli", hint: "7 Ocak, Rusça konuşan müşterilere" },
];
export const ALL_KINDS = [...KINDS, ...EVENT_KINDS, ...HOLIDAY_KINDS];
export const VARS = ["{ad}", "{tarih}", "{saat}", "{hizmetler}", "{personel}", "{toplam}", "{salon}", "{yorum_link}", "{son_ziyaret}", "{randevu_link}", "{yil}"];

export function pickLocale(c: { locale?: string | null; phone?: string | null; nationality?: string | null; first_name?: string | null; last_name?: string | null }): MsgLocale {
  const l = (c.locale ?? "").toLowerCase();
  if (/[\u0400-\u04FF]/.test(`${c.first_name ?? ""}${c.last_name ?? ""}`)) return "ru"; // Kiril isim → Rusça
  if (l.startsWith("tr")) return "tr";
  if (l.startsWith("ru") || l.startsWith("uk")) return "ru";
  if (l.startsWith("en")) return "en";
  const p = (c.phone ?? "").replace(/\D/g, "");
  if (p.startsWith("90")) return "tr";
  if (p.startsWith("7") || p.startsWith("375") || p.startsWith("380") || p.startsWith("77")) return "ru";
  return "en";
}

export type Fill = { yil?: string; randevu_link?: string; ad: string; tarih?: string; saat?: string; hizmetler?: string; personel?: string; toplam?: string; salon: string; yorum_link?: string; son_ziyaret?: string };

/** Değişkenleri doldurur; paragraf düzenini (satır sonlarını) korur.
    Değeri boş kalan değişkenin bulunduğu satır (ör. "• Uzmanınız: {personel}") tamamen çıkarılır. */
export function fill(template: string, f: Fill) {
  const vals = f as Record<string, string | undefined>;
  const lines = template.replace(/\r\n/g, "\n").split("\n").flatMap((line) => {
    let empty = false;
    const out = line.replace(/\{(\w+)\}/g, (m, k: string) => {
      if (!(k in vals)) return m;
      const v = (vals[k] ?? "").trim();
      if (!v) empty = true;
      return v;
    });
    return empty ? [] : [out.replace(/[ \t]{2,}/g, " ").trimEnd()];
  });
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function waLink(phone: string, text: string) {
  const digits = phone.replace(/\D/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export function fmtForLocale(iso: string, locale: MsgLocale) {
  const d = new Date(iso.length === 10 ? iso + "T12:00:00+03:00" : iso);
  const lang = locale === "tr" ? "tr-TR" : locale === "ru" ? "ru-RU" : "en-GB";
  return new Intl.DateTimeFormat(lang, { day: "numeric", month: "long", weekday: "long", timeZone: "Europe/Istanbul" }).format(d);
}

export { fmtDate, fmtTime };
