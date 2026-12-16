/* Esnek fiyatlar (DIKIDI "Гибкие цены"): gün / tarih aralığı / saat / hizmet / uzman kuralına göre
   hizmet fiyatını otomatik değiştirir. Takvim (istemci), hızlı randevu ve online randevu (sunucu) aynı fonksiyonu kullanır. */

export type PriceRule = {
  id: string;
  name: string;
  is_active: boolean;
  days: number[];            // 1=Pzt … 7=Paz; boş = her gün
  date_from: string | null;  // YYYY-MM-DD
  date_to: string | null;
  time_from: string | null;  // HH:MM[:SS]
  time_to: string | null;
  service_ids: string[];     // boş = tüm hizmetler
  staff_ids: string[];       // boş = tüm uzmanlar
  mode: "percent" | "amount" | "fixed";
  value: number;
  online: boolean;
  sort_order: number;
};

export const PRICE_RULE_COLUMNS = "id, name, is_active, days, date_from, date_to, time_from, time_to, service_ids, staff_ids, mode, value, online, sort_order";

const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + (m || 0); };
/** ISO hafta günü (İstanbul takvim günü için): 1 = Pazartesi … 7 = Pazar */
const weekday = (isoDate: string) => { const w = new Date(`${isoDate}T12:00:00Z`).getUTCDay(); return w === 0 ? 7 : w; };

export type PriceCtx = { serviceId: string | null; staffId: string | null; date: string; time: string; online?: boolean };

export function ruleMatches(r: PriceRule, c: PriceCtx): boolean {
  if (!r.is_active) return false;
  if (c.online && !r.online) return false;
  if (!c.date || !/^\d{4}-\d{2}-\d{2}$/.test(c.date)) return false;
  if (r.date_from && c.date < r.date_from) return false;
  if (r.date_to && c.date > r.date_to) return false;
  if (r.days?.length && !r.days.includes(weekday(c.date))) return false;
  if (r.time_from && r.time_to) {
    if (!/^\d{1,2}:\d{2}/.test(c.time)) return false;
    const m = toMin(c.time);
    if (m < toMin(r.time_from) || m >= toMin(r.time_to)) return false;
  }
  if (r.service_ids?.length && (!c.serviceId || !r.service_ids.includes(c.serviceId))) return false;
  if (r.staff_ids?.length && (!c.staffId || !r.staff_ids.includes(c.staffId))) return false;
  return true;
}

const round = (n: number) => Math.max(0, Math.round(n));

export function applyRule(base: number, r: PriceRule): number {
  const v = Number(r.value) || 0;
  if (r.mode === "fixed") return round(v);
  if (r.mode === "amount") return round(base + v);
  return round(base * (1 + v / 100));
}

/** İlk uyan kural (sort_order, sonra ad) uygulanır. Kural yoksa fiyat değişmez. */
export function flexPrice(base: number, rules: PriceRule[] | undefined | null, c: PriceCtx): { price: number; rule: PriceRule | null } {
  if (!rules?.length || !c.serviceId) return { price: base, rule: null };
  const r = [...rules].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)).find((x) => ruleMatches(x, c));
  return r ? { price: applyRule(base, r), rule: r } : { price: base, rule: null };
}

/** Kuralın kısa açıklaması: "%20 indirim", "+300 ₺", "1.500 ₺ sabit" */
export function ruleEffect(r: Pick<PriceRule, "mode" | "value">, t: (s: string, v?: Record<string, string | number>) => string): string {
  const v = Number(r.value) || 0, a = Math.abs(v).toLocaleString("tr-TR");
  if (r.mode === "fixed") return t("{n} ₺ sabit fiyat", { n: a });
  if (r.mode === "amount") return v < 0 ? t("{n} ₺ indirim", { n: a }) : t("+{n} ₺ zam", { n: a });
  return v < 0 ? t("%{n} indirim", { n: a }) : t("%{n} zam", { n: a });
}
