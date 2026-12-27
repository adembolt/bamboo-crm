#!/usr/bin/env node
// Bamboo CRM · WhatsApp köprüsü (salondaki Mac'te çalışır)
//
// Ne yapar:   WhatsApp'a "Bağlı cihaz" olarak bağlanır (QR ile) ve bağlı KALIR.
//             Durumunu her 10 sn'de (QR beklerken 2 sn'de) CRM'e bildirir.
// Gönderim:   YALNIZ CRM'deki wa_outbox kuyruğundaki mesajları gönderir ve yalnız panelde
//             wa_bridge.send_enabled açıkken (CRM kapalıysa kuyruk boş döner). 10 sn'de bir sorar,
//             mesajlar arasında 3 sn bekler. Kendi kendine mesaj yazmaz.
// Sohbet:     Kişilerle (grup değil) yazışmaların metnini CRM'in WhatsApp sayfasına kaydeder.
// Ne YAPMAZ:  "Okundu" göndermez, çevrimiçi görünmez, gelen mesaja kendiliğinden cevap yazmaz.
//
// Ayarlar: ~/BambooWhatsApp/config.json  { "url": "https://…", "token": "…" }
// Oturum:  ~/BambooWhatsApp/auth  (yeniden başlatmada tekrar QR gerekmez)
// Log:     ~/BambooWhatsApp/bridge.log (~2 MB'ta kırpılır)

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import makeWASocket, { useMultiFileAuthState as loadMultiFileAuthState, DisconnectReason, Browsers, fetchLatestBaileysVersion, downloadMediaMessage } from "baileys";

const BRIDGE_VERSION = "1.6.1";
const HOME = process.env.BAMBOO_WA_HOME || path.join(os.homedir(), "BambooWhatsApp");
const AUTH_DIR = path.join(HOME, "auth");
const LOG_FILE = path.join(HOME, "bridge.log");
const PID_FILE = path.join(HOME, "bridge.pid");
const LOG_MAX = 2 * 1024 * 1024;
const LOG_KEEP = 256 * 1024;

fs.mkdirSync(HOME, { recursive: true });

// ---------- log ----------
let logWrites = 0;
function rotateIfNeeded() {
  try {
    const st = fs.statSync(LOG_FILE);
    if (st.size <= LOG_MAX) return;
    // Aynı dosyayı yerinde kırp (launchd'nin açık tuttuğu dosya tanıtıcısı geçerli kalsın)
    const fd = fs.openSync(LOG_FILE, "r");
    const buf = Buffer.alloc(LOG_KEEP);
    fs.readSync(fd, buf, 0, LOG_KEEP, st.size - LOG_KEEP);
    fs.closeSync(fd);
    fs.writeFileSync(LOG_FILE, Buffer.concat([Buffer.from(`--- log kırpıldı ${new Date().toISOString()} ---\n`), buf]));
  } catch { /* dosya yoksa sorun değil */ }
}
function log(level, ...parts) {
  const text = parts.map((p) => (typeof p === "string" ? p : safeJson(p))).join(" ");
  const line = `${new Date().toISOString()} [${level}] ${text}\n`;
  try {
    if (++logWrites % 50 === 0) rotateIfNeeded();
    fs.appendFileSync(LOG_FILE, line);
  } catch { /* log yazılamazsa çalışmaya devam */ }
}
function safeJson(v) {
  try {
    if (v instanceof Error) return `${v.name}: ${v.message}`;
    const s = JSON.stringify(v);
    return s && s.length > 1000 ? s.slice(0, 1000) + "…" : s;
  } catch { return String(v); }
}
// Baileys için sessiz logger: sadece warn/error dosyaya yazılır
const waLogger = {
  level: "warn",
  child() { return waLogger; },
  trace() {}, debug() {}, info() {},
  warn(obj, msg) { log("wa-warn", msg ?? "", obj); },
  error(obj, msg) { log("wa-error", msg ?? "", obj); },
};

