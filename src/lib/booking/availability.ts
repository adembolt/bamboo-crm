import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { localToIso, minutesOfDay, hhmm, todayIso } from "@/lib/format";
import { toMin, weekdayOf, workWindows, offBlocks } from "@/lib/schedule";

export type Slot = { time: string; staffIds: string[] };


/**
 * Bir gün için uygun saatleri hesaplar.
 * - settings.open_days / open_time / close_time temel pencere
 * - staff_schedules varsa personelin o günkü saatleri
 * - staff_time_off ve mevcut visit_items düşülür
 * - online_min_notice_minutes ve online_max_days_ahead uygulanır
 */
/** panel=true: salon içi (online kuralları yok: online kapalı hizmet/uzman da, ileri tarih sınırı yok, uzmana özel süre) */
export async function getSlots(opts: { serviceId: string; staffId: string | null; date: string; panel?: boolean }): Promise<{ slots: Slot[]; error?: string }> {
  const db = createAdminClient();
  const [{ data: settings }, { data: service }] = await Promise.all([
    db.from("settings").select("*").eq("id", 1).single(),
    db.from("services").select("id, duration_min, buffer_min, is_active, online_visible").eq("id", opts.serviceId).maybeSingle(),
  ]);
  const panel = !!opts.panel;
  if (!settings || (!panel && !settings.online_booking_enabled)) return { slots: [], error: "closed" };
  if (!service || !service.is_active || (!panel && !service.online_visible)) return { slots: [], error: "service" };

  const today = todayIso();
  const maxDate = new Date(today + "T12:00:00Z"); maxDate.setUTCDate(maxDate.getUTCDate() + settings.online_max_days_ahead);
  if (opts.date < today || (!panel && opts.date > maxDate.toISOString().slice(0, 10))) return { slots: [] };
  const wd = weekdayOf(opts.date);
  if (!panel && !settings.open_days.includes(wd)) return { slots: [] };

  let staffQ = db.from("staff").select("id, schedule_mode").eq("is_active", true);
  if (!panel) staffQ = staffQ.eq("online_bookable", true);
  if (opts.staffId) staffQ = staffQ.eq("id", opts.staffId);
  const { data: staffRows } = await staffQ;
  const staffIds = (staffRows ?? []).map((s) => s.id);
  if (!staffIds.length) return { slots: [] };

  // Personel ↔ hizmet eşlemesi varsa daralt
  const { data: ss } = await db.from("staff_services").select("staff_id, duration_override").eq("service_id", service.id).in("staff_id", staffIds);
  const mapped = (ss ?? []).map((r) => r.staff_id);
  const candidates = mapped.length ? staffIds.filter((id) => mapped.includes(id)) : staffIds;

  const dayStart = localToIso(opts.date, "00:00");
  const dayEnd = localToIso(opts.date, "23:59");
  const [{ data: schedules }, { data: offs }, { data: busy }, { data: dayHours }] = await Promise.all([
    db.from("staff_schedules").select("staff_id, weekday, start_time, end_time").in("staff_id", candidates),
    db.from("staff_time_off").select("staff_id, starts_at, ends_at").in("staff_id", candidates).lte("starts_at", dayEnd).gte("ends_at", dayStart),
    db.from("visit_items").select("staff_id, starts_at, ends_at").in("staff_id", candidates).gte("starts_at", dayStart).lte("starts_at", dayEnd).not("status", "in", "(cancelled,no_show)"),
    db.from("staff_day_hours").select("staff_id, day, start_time, end_time").in("staff_id", candidates).eq("day", opts.date),
  ]);
  // Onay bekleyen online talepler de yer kaplasın (çifte rezervasyon olmasın)
  const { data: pendingReq } = await db.from("booking_requests").select("staff_id, starts_at, service:services(duration_min, buffer_min)").eq("status", "new").gte("starts_at", dayStart).lte("starts_at", dayEnd);

  const needFor = (sid: string) => (panel ? (ss ?? []).find((r) => r.staff_id === sid)?.duration_override ?? service.duration_min : service.duration_min) + service.buffer_min;
  const step = settings.slot_minutes;
  const openMin = toMin(settings.open_time), closeMin = toMin(settings.close_time);
  const nowMin = opts.date === today ? minutesOfDay(new Date().toISOString()) + (panel ? 0 : settings.online_min_notice_minutes) : -1;

  // Kabin: hizmete atanmış kaynaklardan en az biri o aralıkta boş olmalı
  const { data: links } = await db.from("service_resources").select("resource_id, resource:resources(capacity, is_active)").eq("service_id", service.id);
  const rooms = ((links ?? []) as unknown as { resource_id: string; resource: { capacity: number; is_active: boolean } | null }[]).filter((l) => l.resource?.is_active).map((l) => ({ id: l.resource_id, cap: Math.max(1, l.resource!.capacity) }));
  const { data: roomBusy } = rooms.length ? await db.from("visit_items").select("resource_id, starts_at, ends_at").in("resource_id", rooms.map((r) => r.id)).gte("starts_at", dayStart).lte("starts_at", dayEnd).not("status", "in", "(cancelled,no_show)") : { data: [] };
  const roomFree = (a: number, b: number) => !rooms.length || rooms.some((r) => (roomBusy ?? []).filter((x) => x.resource_id === r.id && minutesOfDay(x.starts_at) < b && minutesOfDay(x.ends_at) > a).length < r.cap);

  const slots = new Map<string, string[]>();
  for (const sid of candidates) {
    const mode = (staffRows ?? []).find((x) => x.id === sid)?.schedule_mode;
    const windows = workWindows(sid, wd, schedules ?? [], openMin, closeMin, { mode, date: opts.date, rows: dayHours ?? [] });
    const blocks: [number, number][] = [
      ...offBlocks(sid, opts.date, offs ?? []).map((o) => [o.a, o.b] as [number, number]),
      ...(busy ?? []).filter((b) => b.staff_id === sid).map((b) => [minutesOfDay(b.starts_at), minutesOfDay(b.ends_at)] as [number, number]),
      ...(pendingReq ?? []).filter((r) => r.staff_id === sid || r.staff_id === null).map((r) => { const a = minutesOfDay(r.starts_at); return [a, a + ((r.service?.duration_min ?? 60) + (r.service?.buffer_min ?? 0))] as [number, number]; }),
    ];
    const need = needFor(sid);
    for (const [ps, pe] of windows) {
      // Panelde personelin o günkü penceresi esas (uzatılmış mesai salon saatini aşabilir).
      // Online sayfada salonun açılış–kapanış saatini aşmaz; işlem kapanışa kadar bitmeli (Adem, 27.12.2026).
      const ws = panel ? ps : Math.max(ps, openMin), we = panel ? pe : Math.min(pe, closeMin);
      for (let t = Math.ceil(ws / step) * step; t + need <= we; t += step) {
        if (t <= nowMin) continue;
        const clash = blocks.some(([a, b]) => t < b && t + need > a);
        if (clash || !roomFree(t, t + need)) continue;
        const key = hhmm(t);
        slots.set(key, [...(slots.get(key) ?? []), sid]);
      }
    }
  }
  return { slots: [...slots.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([time, staffIds]) => ({ time, staffIds })) };
}
