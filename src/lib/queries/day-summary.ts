import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, PayMethod, Staff } from "@/lib/database.types";
import type { DayVisit, OtherSale } from "@/lib/queries/kasa";
import { summarize } from "@/lib/queries/kasa";
import { weekdayOf, workWindows, offBlocks, toMin, type SchedRow, type DayHourRow, type OffRow } from "@/lib/schedule";
import { minutesOfDay } from "@/lib/format";

/* DIKIDI "Сводка за день": takvimin yanındaki günün özeti.
   Üst kısım (her zaman görünür): randevu, müşteri, personel ve doluluk sayıları — para yok.
   Alt kısım (yalnız "Tümünü göster" ile): kasaya giren para, randevu tutarı, satış dökümü. */
export type DaySummaryData = {
  date: string;
  visits: number; closed: number;
  customers: number; fresh: number; regular: number; repeat: number;
  staffOnShift: number; occupancy: number; // 0–100
  money: {
    received: number; cash: number; cashless: number;
    bookedTotal: number;
    sales: { total: number; services: { n: number; sum: number }; products: { n: number; sum: number }; packages: { n: number; sum: number }; giftCards: { n: number; sum: number } };
  };
};

type CalItem = { staff_id: string | null; starts_at: string; ends_at: string; status: string };

export async function loadDaySummary(
  supabase: SupabaseClient<Database>,
  date: string,
  kasa: { visits: DayVisit[]; otherSales: OtherSale[]; expenses: { amount: number; method: PayMethod }[]; settings: { kdv_rate: number } },
  cal: { staff: Staff[]; items: CalItem[]; schedules: SchedRow[]; dayHours: DayHourRow[]; timeOff: OffRow[]; openTime: string; closeTime: string },
): Promise<DaySummaryData> {
  const visits = kasa.visits.filter((v) => v.status !== "cancelled");

  // Müşteriler: bu güne kadarki (bu gün dahil) iptal edilmemiş ziyaret sayısına göre
  // 1 = yeni, 2 = tekrar gelen, 3+ = düzenli
  const custIds = [...new Set(visits.map((v) => v.customer?.id).filter(Boolean) as string[])];
  const countOf = new Map<string, number>();
  for (let i = 0; i < custIds.length; i += 200) {
    const { data } = await supabase.from("visits").select("customer_id").in("customer_id", custIds.slice(i, i + 200)).lte("visit_date", date).neq("status", "cancelled");
    for (const r of data ?? []) if (r.customer_id) countOf.set(r.customer_id, (countOf.get(r.customer_id) ?? 0) + 1);
  }
  let fresh = 0, repeat = 0, regular = 0;
  for (const id of custIds) { const n = countOf.get(id) ?? 1; if (n <= 1) fresh++; else if (n === 2) repeat++; else regular++; }

  // Vardiyadaki personel ve doluluk (randevulu dakika / çalışma dakikası)
  const salonOpen = toMin(cal.openTime), salonClose = toMin(cal.closeTime);
  let workMin = 0, bookedMin = 0, onShift = 0;
  for (const s of cal.staff) {
    const w = workWindows(s.id, weekdayOf(date), cal.schedules, salonOpen, salonClose, { mode: s.schedule_mode, date, rows: cal.dayHours });
    const offs = offBlocks(s.id, date, cal.timeOff).filter((o) => o.kind !== "reserved");
    let mine = 0;
    for (const [a, b] of w) {
      let free = b - a;
      for (const o of offs) free -= Math.max(0, Math.min(b, o.b) - Math.max(a, o.a));
      mine += Math.max(0, free);
    }
    if (mine <= 0) continue;
    onShift++; workMin += mine;
    for (const it of cal.items) {
      if (it.staff_id !== s.id || it.status === "cancelled" || it.status === "no_show") continue;
      if (new Date(new Date(it.starts_at).getTime() + 3 * 3600000).toISOString().slice(0, 10) !== date) continue; // İstanbul günü
      const a = minutesOfDay(it.starts_at); let b = minutesOfDay(it.ends_at); if (b < a) b = 1440;
      bookedMin += Math.max(0, b - a);
    }
  }
  const occupancy = workMin > 0 ? Math.min(100, Math.round((bookedMin / workMin) * 100)) : 0;

  // Para: kasa özeti + randevu tutarı + satış dökümü
  const sum = summarize(visits, kasa.expenses, Number(kasa.settings.kdv_rate), kasa.otherSales);
  const cash = sum.byMethod.cash ?? 0;
  const bookedTotal = visits.reduce((s, v) => s + v.items.filter((i) => i.status !== "cancelled" && i.status !== "no_show").reduce((a, i) => a + Number(i.price) - Number(i.discount), 0) * (1 - Number(v.discount_percent) / 100), 0);
  const { data: rows } = await supabase.from("sale_items").select("kind, qty, total, sale:sales!inner(sale_date)").eq("sale.sale_date", date);
  const bucket = () => ({ n: 0, sum: 0 });
  const sales = { total: 0, services: bucket(), products: bucket(), packages: bucket(), giftCards: bucket() };
  for (const r of (rows ?? []) as { kind: string; qty: number; total: number }[]) {
    const b = r.kind === "service" ? sales.services : r.kind === "product" ? sales.products : r.kind === "package" ? sales.packages : r.kind === "gift_card" ? sales.giftCards : null;
    if (!b) continue;
    b.n += Number(r.qty) || 1; b.sum += Number(r.total) || 0; sales.total += Number(r.total) || 0;
  }

  return {
    date,
    visits: visits.length, closed: visits.filter((v) => v.sale).length,
    customers: custIds.length, fresh, repeat, regular,
    staffOnShift: onShift, occupancy,
    money: { received: sum.gross, cash, cashless: Math.max(0, sum.gross - cash), bookedTotal: Math.round(bookedTotal * 100) / 100, sales },
  };
}