// ---------- tek kopya kilidi ----------
try {
  const old = Number(fs.readFileSync(PID_FILE, "utf8"));
  if (old && old !== process.pid) {
    try { process.kill(old, 0); log("info", `başka bir kopya çalışıyor (pid ${old}), çıkılıyor`); process.exit(0); } catch { /* eski pid ölü */ }
  }
} catch { /* pid dosyası yok */ }
fs.writeFileSync(PID_FILE, String(process.pid));
const cleanupPid = () => { try { if (fs.readFileSync(PID_FILE, "utf8") === String(process.pid)) fs.unlinkSync(PID_FILE); } catch { /* yoksay */ } };
process.on("exit", cleanupPid);
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { log("info", `${sig} alındı, çıkılıyor`); process.exit(0); });
process.on("uncaughtException", (e) => { log("error", "uncaughtException", e?.stack || e); process.exit(1); });
process.on("unhandledRejection", (e) => { log("error", "unhandledRejection", e?.stack || e); });

// ---------- ayarlar ----------
let config;
try {
  config = JSON.parse(fs.readFileSync(path.join(HOME, "config.json"), "utf8"));
  if (!config.url || !config.token) throw new Error("url/token eksik");
} catch (e) {
  log("error", "config.json okunamadı:", e);
  console.error("config.json okunamadı:", e?.message || e);
  // launchd hemen tekrar başlatmasın diye biraz bekle
  setTimeout(() => process.exit(1), 30_000);
}
const ENDPOINT = config ? new URL("/api/wa/bridge", config.url).toString() : "";
const MEDIA_ENDPOINT = config ? new URL("/api/wa/bridge/media", config.url).toString() : "";

// ---------- durum ----------
let state = "starting";        // starting | qr | connected | reconnecting | logged_out
let qr = null;
let lastError = null;
let waVersion = null;
let sock = null;
let generation = 0;            // eski soketlerin olaylarını yok saymak için
let backoffMs = 5_000;
let reconnectTimer = null;
let handlingCommand = false;
let lastMe = null;             // son bağlı hesap (yeniden bağlanırken de numara görünsün)

const me = () => sock?.user ?? lastMe;
const phoneOf = (u) => (u?.id ? "+" + String(u.id).split(":")[0].split("@")[0] : null);

function setState(next, extra = {}) {
  const changed = next !== state || ("qr" in extra && extra.qr !== qr);
  state = next;
  if ("qr" in extra) qr = extra.qr;
  if (next !== "qr") qr = null;
  if ("error" in extra) lastError = extra.error;
  if (changed) { log("info", `durum: ${next}`); scheduleHeartbeat(0); }
}

// ---------- heartbeat ----------
let hbTimer = null;
let hbInFlight = false;
let hbAgain = false;
let authFailCount = 0;

let lastBeatAt = 0;
const MIN_GAP_MS = 5_000;        // durum çok sık değişse bile en fazla 5 saniyede bir sinyal

function scheduleHeartbeat(ms) {
  if (!ENDPOINT) return;
  ms = Math.max(ms, lastBeatAt + MIN_GAP_MS - Date.now(), 0);
  // Gönderim sürerken gelen "hemen gönder" isteği, bitince hemen yeni bir sinyal olarak gider
  if (hbInFlight) { if (ms === 0) hbAgain = true; return; }
  clearTimeout(hbTimer);
  hbTimer = setTimeout(heartbeat, ms);
}

