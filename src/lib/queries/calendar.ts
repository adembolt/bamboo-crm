import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Staff, VisitStatus, VisitSource } from "@/lib/database.types";

export type DayItem = {
  id: string;
  visit_id: string;
  service_id: string | null;
  service_name: string;
  staff_id: string | null;
  starts_at: string;
  ends_at: string;
  price: number;
  discount: number;
  status: VisitStatus;
  notes: string;
  break_min: number;
  resource_id?: string | null;
  /** odanın adı (takvim kartında gösterilir) */
  room?: string | null;
  /** aynı saatte aynı odada kapasiteden fazla işlem var */
  room_conflict?: boolean;
  /** müşterinin ilk randevusu (DIKIDI "New customer" etiketi) */
  first_visit?: boolean;
  visit: {
    id: string;
    color: string;
    status: VisitStatus;
    source: VisitSource;
    notes: string;
    discount_percent: number;
    customer: { id: string; first_name: string; last_name: string; phone: string; tags: string[]; no_show_count: number } | null;
  };
};

/** Bir gün (veya toDate verilirse tarih aralığı) için takvim verisi */
export async function loadDay(supabase: SupabaseClient<Database>, isoDate: string, toDate: string = isoDate) {
  const dayStart = new Date(`${isoDate}T00:00:00+03:00`).toISOString();
  const dayEnd = new Date(`${toDate}T23:59:59+03:00`).toISOString();

  const [staffRes, itemsRes, settingsRes, timeOffRes, schedRes, dayRes] = await Promise.all([
    supabase.from("staff").select("*").eq("is_active", true).order("sort_order").order("full_name"),
    supabase
      .from("visit_items")
      .select(
        "id, visit_id, service_id, service_name, staff_id, starts_at, ends_at, price, discount, status, notes, break_min, resource_id, visit:visits!inner(id, color, status, source, notes, discount_percent, customer:customers(id, first_name, last_name, phone, tags, no_show_count))",
      )
      .gte("starts_at", dayStart)
      .lte("starts_at", dayEnd)
      .order("starts_at"),
    supabase.from("settings").select("*").eq("id", 1).single(),
    supabase.from("staff_time_off").select("*").lte("starts_at", dayEnd).gte("ends_at", dayStart),
    supabase.from("staff_schedules").select("staff_id, weekday, start_time, end_time"),
    supabase.from("staff_day_hours").select("staff_id, day, start_time, end_time").gte("day", isoDate).lte("day", toDate),
  ]);

  const items = (itemsRes.data ?? []) as unknown as DayItem[];
  // "Yeni müşteri": müşterinin iptal edilmemiş en eski ziyareti bu ziyaretse
  const custIds = [...new Set(items.map((i) => i.visit.customer?.id).filter(Boolean) as string[])];
  if (custIds.length) {
    const firstOf = new Map<string, { id: string; d: string; c: string }>();
    for (let i = 0; i < custIds.length; i += 200) {
      const { data } = await supabase.from("visits").select("id, customer_id, visit_date, created_at").in("customer_id", custIds.slice(i, i + 200)).neq("status", "cancelled");
      for (const v of data ?? []) {
        if (!v.customer_id) continue;
        const cur = firstOf.get(v.customer_id), key = { id: v.id, d: v.visit_date, c: v.created_at };
        if (!cur || key.d < cur.d || (key.d === cur.d && key.c < cur.c)) firstOf.set(v.customer_id, key);
      }
    }
    for (const it of items) { const cid = it.visit.customer?.id; if (cid && it.status !== "cancelled" && firstOf.get(cid)?.id === it.visit_id) it.first_visit = true; }
  }

  // Oda adı ve oda çakışması (aynı saatte aynı odada kapasiteden fazla işlem)
  const roomIds = [...new Set(items.map((i) => i.resource_id).filter(Boolean) as string[])];
  if (roomIds.length) {
    const { data: rooms } = await supabase.from("resources").select("id, name, capacity").in("id", roomIds);
    const R = new Map((rooms ?? []).map((r) => [r.id, r]));
    const live = items.filter((i) => i.resource_id && !["cancelled", "no_show"].includes(i.status));
    for (const it of live) {
      const r = R.get(it.resource_id!); if (!r) continue;
      it.room = r.name;
      const a = new Date(it.starts_at).getTime(), b = new Date(it.ends_at).getTime();
      // bu kalemin süresi içinde aynı anda odada bulunan en fazla kişi sayısı
      const others = live.filter((o) => o.id !== it.id && o.resource_id === it.resource_id && new Date(o.starts_at).getTime() < b && new Date(o.ends_at).getTime() > a);
      let peak = 0;
      for (const o of others) {
        const t0 = Math.max(a, new Date(o.starts_at).getTime());
        const at = others.filter((x) => new Date(x.starts_at).getTime() <= t0 && new Date(x.ends_at).getTime() > t0).length;
        peak = Math.max(peak, at);
      }
      if (peak + 1 > Math.max(1, r.capacity)) it.room_conflict = true;
    }
  }

  return {
    staff: (staffRes.data ?? []) as Staff[],
    items,
    settings: settingsRes.data!,
    timeOff: timeOffRes.data ?? [],
    schedules: schedRes.data ?? [],
    dayHours: dayRes.data ?? [],
  };
}

export async function loadServicesForPicker(supabase: SupabaseClient<Database>) {
  const [cats, svcs] = await Promise.all([
    supabase.from("service_categories").select("id, name_tr, name_en, name_ru, sort_order, color").eq("is_active", true).order("sort_order"),
    supabase
      .from("services")
      .select("id, category_id, code, name_tr, name_en, name_ru, duration_min, buffer_min, price, kind")
      .eq("is_active", true)
      .order("sort_order")
      .order("name_tr"),
  ]);
  return { categories: cats.data ?? [], services: svcs.data ?? [] };
}
