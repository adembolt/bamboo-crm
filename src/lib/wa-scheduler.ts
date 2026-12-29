import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import { DEFAULT_TEMPLATES } from "@/lib/brand-voice";
import { fmtForLocale, fmtTime, type Fill, type MsgKind, type MsgLocale } from "@/lib/messages";
import { buildMessage, confidentLocale, genderOf } from "@/lib/msg-lang";
import { messageServiceName } from "@/lib/booking/service-name";
import { normalizePhone, staffPublicName } from "@/lib/format";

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
// Kayıttan sonra 1 dk düzenleme payı; zamanlayıcı 20 sn'de bir. Gönderimde her mesaj arası en az 30 sn, toplu tebrik 1,5–2 dk (bridge route)
const EDIT_GRACE = MIN;
// Yeni yorum isteği kuralı (ayda bir, ödemeden 1 saat sonra) bu andan sonraki ödemelere uygulanır; öncekilere gönderilmez
// Personel bildirimi bu andan sonra açılan randevular için
const STAFF_NOTIFY_FROM = Date.parse("2026-12-23T08:40:00Z");
const THANKS_RULE_FROM = Date.parse("2026-12-22T16:50:00Z");
type Db = ReturnType<typeof createAdminClient>;
type Cust = { id: string; first_name: string | null; last_name: string | null; phone: string | null; locale: string | null; nationality: string | null; is_blocked: boolean | null; gender?: string | null; birth_date?: string | null };
type Item = { starts_at: string; ends_at: string | null; status: string; service_name: string; service: { name_en: string | null; name_ru: string | null } | null; staff: { id: string; full_name: string; phone: string | null } | null };
type Visit = { id: string; status: string; source: string | null; created_by: string | null; created_at: string; updated_at: string; import_ref: string | null; remind_offsets: number[] | null; review_request: string | null; review_token: string | null; customer: Cust | null; items: Item[] };

const istHour = (d: Date) => Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: "Europe/Istanbul" }).format(d));
const istMD = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(d).slice(5);
const istYear = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(d).slice(0, 4);

/** ~2 dakikada 1 tebrik × 10 saat (10:00–20:00) */
export const HOLIDAY_PER_DAY = 280;
/** Diyanet takvimi — bayramın 1. günü (yeni yıllar eklenmeli) */
const BAYRAM: Record<string, { ramazan: string; kurban: string }> = {
  "2027": { ramazan: "03-09", kurban: "05-16" },
};
type Hol = { kind: MsgKind; year: string; women?: boolean; trOnly?: boolean; lang?: "en" | "ru"; daysBefore: number };
/** Tebriklere eklenen görsel/video (wa-media deposunda). Anahtar: tür:yıl */
const HOLIDAY_MEDIA: Record<string, { media_path: string; media_mime: string; media_name: string }> = {
  "holiday_christmas:2026": { media_path: "out/tebrik-bamboo-yilbasi-2027.mp4", media_mime: "video/mp4", media_name: "Bamboo Beauty Lifes.mp4" },
  "holiday_newyear:2026": { media_path: "out/tebrik-bamboo-yeni-yil-2027.mp4", media_mime: "video/mp4", media_name: "Bamboo Beauty Lifes.mp4" },
  "holiday_orthodox:2027": { media_path: "out/tebrik-bamboo-yilbasi-2027.mp4", media_mime: "video/mp4", media_name: "Bamboo Beauty Lifes.mp4" },
};
function secondSundayOfMay(y: number) { const d = new Date(Date.UTC(y, 4, 1)); const add = (7 - d.getUTCDay()) % 7; return `05-${String(1 + add + 7).padStart(2, "0")}`; }
/** Bugün ya da yarın olan özel günler (yarın olanlar yalnız kalabalıksa erken başlar) */
function holidaysAround(now: Date): Hol[] {
  const res: Hol[] = [];
  for (const off of [0, 1]) {
    const d = new Date(now.getTime() + off * DAY);
    const yr = istYear(d), md = istMD(d), y = Number(yr);
    const days: [MsgKind, string, Partial<Hol>][] = [
      ["holiday_newyear", "12-31", {}],
      ["holiday_christmas", "12-25", { lang: "en" }],
      ["holiday_orthodox", "01-07", { lang: "ru" }],
      ["holiday_valentine", "02-14", {}],
      ["holiday_womens", "03-08", { women: true }],
      ["holiday_mothers", secondSundayOfMay(y), { women: true }],
    ];
    if (BAYRAM[yr]) days.push(["holiday_ramazan", BAYRAM[yr].ramazan, { trOnly: true }], ["holiday_kurban", BAYRAM[yr].kurban, { trOnly: true }]);
    for (const [kind, day, extra] of days) if (day === md) res.push({ kind, year: yr, daysBefore: off, ...extra });
  }
  return res;
}