async function heartbeat() {
  if (hbInFlight) { hbAgain = true; return; }
  hbInFlight = true;
  lastBeatAt = Date.now();
  // Her durumda 30 sn (QR ya da durum değişince zaten hemen gider).
  // (Eskiden QR'da 2 sn idi: telefon bağlanmayınca ayda 1 milyondan fazla çağrı yapıp Vercel'i durdurdu.)
  let next = 30_000;
  try {
    const u = me();
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.token}` },
      body: JSON.stringify({
        action: "heartbeat",
        state,
        qr: state === "qr" ? qr : null,
        phone: phoneOf(u),
        pushName: u?.name ?? u?.notify ?? null,
        version: `bridge ${BRIDGE_VERSION} · wa ${waVersion ? waVersion.join(".") : "?"}`,
        host: os.hostname(),
        error: lastError,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 401) {
      authFailCount++;
      if (authFailCount === 1 || authFailCount % 30 === 0) log("error", "Kurulum kodu geçersiz (401). Panelden yeni kod oluşturup install.sh'ı tekrar çalıştırın.");
      next = 60_000;
    } else if (!res.ok) {
      log("warn", `heartbeat HTTP ${res.status}`);
    } else {
      authFailCount = 0;
      const data = await res.json().catch(() => ({}));
      if (data?.command) await handleCommand(data.command);
    }
  } catch (e) {
    log("warn", "heartbeat gönderilemedi:", e?.message || e);
  } finally {
    hbInFlight = false;
    if (hbAgain) { hbAgain = false; next = 0; }
    scheduleHeartbeat(next);
  }
}

// ---------- komutlar (panelden) ----------
async function handleCommand(cmd) {
  if (handlingCommand) return;
  handlingCommand = true;
  try {
    log("info", `komut alındı: ${cmd}`);
    if (cmd === "restart") {
      // launchd (KeepAlive) programı ~10 sn içinde yeniden başlatır
      setTimeout(() => process.exit(0), 200);
      return;
    }
    if (cmd === "logout") {
      const old = sock;
      generation++; // eski soketin "close" olayını yok say
      clearTimeout(reconnectTimer);
      if (old) {
        try {
          await Promise.race([old.logout("panelden çıkış"), new Promise((r) => setTimeout(r, 8_000))]);
        } catch (e) { log("warn", "logout hatası:", e?.message || e); }
        try { old.end(undefined); } catch { /* yoksay */ }
      }
      sock = null;
      lastMe = null;
      clearAuth();
      setState("logged_out", { error: null });
      reconnectTimer = setTimeout(start, 3_000);
    }
  } finally {
    handlingCommand = false;
  }
}

function clearAuth() {
  try { fs.rmSync(AUTH_DIR, { recursive: true, force: true }); log("info", "oturum dosyaları silindi"); }
  catch (e) { log("error", "auth silinemedi:", e); }
}

// ---------- WhatsApp bağlantısı ----------
async function start() {
  clearTimeout(reconnectTimer);
  const gen = ++generation;
  try {
    const { state: authState, saveCreds } = await loadMultiFileAuthState(AUTH_DIR);
    if (gen !== generation) return;
    if (!waVersion) {
      try {
        const v = await fetchLatestBaileysVersion();
        waVersion = v.version;
      } catch (e) { log("warn", "WA sürümü alınamadı, varsayılan kullanılacak:", e?.message || e); }
    }
    const s = makeWASocket({
      auth: authState,
      ...(waVersion ? { version: waVersion } : {}),
      browser: Browsers.macOS("Bamboo CRM"),
      logger: waLogger,
      printQRInTerminal: false,
      markOnlineOnConnect: false,    // telefonda "çevrimiçi" görünmesin, bildirimler telefona gelmeye devam etsin
      syncFullHistory: false,        // geçmiş mesajlar istenmez (Baileys'in ilk LID eşlemesi için varsayılan kısa senkron kalır)
      generateHighQualityLinkPreview: false,
      getMessage: async () => undefined,
    });
    sock = s;

    s.ev.on("creds.update", saveCreds);
    s.ev.on("connection.update", (u) => {
      if (gen !== generation) return;
      if (u.qr) setState("qr", { qr: u.qr });
      if (u.connection === "open") {
        backoffMs = 5_000;
        lastMe = s.user ?? null;
        setState("connected", { error: null });
        log("info", `bağlandı: ${phoneOf(s.user) ?? "?"} (${s.user?.name ?? ""})`);
      }
      if (u.connection === "close") onClose(u.lastDisconnect?.error, authState.creds?.registered);
    });
    // Sohbet kaydı: yalnız kişisel sohbetlerin metni CRM'e iletilir. "Okundu" gönderilmez.
    s.ev.on("messages.upsert", ({ messages }) => {
      if (gen !== generation) return;
      for (const m of messages ?? []) { try { collect(s, m); } catch (e) { log("warn", "mesaj okunamadı:", e?.message || e); } }
    });
    // İletildi / okundu işaretleri (yalnız salonun gönderdikleri)
    s.ev.on("messages.update", (updates) => {
      if (gen !== generation) return;
      for (const u of updates ?? []) {
        const st = Number(u?.update?.status);
        if (u?.key?.fromMe && u.key.id && st >= 2) ackQueue.push({ wa_id: u.key.id, ack: Math.min(st, 5) });
      }
      if (ackQueue.length > 500) ackQueue.splice(0, ackQueue.length - 500);
    });
    //
    // Gönderim: aşağıdaki pumpOutbox() yalnız CRM kuyruğundan, send_enabled açıkken gönderir.
  } catch (e) {
    log("error", "başlatma hatası:", e?.stack || e);
    setState("reconnecting", { error: String(e?.message || e) });
    scheduleReconnect(backoffMs);
    backoffMs = Math.min(backoffMs * 2, 60_000);
  }
}

function onClose(err, registered) {
  const code = err?.output?.statusCode;
  const msg = err?.message || String(err ?? "");
  log("info", `bağlantı kapandı: kod=${code ?? "-"} ${msg}`);
  sock = null;

  if (code === DisconnectReason.loggedOut) {
    // Telefondan "Bağlı cihazlar → Çıkış" yapıldı: oturumu sil, yeni QR göster
    lastMe = null;
    clearAuth();
    setState("logged_out", { error: null });
    scheduleReconnect(3_000);
    return;
  }
  if (code === DisconnectReason.restartRequired) {
    // QR okutulduktan hemen sonra WhatsApp yeniden bağlanmayı ister
    setState("reconnecting", { error: null });
    scheduleReconnect(500);
    return;
  }
  if (!registered) {
    // Henüz eşleşmemiş (QR süresi doldu vb.): kısa bekleyip yeni QR üret
    setState("reconnecting", { error: null });
    scheduleReconnect(3_000);
    return;
  }
  if (code === DisconnectReason.connectionReplaced) {
    setState("reconnecting", { error: "Aynı oturum başka bir yerde açıldı (connectionReplaced)" });
    scheduleReconnect(60_000);
    return;
  }
  setState("reconnecting", { error: msg.slice(0, 200) || null });
  scheduleReconnect(backoffMs);
  backoffMs = Math.min(backoffMs * 2, 60_000);
}

// ---------- ses dönüştürme (ffmpeg-static varsa) ----------
// Gelen sesli notlar (ogg/opus) Safari'de çalmayabilir → CRM'e m4a (AAC) olarak kaydedilir.
// CRM'den kaydedilen ses (m4a/webm) → WhatsApp sesli notu için ogg/opus'a çevrilir.
let ffmpegPath = null;
import("ffmpeg-static").then((m) => { ffmpegPath = m.default || null; }).catch(() => { log("warn", "ffmpeg-static yok: sesler dönüştürülmeden gönderilir"); });
function convertAudio(buf, outExt, args) {
  return new Promise((resolve) => {
    if (!ffmpegPath) return resolve(null);
    const base = path.join(os.tmpdir(), `bwa-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    const inp = `${base}.in`, out = `${base}.${outExt}`;
    try { fs.writeFileSync(inp, buf); } catch { return resolve(null); }
    execFile(ffmpegPath, ["-hide_banner", "-loglevel", "error", "-y", "-i", inp, ...args, out], { timeout: 60_000 }, (err) => {
      let res = null;
      if (!err) { try { res = fs.readFileSync(out); } catch { res = null; } }
      else log("warn", "ses dönüştürülemedi:", err?.message || err);
      for (const f of [inp, out]) { try { fs.unlinkSync(f); } catch { /* yoksay */ } }
      resolve(res?.length ? res : null);
    });
  });
}
const toOpus = (buf) => convertAudio(buf, "ogg", ["-vn", "-c:a", "libopus", "-b:a", "32k", "-ac", "1", "-ar", "48000", "-application", "voip"]);
const toM4a = (buf) => convertAudio(buf, "m4a", ["-vn", "-c:a", "aac", "-b:a", "64k", "-movflags", "+faststart"]);

