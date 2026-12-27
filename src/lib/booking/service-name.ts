import type { Lang } from "@/lib/booking/i18n";
import { bodyCare, isMassage } from "@/lib/booking/body-care";

/* Online randevu sayfası için hizmet adlarını okunur yazıma çevirir ("LAZER EPİLASYON TÜM YÜZ" → "Lazer Epilasyon Tüm Yüz").
   Yalnız görünümü değiştirir: CRM'deki hizmet adı, takvim ve raporlar aynı kalır. */

type Names = { name_tr: string; name_en?: string; name_ru?: string };

const KEEP = new Set(["IPL", "RF", "РФ", "SPA", "DNA", "AHA", "HA", "TMC", "ТМС", "NAD", "PDRN", "LPG", "DH", "XL", "ДНК", "АНА", "ГК"]);
const MINOR: Record<Lang, Set<string>> = {
  tr: new Set(["ve", "ile", "için", "veya", "ya", "da"]),
  en: new Set(["and", "or", "for", "with", "of", "the", "from", "by", "to", "in"]),
  ru: new Set(),
};
// İçinde noktasız büyük I geçen yabancı kelimeler: Türkçe kurala göre küçültülürse "peelıng" olur
const FOREIGN = new Set("ACTION AGING AKVAPEELING ALGINAT ALGINATE ANTI ANTIPIGMENT ANTIPİGMENT ASID BIO BRIGHT CARAVAGGIO CHILI DOTLINE EPILASYON EPILATION ESABIOPEEL GALILEO HYDROFACIAL INTENSE KOMBINASYON LIFTING LINE LIPOSONIX LİPODRAIN LOMI MICHELANGELO MODELING MODELLING OILY PEELING PHASIC PILING PREMIUM PRIMA RENAISSANCE SIGNATURE SKIN SKINREVIVE SLIM SUSHI TIZIANO ULTIMAX YUMEIHO".split(" "));
const FIXED: Record<string, string> = { TEMIZLIĞI: "Temizliği", KIŞ: "Kış", MARİNA: "Marina", MARINA: "Marina", FRENÇ: "French", REVİTAL: "Revital", TRAŞ: "Tıraş", TRAŞİ: "Tıraşı", ELPARMAKLARI: "El Parmakları", Kadın: "Women", Erkek: "Men", "TMС": "TMC" };
const RU_PROPER = new Set("рафаэлло тициано караваджо микеланджело ляпко жаке ультимакс ультера дотлайн киара".split(" "));

/** DIKIDI'den yarım ya da başka dilde gelmiş adlar (anahtar: CRM'deki Türkçe ad) */
const OVERRIDES: Record<string, Partial<Record<Lang, string>>> = {
  "SKINREVIVE – ÇATLAKLAR, YARALAR, DURGUN LEKEL": { tr: "Skinrevive – Çatlaklar, Yara İzleri, Durgun Lekeler" },
  "HASSAS VE ALERJİK CİLTLER İÇ": { tr: "Hassas ve Alerjik Ciltler için Laktobiyonik Peeling" },
  "NORMAL VE KARMA CİLTLER İÇİN 3D": { tr: "3D Derin Temizlik — Normal ve Karma Cilt" },
  "5D ULTIMAX ULTRA LIFTING — İNTİM GENÇLE": { tr: "5D Ultimax Ultra Lifting — İntim Gençleştirme" },
  "B. PHASIC PEELING — PROBLEMLİ, YAĞLI": { tr: "B. Phasic Peeling — Problemli, Yağlı Cilt" },
  "BAMBOO CHARCOAL ALGİNATE MASK FOR OILY SKIN CARE": { tr: "Yağlı Ciltler için Bambu Kömürlü Aljinat Maske" },
  "LASER EPILATION İNTERGLUTEAL FOLD": { tr: "Lazer Epilasyon Kalça Arası" },
  "Waxing Brazilian bikini (female)": { tr: "Ağda Brezilya Bikini (Kadın)" },
  "DOĞAL İNCİ TOZU BAZLI VÜCUT PEELİNGi": { tr: "Doğal İnci Tozu Bazlı Vücut Peelingi" },
  "GELİŞMİŞ SİĞİL TEMİZLEME ( 4 - 10ad)": { tr: "Gelişmiş Siğil Temizleme (4–10 adet)" },
  "LAZER EPİLASYON KOLTUK ALTLAR": { tr: "Lazer Epilasyon Koltuk Altı" },
  "JAPAN MANİKÜRE": { tr: "Japon Manikür" },
  "RENKLİ BAZ İLE GÜÇLENDİRME": { en: "Strengthening with Color Base" },
  "Posture Balance Massage (Lokal)": { tr: "Posture Balance Vücut Bakımı (Bölgesel)", en: "Posture Balance Body Care (Local)" },
  "Posture Balance Massage (Full body)": { tr: "Posture Balance Vücut Bakımı (Tüm Vücut)" },
  "MODELING FACE MASSAGE": { tr: "Modeling Yüz Bakımı" },
  "BAL LİFTİNG MASAJI": { tr: "Bal Lifting Yüz Bakımı", en: "Honey Lifting Face Care", ru: "Медовый лифтинг-уход за лицом" },
  "FRANSIZ LENF DRENAJ MASAJI": { tr: "Fransız Lenf Drenaj Yüz Bakımı", en: "French Lymph Drainage Care for Face, Neck & Décolleté “Druessor”", ru: "Французский лимфодренажный уход за лицом, шеей и декольте «Druessor»" },
  "TALKLI JACQUET MASAJI": { tr: "Talklı Jacquet Yüz Bakımı", en: "Jacquet Face Care with Talc", ru: "Уход за лицом Жаке с тальком" },
  "AYAK MASAJI SPA": { tr: "Ayak SPA Bakımı", en: "Foot SPA Care", ru: "SPA-уход за стопами" },
  "ÇOCUK MASAJI BÖLGESİ": { tr: "Çocuk Vücut Bakımı (Bölgesel)", en: "Children’s Body Care (Local)" },
  "SELÜLİT KARŞITI MANUEL MASAJ tüm vücut": { tr: "Selülit Karşıtı Manuel Tüm Vücut Bakımı", en: "Anti-cellulite Manual Full Body Care" },
  "Hamile Masajı": { en: "Prenatal Body Care" },
  "1 Body Care Consultant": { tr: "Vücut Bakım Danışmanlığı", en: "Body Care Consultation" },
};