let lastRun = 0;
let running = false;

/** Kuyruk alınırken en fazla dakikada bir çalışır */
export async function runScheduler(db: Db, force = false) {
  if (running || (!force && Date.now() - lastRun < 20_000)) return { skipped: true };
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
  const SEL = "id, status, source, created_by, created_at, updated_at, import_ref, remind_offsets, review_request, review_token, customer:customers(id, first_name, last_name, phone, locale, nationality, is_blocked, gender), items:visit_items(starts_at, ends_at, status, service_name, service:services(name_en, name_ru), staff:staff!visit_items_staff_id_fkey(id, full_name, phone))";
  const { data: near } = await db.from("visits").select(SEL).gte("visit_date", from).lte("visit_date", to);
  // İleri tarihli randevular: son 6 saatte oluşturulan ya da değiştirilenler de taranır
  // (yoksa 3+ gün sonraya alınan/oluşturulan randevunun "oluşturuldu" ve "saat değişti" mesajı gitmiyordu)
  const recent = new Date(t - 6 * HOUR).toISOString();
  const { data: far } = await db.from("visits").select(SEL).gt("visit_date", to).or(`created_at.gte.${recent},updated_at.gte.${recent}`);
  const vs = [...(near ?? []), ...(far ?? [])];

  const out: { dedupe_key: string; to_phone: string; body: string; kind: string; visit_id: string | null; customer_id: string | null; meta_start?: string | null; media_path?: string; media_mime?: string; media_name?: string }[] = [];
  const add = (key: string, kind: MsgKind, c: Cust, visitId: string | null, f: (loc: MsgLocale) => Omit<Fill, "ad" | "salon">, metaStart: string | null = null) => {
    const phone = normalizePhone(c.phone ?? "");
    if (!/^\+\d{10,15}$/.test(phone) || c.is_blocked) return;
    const { body } = buildMessage((l) => tpl(kind, l), { ...c, phone }, (l) => ({ ...f(l), salon }));
    out.push({ dedupe_key: key, to_phone: phone, body, kind, visit_id: visitId, customer_id: c.id, meta_start: metaStart });
  };
  const fieldsFor = (items: Item[]) => (loc: MsgLocale) => {
    const first = items[0];
    return {
      tarih: fmtForLocale(first.starts_at, loc),
      saat: fmtTime(first.starts_at),
      hizmetler: items.map((i) => messageServiceName({ name_tr: i.service_name, name_en: i.service?.name_en, name_ru: i.service?.name_ru }, loc)).join(", "),
      personel: [...new Set(items.map((i) => staffPublicName(i.staff?.full_name)).filter(Boolean))].join(", "),
      randevu_link: `${PUBLIC}/randevu`,
    };
  };

  // Yorum isteği: müşteri başına ayda en fazla bir kez (son 30 günde gönderilen/kuyruktaki varsa atlanır)
  const custIds = [...new Set((vs ?? []).map((v) => (v as unknown as Visit).customer?.id).filter(Boolean))] as string[];
  const thanked = new Set<string>();
  if (custIds.length) {
    const { data: th } = await db.from("wa_outbox").select("customer_id").eq("kind", "thanks").in("customer_id", custIds).in("status", ["queued", "sending", "sent"]).gte("created_at", new Date(t - 30 * DAY).toISOString());
    for (const r of th ?? []) if (r.customer_id) thanked.add(r.customer_id);
  }
  // Ödemenin sisteme işlendiği an (yorum isteği bundan 1 saat sonra)
  const paidAt = new Map<string, number>();
  const vIdsAll = (vs ?? []).map((v) => v.id);
  if (vIdsAll.length) {
    const { data: sl } = await db.from("sales").select("visit_id, created_at").in("visit_id", vIdsAll);
    for (const r of sl ?? []) if (r.visit_id) paidAt.set(r.visit_id, Math.max(paidAt.get(r.visit_id) ?? 0, new Date(r.created_at).getTime()));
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
    const all = [...(v.items ?? [])].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    if (!all.length) continue;
    const active = all.filter((i) => !["cancelled", "no_show"].includes(i.status));
    const start = new Date((active[0] ?? all[0]).starts_at).getTime();
    const created = new Date(v.created_at).getTime(), updated = new Date(v.updated_at).getTime();

    if (v.status === "confirmed" && active.length) {
      // Randevu oluşturuldu (online gelenler hariç; içe aktarılanlar hariç; 1 dk düzenleme payı)
      if (v.source !== "online" && !v.import_ref && created >= since && t - created >= EDIT_GRACE && t - created < 6 * HOUR && start > t)
        add(`created:${v.id}`, "created", c, v.id, fieldsFor(active), new Date(start).toISOString());
      // Personele "yeni randevu" bildirimi (her hizmet veren kişiye bir kez; kendi açtığı randevu dahil — Adem'in isteği)
      if (!v.import_ref && created >= since && created >= STAFF_NOTIFY_FROM && t - created >= EDIT_GRACE && t - created < 6 * HOUR && start > t) {
        const byStaff = new Map<string, Item[]>();
        for (const i of active) if (i.staff?.id) byStaff.set(i.staff.id, [...(byStaff.get(i.staff.id) ?? []), i]);
        for (const [sid, its] of byStaff) {
          const ph = normalizePhone(its[0].staff?.phone ?? "");
          if (!/^\+\d{10,15}$/.test(ph)) continue;
          const body = [`📅 Yeni randevu`, ``, `✨ ${fmtForLocale(its[0].starts_at, "tr")}, saat ${fmtTime(its[0].starts_at)}`, `✨ ${`${c.first_name} ${c.last_name}`.trim()}`, `✨ ${its.map((i) => i.service_name).join(", ")}`, ``, `Bamboo Beauty Lifes 🌿`].join("\n");
          out.push({ dedupe_key: `staff_new:${v.id}:${sid}`, to_phone: ph, body, kind: "staff_new" as MsgKind, visit_id: v.id, customer_id: null, meta_start: null });
        }
      }
      // Saat değişti: daha önce bildirilen saatten farklıysa (1 dk düzenleme payı)
      const prev = notified.get(v.id);
      if (prev && new Date(prev).getTime() !== start && start > t && updated >= since && t - updated >= EDIT_GRACE)
        add(`rescheduled:${v.id}:${start}`, "rescheduled", c, v.id, fieldsFor(active), new Date(start).toISOString());
      // Hatırlatmalar
      // Randevu hatırlatma saatine çok yakın açıldıysa hatırlatma gönderilmez: müşteri az önce "oluşturuldu"
      // mesajını aldı (ör. 18:50 randevusu 17:44'te açılınca 17:50'de ikinci mesaj gitmesin — Adem'in isteği).
      // Boşluk: en az 2 saat; 1 gün önceki hatırlatma için 12 saat. İçe aktarılanlar "oluşturuldu" almadığı için hariç.
      for (const off of v.remind_offsets ?? []) {
        const at = start - off * MIN;
        const minGap = Math.max(2 * HOUR, (off * MIN) / 2);
        const justCreated = !v.import_ref && at - created < minGap;
        if (at >= since && t >= at && t < start - 10 * MIN && created < at && !justCreated)
          add(`reminder:${off}:${v.id}:${start}`, "reminder", c, v.id, fieldsFor(active));
      }
    }
    if (v.status === "cancelled" && updated >= since && !v.import_ref) {
      if (t - updated < 6 * HOUR && start > updated) add(`cancelled:${v.id}`, "cancelled", c, v.id, fieldsFor(all));
      if (t - updated >= DAY && t - updated < 2 * DAY && istHour(now) >= 10 && istHour(now) < 20)
        add(`rebook:${v.id}`, "rebook", c, v.id, fieldsFor(all));
    }
    if (v.status === "completed" && v.review_request !== "none" && !thanked.has(c.id)) {
      // Ödeme alınıp randevu kapatıldıktan 1 saat sonra (gece kapananlar ertesi sabah 09:00'dan sonra)
      const end = Math.max(...all.map((i) => new Date(i.ends_at ?? i.starts_at).getTime()));
      const base = Math.max(end, paidAt.get(v.id) ?? updated);
      const delay = v.review_request === "24h" ? DAY : v.review_request === "2h" ? 2 * HOUR : HOUR;
      const at = base + delay;
      if (base >= THANKS_RULE_FROM && at >= since && t >= at && t - at < 16 * HOUR && istHour(now) >= 9 && istHour(now) < 21) {
        add(`thanks:${v.id}`, "thanks", c, v.id, (l) => ({ ...fieldsFor(all)(l), yorum_link: v.review_token ? `${PUBLIC}/yorum/${v.review_token}` : "" }));
        thanked.add(c.id);
      }
    }
  }

  // Doğum günü (10:00 – 20:00 arası, yılda bir)
  const md = istMD(now), yr = istYear(now);
  const tenAm = new Date(`${yr}-${md}T10:00:00+03:00`).getTime();   // bugünün 10:00'ı (açılıştan önceyse DIKIDI zaten göndermiştir)
  if (istHour(now) >= 10 && istHour(now) < 20 && tenAm >= since) {
    const { data: cs } = await db.from("customers").select("id, first_name, last_name, phone, locale, nationality, is_blocked, gender, birth_date").not("birth_date", "is", null);
    for (const c of (cs ?? []) as Cust[]) if (c.birth_date?.slice(5) === md) add(`birthday:${yr}:${c.id}`, "birthday", c, null, () => ({}));
  }

  // Özel günler: tüm müşterilere tebrik (gönderim köprüde ~2 dakikada 1, 10:00–20:00 arası yayılır)
  for (const h of holidaysAround(now)) {
    const { count } = await db.from("wa_outbox").select("id", { count: "exact", head: true }).like("dedupe_key", `${h.kind}:${h.year}:%`);
    if (count) continue;                                    // bu özel gün için kuyruk zaten oluşturuldu
    const { data: cs } = await db.from("customers").select("id, first_name, last_name, phone, locale, nationality, is_blocked, gender");
    const list = ((cs ?? []) as Cust[]).filter((c) => (h.women ? genderOf(c) === "f" : true) && (h.trOnly ? confidentLocale(c) === "tr" : true) && (h.lang ? confidentLocale(c) === h.lang : true));
    // Kişi sayısı bir günde gönderilebilecekten fazlaysa bir gün önceden başla
    if (h.daysBefore === 1 && list.length <= HOLIDAY_PER_DAY) continue;
    if (h.daysBefore === 0 && istHour(now) < 10) continue;
    const before = out.length;
    for (const c of list) add(`${h.kind}:${h.year}:${c.id}`, h.kind, c, null, () => ({ yil: h.kind === "holiday_newyear" ? String(Number(h.year) + 1) : "" }));
    const media = HOLIDAY_MEDIA[`${h.kind}:${h.year}`];
    if (media) for (let i = before; i < out.length; i++) Object.assign(out[i], media);
  }

  if (!out.length) return { queued: 0 };
  // Önceden üretilmiş olanlar tekrar eklenmez (benzersiz dedupe_key)
  const { data: ins, error } = await db.from("wa_outbox").upsert(out, { onConflict: "dedupe_key", ignoreDuplicates: true }).select("id");
  if (error) console.error("wa-scheduler kuyruğa ekleyemedi:", error.message);
  return { queued: ins?.length ?? 0 };
}