// ---------- sohbet kaydı (CRM WhatsApp sayfası) ----------
const inbox = [];
function unwrap(msg) {
  let m = msg;
  for (let i = 0; i < 4 && m; i++) {
    const inner = m.ephemeralMessage?.message || m.viewOnceMessage?.message || m.viewOnceMessageV2?.message || m.documentWithCaptionMessage?.message || m.editedMessage?.message;
    if (!inner) break;
    m = inner;
  }
  return m || {};
}
function contentOf(msg) {
  const m = unwrap(msg);
  if (m.conversation) return ["text", m.conversation];
  if (m.extendedTextMessage?.text) return ["text", m.extendedTextMessage.text];
  if (m.imageMessage) return ["image", m.imageMessage.caption || ""];
  if (m.videoMessage) return ["video", m.videoMessage.caption || ""];
  if (m.audioMessage) return ["audio", ""];
  if (m.documentMessage) return ["document", m.documentMessage.fileName || m.documentMessage.caption || ""];
  if (m.stickerMessage) return ["sticker", ""];
  if (m.contactMessage) return ["contact", contactText(m.contactMessage)];
  if (m.contactsArrayMessage?.contacts?.length) return ["contact", m.contactsArrayMessage.contacts.slice(0, 5).map(contactText).join("\n\n")];
  const loc = m.locationMessage || m.liveLocationMessage;
  if (loc && Number.isFinite(Number(loc.degreesLatitude))) {
    const lat = Number(loc.degreesLatitude).toFixed(6), lng = Number(loc.degreesLongitude).toFixed(6);
    const label = [loc.name, loc.address].filter(Boolean).join(" · ");
    return ["location", `📍 ${label || (m.liveLocationMessage ? "Canlı konum" : "Konum")}\nhttps://maps.google.com/?q=${lat},${lng}`];
  }
  return null; // tepki, silme, sistem mesajları vb. kaydedilmez
}
function contactText(c) {
  const v = String(c?.vcard || "");
  const tels = [...v.matchAll(/TEL[^:\n]*:([+\d\s()-]{6,})/g)].map((x) => x[1].trim()).slice(0, 3);
  return `👤 ${c?.displayName || v.match(/\nFN:(.+)/)?.[1]?.trim() || "Kişi"}${tels.length ? "\n" + tels.join("\n") : ""}`;
}
const changeQueue = [];
function collect(s, m) {
  const k = m?.key ?? {};
  let jid = String(k.remoteJid || "");
  if (!jid || jid.endsWith("@g.us") || jid.includes("broadcast") || jid.endsWith("@newsletter")) return;
  if (jid.endsWith("@lid")) {
    const alt = k.remoteJidAlt || k.senderPn;
    if (alt && String(alt).includes("@s.whatsapp.net")) jid = String(alt);
    else {
      // Gizli numaralı (LID) kişi: numarayı WhatsApp'ın eşleme tablosundan çöz, sonra yeniden işle
      if (m.__lidTried) { log("warn", "numarası çözülemeyen (LID) mesaj atlandı:", m.pushName || "", jid); return; }
      m.__lidTried = true;
      Promise.resolve(s.signalRepository?.lidMapping?.getPNForLID?.(jid))
        .then((pn) => {
          if (pn && String(pn).includes("@s.whatsapp.net")) {
            m.key = { ...k, remoteJidAlt: String(pn).replace(/:\d+@/, "@") };
            try { collect(s, m); } catch (e) { log("warn", "mesaj okunamadı:", e?.message || e); }
          } else log("warn", "numarası çözülemeyen (LID) mesaj atlandı:", m.pushName || "", jid);
        })
        .catch((e) => log("warn", "LID çözülemedi:", e?.message || e));
      return;
    }
  }
  if (!jid.endsWith("@s.whatsapp.net")) return;
  const digits = jid.split("@")[0].split(":")[0].replace(/\D/g, "");
  if (digits.length < 8 || !m.message) return;
  const inner = unwrap(m.message);
  // Düzenleme (14) ve herkesten silme (0): yeni mesaj değil, eski mesajın değişikliği
  const pm = inner.protocolMessage;
  if (pm?.key?.id) {
    const t = Number(pm.type);
    if (t === 14 && pm.editedMessage) { const ec = contentOf(pm.editedMessage); if (ec) changeQueue.push({ wa_id: pm.key.id, edit: String(ec[1]).slice(0, 4000) }); }
    else if (t === 0) changeQueue.push({ wa_id: pm.key.id, revoke: true });
    return;
  }
  if (inner.reactionMessage?.key?.id) {
    reactQueue.push({ wa_id: inner.reactionMessage.key.id, emoji: inner.reactionMessage.text || "", from_me: !!k.fromMe });
    return;
  }
  const c = contentOf(m.message);
  if (!c) return;
  const ctx = Object.values(inner).find((v) => v && typeof v === "object" && v.contextInfo)?.contextInfo;
  const qc = ctx?.quotedMessage ? contentOf(ctx.quotedMessage) : null;
  const ts = Number(m.messageTimestamp?.toString?.() ?? m.messageTimestamp) || Math.floor(Date.now() / 1000);
  inbox.push({ wa_id: k.id, phone: `+${digits}`, from_me: !!k.fromMe, kind: c[0], body: String(c[1]).slice(0, 4000), push_name: k.fromMe ? null : (m.pushName || null), ts,
    quoted_wa_id: ctx?.stanzaId || null, quoted_body: qc ? (qc[1] || ({ image: "📷", video: "🎬", audio: "🎤", document: "📄", sticker: "🙂" }[qc[0]] ?? "")).slice(0, 500) : null });
  if (["image", "video", "audio", "document", "sticker"].includes(c[0])) mediaQueue.push({ m, s, wa_id: k.id, tries: 0 });
  if (inbox.length > 1000) inbox.splice(0, inbox.length - 1000);
}
const mediaQueue = [], reactQueue = [], ackQueue = [];
const MEDIA_MAX = 16 * 1024 * 1024;
function mediaInfo(msg) {
  const x = unwrap(msg);
  const part = x.imageMessage || x.videoMessage || x.audioMessage || x.documentMessage || x.stickerMessage || {};
  return { mime: part.mimetype || "application/octet-stream", name: part.fileName || null, size: Number(part.fileLength?.toString?.() ?? part.fileLength ?? 0) };
}
async function pushMedia() {
  for (let i = 0; i < 3 && mediaQueue.length; i++) {
    const job = mediaQueue.shift();
    try {
      const info = mediaInfo(job.m.message);
      if (info.size > MEDIA_MAX) continue;
      let buf = await downloadMediaMessage(job.m, "buffer", {}, { logger: waLogger, reuploadRequest: job.s.updateMediaMessage });
      if (!buf?.length || buf.length > MEDIA_MAX) continue;
      if (/^audio\/ogg/.test(info.mime)) { const c = await toM4a(buf); if (c) { buf = c; info.mime = "audio/mp4"; info.name = null; } }
      const u = new URL(MEDIA_ENDPOINT);
      u.searchParams.set("wa_id", job.wa_id); u.searchParams.set("mime", info.mime); if (info.name) u.searchParams.set("name", info.name);
      const res = await fetch(u, { method: "POST", headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/octet-stream" }, body: buf, signal: AbortSignal.timeout(60_000) });
      if (res.status === 404 && job.tries < 5) { job.tries++; mediaQueue.push(job); }
    } catch (e) {
      if (job.tries < 3) { job.tries++; mediaQueue.push(job); }
      log("warn", "medya kaydedilemedi:", e?.message || e);
    }
  }
}
let flushing = false;
async function flushInbox() {
  if (flushing || !config || !(inbox.length || reactQueue.length || ackQueue.length || mediaQueue.length || changeQueue.length)) return;
  flushing = true;
  try {
    while (inbox.length) {
      const batch = inbox.slice(0, 10);
      await api({ action: "inbound", messages: batch });
      inbox.splice(0, batch.length);
    }
    while (reactQueue.length) { await api({ action: "reaction", ...reactQueue[0] }); reactQueue.shift(); }
    while (changeQueue.length) { await api({ action: "change", ...changeQueue[0] }); changeQueue.shift(); }
    if (ackQueue.length) { const a = ackQueue.splice(0, 50); await api({ action: "acks", acks: a }); }
    await pushMedia();
  } catch (e) { log("warn", "sohbet kaydedilemedi:", e?.message || e); }
  finally { flushing = false; }
}
setInterval(flushInbox, 3_000);

// Sesli not: WhatsApp telefonlarda "sesli mesaj" olarak ancak ogg/opus ile düzgün çalar
async function pttContent(buf, mime) {
  if (/^audio\/ogg/.test(mime)) return { audio: buf, mimetype: "audio/ogg; codecs=opus", ptt: true };
  const o = await toOpus(buf);
  return o ? { audio: o, mimetype: "audio/ogg; codecs=opus", ptt: true } : { audio: buf, mimetype: mime, ptt: true };
}

// ---------- gönderim kuyruğu (wa_outbox) ----------
let pumping = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(body) {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.token}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
async function pumpOutbox() {
  if (pumping || state !== "connected" || !sock) return;
  pumping = true;
  try {
    const { messages = [] } = await api({ action: "outbox_claim" });
    for (const m of messages) {
      let ok = false, error = null, waId = null;
      try {
        const digits = String(m.to).replace(/\D/g, "");
        if (digits.length < 10) throw new Error("geçersiz numara");
        const [hit] = (await sock.onWhatsApp(digits)) ?? [];
        if (!hit?.exists) throw new Error("bu numarada WhatsApp yok");
        if (m.del) {
          // Daha önce gönderilen mesajı herkesten sil
          await sock.sendMessage(hit.jid, { delete: { remoteJid: hit.jid, fromMe: true, id: String(m.del) } });
        } else if (m.location) {
          // Salonun konumu: önce WhatsApp konum kartı, sonra Google Maps bağlantısı
          const L = m.location;
          await sock.sendMessage(hit.jid, { location: { degreesLatitude: Number(L.lat), degreesLongitude: Number(L.lng), name: String(L.name || ""), address: String(L.address || "") } });
          await sleep(1_500);
          const sent = await sock.sendMessage(hit.jid, { text: String(m.body) });
          waId = sent?.key?.id ?? null;
        } else if (m.edit) {
          // Salonun gönderdiği yazıyı düzenle (WhatsApp: 15 dk içinde)
          const sent = await sock.sendMessage(hit.jid, { text: String(m.edit.text), edit: { remoteJid: hit.jid, fromMe: true, id: String(m.edit.id) } });
          waId = sent?.key?.id ?? null;
        } else if (m.react) {
          await sock.sendMessage(hit.jid, { react: { text: String(m.react.emoji || ""), key: { remoteJid: hit.jid, fromMe: !!m.react.fromMe, id: String(m.react.id) } } });
        } else {
          let content = { text: String(m.body) };
          if (m.media) {
            const u = new URL(MEDIA_ENDPOINT); u.searchParams.set("path", m.media.path);
            const res = await fetch(u, { headers: { Authorization: `Bearer ${config.token}` }, signal: AbortSignal.timeout(60_000) });
            if (!res.ok) throw new Error(`dosya alınamadı (HTTP ${res.status})`);
            const buf = Buffer.from(await res.arrayBuffer());
            const mt = String(m.media.mime), cap = String(m.body || "") || undefined;
            content = mt.startsWith("image/") ? { image: buf, caption: cap, mimetype: mt }
              : mt.startsWith("video/") ? { video: buf, caption: cap, mimetype: mt }
              : mt.startsWith("audio/") ? (m.media.ptt ? await pttContent(buf, mt) : { audio: buf, mimetype: mt })
              : { document: buf, mimetype: mt, fileName: String(m.media.name || "dosya"), caption: cap };
          }
          const opts = m.quoted ? { quoted: { key: { remoteJid: hit.jid, fromMe: !!m.quoted.fromMe, id: String(m.quoted.id) }, message: { conversation: String(m.quoted.body || "") } } } : undefined;
          const sent = await sock.sendMessage(hit.jid, content, opts);
          waId = sent?.key?.id ?? null;
        }
        ok = true;
        log("info", `gönderildi → +${digits.slice(0, 4)}…${digits.slice(-2)} (${m.id.slice(0, 8)})`);
      } catch (e) {
        error = String(e?.message || e).slice(0, 300);
        log("warn", `gönderilemedi (${m.id.slice(0, 8)}): ${error}`);
      }
      try { await api({ action: "outbox_result", id: m.id, ok, error, wa_id: waId, to: `+${String(m.to).replace(/\D/g, "")}` }); } catch (e) { log("warn", "sonuç bildirilemedi:", e?.message || e); }
      await sleep(3_000);
    }
  } catch (e) {
    log("warn", "kuyruk alınamadı:", e?.message || e);
  } finally {
    pumping = false;
  }
}
setInterval(() => { if (config) pumpOutbox(); }, 10_000);

function scheduleReconnect(ms) {
  clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(start, ms);
}

if (config) {
  log("info", `başlıyor · bridge ${BRIDGE_VERSION} · node ${process.version} · ${ENDPOINT}`);
  scheduleHeartbeat(0);
  start();
}
