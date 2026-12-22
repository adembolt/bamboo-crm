import type { NextRequest } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";
import type { WaBridge, WaState } from "@/lib/database.types";
import { runScheduler } from "@/lib/wa-scheduler";

/* Salondaki Mac'te çalışan WhatsApp köprüsünün (public/wa/bridge.mjs) tek uç noktası.
   Kimlik: "Authorization: Bearer <kurulum kodu>" → sha256(kod) == wa_bridge.token_hash.
   Bu sürüm SADECE durum (heartbeat) alır ve logout/restart komutu döndürür; mesaj göndermez. */

const MAX_BODY = 16 * 1024;
const STATES: WaState[] = ["starting", "qr", "connected", "reconnecting", "logged_out"];
const TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/;

const str = (v: unknown, max: number) => (typeof v === "string" && v.length ? v.slice(0, max) : null);
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

function sameHash(a: string, b: string) {
  const x = Buffer.from(a, "hex"), y = Buffer.from(b, "hex");
  return x.length === 32 && y.length === 32 && timingSafeEqual(x, y);
}

const MAX_AGE_MS = 12 * 3600_000;   // 12 saatten eski kuyruk mesajı gönderilmez (eski birikmiş mesaj patlaması olmasın)
type Db = ReturnType<typeof createAdminClient>;

const GAP_MIN = 30_000;              // iki WhatsApp mesajı arasında en az 30 sn
const GAP_BULK = 90_000;             // toplu tebrik: önceki mesajdan en az 1,5 dk sonra (1,5–2 dk düzensiz)

/** Gönderim açıksa sıradaki tek mesajı "sending" yapıp köprüye verir (aralık kuralına uyarak) */
async function claimOutbox(db: Db) {
  const { data: br } = await db.from("wa_bridge").select("send_enabled").eq("id", 1).maybeSingle();
  if (!br?.send_enabled) return json({ enabled: false, messages: [] });
  try { await runScheduler(db); } catch (e) { console.error("wa-scheduler", e); }
  const cutoff = new Date(Date.now() - MAX_AGE_MS).toISOString();
  // Olay mesajları 12 saatte, toplu tebrikler 3 günde eskir
  await db.from("wa_outbox").update({ status: "cancelled", error: "süresi geçti (12 saat)" }).eq("status", "queued").lt("created_at", cutoff).not("kind", "like", "holiday_%");
  await db.from("wa_outbox").update({ status: "cancelled", error: "süresi geçti (3 gün)" }).eq("status", "queued").lt("created_at", new Date(Date.now() - 3 * 24 * 3600_000).toISOString()).like("kind", "holiday_%");
  // Yarıda kalmış (köprü çöktü) gönderimler tekrar denenmez: çift mesaj riskine karşı "failed"
  await db.from("wa_outbox").update({ status: "failed", error: "gönderim yarıda kaldı" }).eq("status", "sending").lt("created_at", new Date(Date.now() - 15 * 60_000).toISOString()).not("kind", "like", "holiday_%");
  // Numara engellenmesin: HER mesaj arasında en az 30 sn boşluk. Randevu mesajları sıranın önüne geçer;
  // toplu tebrikler kaldığı yerden, önceki mesajdan 1,5–2 dk sonra devam eder.
  const { data: last } = await db.from("wa_outbox").select("sent_at").not("sent_at", "is", null).order("sent_at", { ascending: false }).limit(1);
  const since = Date.now() - (last?.[0]?.sent_at ? new Date(last[0].sent_at).getTime() : 0);
  if (since < GAP_MIN) return json({ enabled: true, messages: [] });
  let { data: q } = await db.from("wa_outbox").select("id, to_phone, body").eq("status", "queued").not("kind", "like", "holiday_%").order("created_at").limit(1);
  // Toplu tebrik: yalnız 10:00–20:00 arası, 1,5–2 dk düzensiz aralıkla (insan gibi)
  const hr = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: "Europe/Istanbul" }).format(new Date()));
  if (!q?.length && hr >= 10 && hr < 20 && since > GAP_BULK + Math.random() * 30_000) {
    ({ data: q } = await db.from("wa_outbox").select("id, to_phone, body").eq("status", "queued").like("kind", "holiday_%").order("created_at").limit(1));
  }
  const out: { id: string; to: string; body: string }[] = [];
  for (const m of q ?? []) {
    const { data: got } = await db.from("wa_outbox").update({ status: "sending" }).eq("id", m.id).eq("status", "queued").select("id");
    if (got?.length) out.push({ id: m.id, to: m.to_phone, body: m.body });
  }
  return json({ enabled: true, messages: out });
}

