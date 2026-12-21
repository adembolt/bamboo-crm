import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { DEFAULT_TEMPLATES } from "@/lib/brand-voice";
import { fill, fmtForLocale, fmtTime, pickLocale, type MsgKind, type MsgLocale } from "@/lib/messages";
import { normalizePhone } from "@/lib/format";

/* Otomatik WhatsApp mesajları (DIKIDI "Bildirim türleri" ile aynı kurallar):
   - created     : salonda randevu oluşturulunca (online talepler kendi onay mesajını alır)
   - reminder    : randevudaki hatırlatma sürelerine göre (varsayılan 1 gün önce; 1 saat önce seçilebilir)
   - cancelled   : randevu iptal edilince
   - rebook      : iptalden 1 gün sonra yeniden randevu daveti
   - thanks      : ziyaretten 1 saat sonra, yalnız yeni müşteriye (randevuda "2 saat/1 gün sonra" ya da "Gönderme" seçilebilir)
   - birthday    : doğum gününde 10:00'dan sonra
   Her mesaj dedupe_key ile bir kez üretilir. wa_bridge.auto_since öncesindeki olaylar için mesaj üretilmez. */

const PUBLIC = process.env.PUBLIC_BASE_URL || "https://www.bamboobeautylifes.com";
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
type Db = ReturnType<typeof createAdminClient>;
type Cust = { id: string; first_name: string | null; last_name: string | null; phone: string | null; locale: string | null; nationality: string | null; is_blocked: boolean | null; birth_date?: string | null };
type Item = { starts_at: string; ends_at: string | null; status: string; service_name: string; service: { name_en: string | null; name_ru: string | null } | null; staff: { full_name: string } | null };
type Visit = { id: string; status: string; source: string | null; created_at: string; updated_at: string; import_ref: string | null; remind_offsets: number[] | null; review_request: string | null; review_token: string | null; customer: Cust | null; items: Item[] };

const istHour = (d: Date) => Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: "Europe/Istanbul" }).format(d));
const istMD = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(d).slice(5);
const istYear = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(d).slice(0, 4);

let lastRun = 0;
let running = false;

/** Kuyruk alınırken en fazla dakikada bir çalışır */
export async function runScheduler(db: Db, force = false) {
  if (running || (!force && Date.now() - lastRun < MIN)) return { skipped: true };
  running = true; lastRun = Date.now();
  try { return await run(db); } finally { running = false; }
}