const cap = (w: string, loc: string) => w.charAt(0).toLocaleUpperCase(loc) + w.slice(1);

function word(w: string, lang: Lang, first: boolean, afterQuote: boolean): string {
  if (KEEP.has(w)) return w;
  if (/^[A-Z]$/.test(w)) return w;
  if (FIXED[w] && !(lang === "tr" && /^(Kadın|Erkek)$/.test(w))) return FIXED[w];
  const cyr = /[а-яё]/i.test(w);
  if (cyr) {
    const low = w === w.toUpperCase() ? w.toLowerCase() : w;
    return first || afterQuote || RU_PROPER.has(low.toLowerCase()) ? cap(low, "ru") : low;
  }
  // karışık yazılmış markalar (LipoSonix gibi) olduğu gibi kalır
  const mixed = w !== w.toLocaleUpperCase("tr") && w !== w.toUpperCase() && w.slice(1) !== w.slice(1).toLocaleLowerCase("tr");
  if (mixed) return w;
  const foreign = lang !== "tr" || FOREIGN.has(w);
  const loc = foreign ? "en" : "tr";
  const low = foreign ? w.replace(/İ/g, "I").toLowerCase() : w.toLocaleLowerCase("tr");
  if (!first && MINOR[lang].has(low)) return low;
  return cap(low, loc);
}

export function prettify(raw: string, lang: Lang): string {
  const s = raw.replace(/\s+/g, " ").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").replace(/(?<!NAD|\d)\s*\+\s+|\s+\+\s*/g, " + ").replace(/\byada\b/gi, "ya da").trim();
  let first = true;
  return s.replace(/[\p{L}]+/gu, (w, i: number) => {
    const prev = s[i - 1] ?? "";
    // kelime sonu ekleri: WOMEN'S → Women's
    if (/['’]/.test(prev) && w.length <= 2) return w.toLowerCase();
    if (/\d/.test(prev) && w.length > 1 && w === w.toLowerCase()) return w;
    const out = /^(ml|мл|cm|dk|min)$/i.test(w) ? w.toLowerCase() : word(w, lang, first, /[«“"]/.test(prev));
    first = false;
    return out;
  });
}

const CAMPAIGN = /^(kampanya|campaign|акция)\s*[–—-]\s*/i;

/** Müşterinin dilindeki ad; o dilde yoksa Rusça için önce İngilizce, sonra Türkçe */
export function serviceLabel(row: Names, lang: Lang): { name: string; campaign: boolean } {
  const order: Lang[] = lang === "ru" ? ["ru", "en", "tr"] : lang === "en" ? ["en", "tr"] : ["tr", "en"];
  const src = { tr: row.name_tr, en: row.name_en, ru: row.name_ru };
  const used = order.find((l) => src[l]?.trim()) ?? "tr";
  const raw = (src[used] ?? "").trim();
  const campaign = CAMPAIGN.test(raw) || CAMPAIGN.test(row.name_tr);
  return { name: OVERRIDES[row.name_tr]?.[used] ?? bodyCare(prettify(raw.replace(CAMPAIGN, ""), used), used), campaign };
}

/** Tek başına alınmayan ek işlemler (söküm, krem, satış, tekrar kontrol…) listenin sonuna iner */
const EXTRA = /ÇIKAR(MA|TMA)|ANESTEZ|SATIŞI|TRAŞ|KENDİ ÜRÜNÜ|TEKRAR DANIŞMANLIK|TEK TIRNAK|1 TIRNAK|ATEŞ NOKTASI|Вебинар/;
export const isExtra = (row: Names) => EXTRA.test(row.name_tr);

/** Müşteriye giden WhatsApp mesajındaki hizmet adı: masaj hizmetleri online sayfadaki gibi "vücut bakımı" yazılır, diğerleri CRM'deki gibi kalır (Adem, 27.12.2026) */
export function messageServiceName(row: { name_tr: string; name_en?: string | null; name_ru?: string | null }, lang: Lang): string {
  const n = { name_tr: row.name_tr, name_en: row.name_en ?? "", name_ru: row.name_ru ?? "" };
  if (isMassage(`${n.name_tr} ${n.name_en} ${n.name_ru}`)) return serviceLabel(n, lang).name;
  return (lang === "en" ? n.name_en : lang === "ru" ? n.name_ru : "") || n.name_tr;
}