async function outboxResult(db: Db, b: Record<string, unknown>) {
  const id = str(b.id, 64);
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) return json({ error: "bad_request" }, 400);
  const ok = b.ok === true;
  const { data: m } = await db.from("wa_outbox").update(ok
    ? { status: "sent", sent_at: new Date().toISOString(), error: null }
    : { status: "failed", error: str(b.error, 300) ?? "hata" }).eq("id", id).eq("status", "sending").select("customer_id, visit_id, kind, body").maybeSingle();
  if (ok && m) await db.from("message_log").insert({ customer_id: m.customer_id, visit_id: m.visit_id, kind: m.kind ?? "wa", body: String(m.body).slice(0, 2000) });
  return json({ ok: true });
}

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: NextRequest) {
  // 1) Ucuz kontroller (veritabanına gitmeden)
  const token = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(\S+)$/i)?.[1] ?? "";
  if (!TOKEN_RE.test(token)) return json({ error: "unauthorized" }, 401);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return json({ error: "too_large" }, 413);

  let raw: string;
  try { raw = await req.text(); } catch { return json({ error: "bad_request" }, 400); }
  if (raw.length > MAX_BODY) return json({ error: "too_large" }, 413);
  let b: Record<string, unknown>;
  try { b = JSON.parse(raw) as Record<string, unknown>; } catch { return json({ error: "bad_request" }, 400); }
  if (!b || typeof b !== "object" || Array.isArray(b)) return json({ error: "bad_request" }, 400);

  // 2) Kod doğrulama
  const db = createAdminClient();
  const { data: row, error } = await db.from("wa_bridge").select("token_hash, command").eq("id", 1).maybeSingle();
  if (error) return json({ error: "db" }, 500);
  const r = row as Pick<WaBridge, "token_hash" | "command"> | null;
  if (!r?.token_hash || !sameHash(sha256(token), r.token_hash)) return json({ error: "unauthorized" }, 401);

  if (b.action === "outbox_claim") return claimOutbox(db);
  if (b.action === "outbox_result") return outboxResult(db, b);
  if (b.action !== "heartbeat") return json({ error: "unknown_action" }, 400);

  // 3) Durum kaydı (bilinmeyen alanlar yok sayılır)
  const state: WaState = STATES.includes(b.state as WaState) ? (b.state as WaState) : "starting";
  const linked = state !== "qr" && state !== "logged_out";
  const { error: upErr } = await db.from("wa_bridge").update({
    state,
    qr: state === "qr" ? str(b.qr, 2048) : null,
    phone: linked ? str(b.phone, 32) : null,
    push_name: linked ? str(b.pushName, 100) : null,
    version: str(b.version, 60),
    host: str(b.host, 100),
    error: str(b.error, 300),
    last_seen: new Date().toISOString(),
  }).eq("id", 1);
  if (upErr) return json({ error: "db" }, 500);

  // 4) Bekleyen komut: bir kez döndür ve temizle (arada yenisi yazıldıysa ona dokunma)
  const command = r.command === "logout" || r.command === "restart" ? r.command : null;
  if (command) await db.from("wa_bridge").update({ command: null }).eq("id", 1).eq("command", command);

  return json({ command });
}