async function run(db: Db) {
  const { data: br } = await db.from("wa_bridge").select("send_enabled, auto_since").eq("id", 1).maybeSingle();
  if (!br?.send_enabled || !br.auto_since) return { off: true };
  const since = new Date(br.auto_since).getTime();
  const now = new Date(), t = now.getTime();

  const tpls = new Map<string, string>();
  for (const r of (await db.from("message_templates").select("kind, locale, body")).data ?? []) tpls.set(`${r.kind}:${r.locale}`, r.body);
  const { data: st } = await db.from("settings").select("business_name").eq("id", 1).maybeSingle();
  const salon = st?.business_name || "Bamboo Beauty Lifes";
  const tpl = (k: MsgKind, l: MsgLocale) => tpls.get(`${k}:${l}`) || DEFAULT_TEMPLATES[k][l];

  // Son 3 gün ile önümüzdeki 2 gün arası ziyaretler
  const from = new Date(t - 3 * DAY).toISOString().slice(0, 10), to = new Date(t + 2 * DAY).toISOString().slice(0, 10);
  const { data: vs } = await db.from("visits")
    .select("id, status, source, created_at, updated_at, import_ref, remind_offsets, review_request, review_token, customer:customers(id, first_name, last_name, phone, locale, nationality, is_blocked), items:visit_items(starts_at, ends_at, status, service_name, service:services(name_en, name_ru), staff:staff!visit_items_staff_id_fkey(full_name))")
    .gte("visit_date", from).lte("visit_date", to);

  const out: { dedupe_key: string; to_phone: string; body: string; kind: string; visit_id: string | null; customer_id: string; meta_start?: string | null }[] = [];
  const add = (key: string, kind: MsgKind, c: Cust, visitId: string | null, f: Omit<Parameters<typeof fill>[1], "salon">, metaStart: string | null = null) => {
    const phone = normalizePhone(c.phone ?? "");
    if (!/^\+\d{10,15}$/.test(phone) || c.is_blocked) return;
    const loc = pickLocale({ ...c, phone });
    out.push({ dedupe_key: key, to_phone: phone, body: fill(tpl(kind, loc), { ...f, salon }), kind, visit_id: visitId, customer_id: c.id, meta_start: metaStart });
  };
  const fieldsFor = (v: Visit, loc: MsgLocale, items: Item[]) => {
    const first = items[0];
    return {
      ad: (v.customer?.first_name ?? "").trim(),
      tarih: fmtForLocale(first.starts_at, loc),
      saat: fmtTime(first.starts_at),
      hizmetler: items.map((i) => (loc === "en" ? i.service?.name_en : loc === "ru" ? i.service?.name_ru : null) || i.service_name).join(", "),
      personel: [...new Set(items.map((i) => i.staff?.full_name).filter(Boolean))].join(", "),
      randevu_link: `${PUBLIC}/randevu`,
    };
  };

  // Yeni müşteri mi (yorum isteği yalnız ilk ziyarette)
  const custIds = [...new Set((vs ?? []).map((v) => (v as unknown as Visit).customer?.id).filter(Boolean))] as string[];
  const doneCount = new Map<string, number>();
  if (custIds.length) {
    const { data: done } = await db.from("visits").select("customer_id").in("customer_id", custIds).eq("status", "completed");
    for (const d of done ?? []) doneCount.set(d.customer_id!, (doneCount.get(d.customer_id!) ?? 0) + 1);
  }

  // Her ziyaret için müşteriye en son hangi saatin bildirildiği (saat değişti mesajı için)
  const notified = new Map<string, string>();
  const vIds = (vs ?? []).map((v) => v.id);
  if (vIds.length) {
    const { data: sent } = await db.from("wa_outbox").select("visit_id, meta_start, created_at").in("visit_id", vIds).in("kind", ["created", "online_confirmed", "rescheduled"]).not("meta_start", "is", null).neq("status", "cancelled").order("created_at");
    for (const r of sent ?? []) if (r.visit_id && r.meta_start) notified.set(r.visit_id, r.meta_start);
  }

  for (const raw of vs ?? []) {
    const v = raw as unknown as Visit;
    const c = v.customer;
    if (!c) continue;
    const loc = pickLocale(c);
    const all = [...(v.items ?? [])].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    if (!all.length) continue;
    const active = all.filter((i) => !["cancelled", "no_show"].includes(i.status));
    const start = new Date((active[0] ?? all[0]).starts_at).getTime();
    const created = new Date(v.created_at).getTime(), updated = new Date(v.updated_at).getTime();

    if (v.status === "confirmed" && active.length) {
      // Randevu oluşturuldu (online gelenler hariç; içe aktarılanlar hariç; 2 dk düzenleme payı)
      if (v.source !== "online" && !v.import_ref && created >= since && t - created >= 2 * MIN && start > t)
        add(`created:${v.id}`, "created", c, v.id, fieldsFor(v, loc, active), new Date(start).toISOString());
      // Saat değişti: daha önce bildirilen saatten farklıysa (2 dk düzenleme payı)
      const prev = notified.get(v.id);
      if (prev && new Date(prev).getTime() !== start && start > t && updated >= since && t - updated >= 2 * MIN)
        add(`rescheduled:${v.id}:${start}`, "rescheduled", c, v.id, fieldsFor(v, loc, active), new Date(start).toISOString());
      // Hatırlatmalar
      for (const off of v.remind_offsets ?? []) {
        const at = start - off * MIN;
        if (at >= since && t >= at && t < start - 10 * MIN && created < at)
          add(`reminder:${off}:${v.id}:${start}`, "reminder", c, v.id, fieldsFor(v, loc, active));
      }
    }
    if (v.status === "cancelled" && updated >= since && !v.import_ref) {
      if (t - updated < 6 * HOUR && start > updated) add(`cancelled:${v.id}`, "cancelled", c, v.id, fieldsFor(v, loc, all));
      if (t - updated >= DAY && t - updated < 2 * DAY && istHour(now) >= 10 && istHour(now) < 20)
        add(`rebook:${v.id}`, "rebook", c, v.id, fieldsFor(v, loc, all));
    }
    if (v.status === "completed" && v.review_request !== "none") {
      const end = Math.max(...all.map((i) => new Date(i.ends_at ?? i.starts_at).getTime()));
      const delay = v.review_request === "24h" ? DAY : v.review_request === "2h" ? 2 * HOUR : HOUR;
      const firstVisit = (doneCount.get(c.id) ?? 0) <= 1;
      const at = end + delay;
      if ((v.review_request !== "auto" || firstVisit) && at >= since && t >= at && t - at < 6 * HOUR && istHour(now) >= 9 && istHour(now) < 21)
        add(`thanks:${v.id}`, "thanks", c, v.id, { ...fieldsFor(v, loc, all), yorum_link: v.review_token ? `${PUBLIC}/yorum/${v.review_token}` : "" });
    }
  }

  // Doğum günü (10:00 – 20:00 arası, yılda bir)
  const md = istMD(now), yr = istYear(now);
  const tenAm = new Date(`${yr}-${md}T10:00:00+03:00`).getTime();   // bugünün 10:00'ı (açılıştan önceyse DIKIDI zaten göndermiştir)
  if (istHour(now) >= 10 && istHour(now) < 20 && tenAm >= since) {
    const { data: cs } = await db.from("customers").select("id, first_name, last_name, phone, locale, nationality, is_blocked, birth_date").not("birth_date", "is", null);
    for (const c of (cs ?? []) as Cust[]) if (c.birth_date?.slice(5) === md) add(`birthday:${yr}:${c.id}`, "birthday", c, null, { ad: (c.first_name ?? "").trim() });
  }

  if (!out.length) return { queued: 0 };
  // Önceden üretilmiş olanlar tekrar eklenmez (benzersiz dedupe_key)
  const { data: ins, error } = await db.from("wa_outbox").upsert(out, { onConflict: "dedupe_key", ignoreDuplicates: true }).select("id");
  if (error) console.error("wa-scheduler kuyruğa ekleyemedi:", error.message);
  return { queued: ins?.length ?? 0 };
}
