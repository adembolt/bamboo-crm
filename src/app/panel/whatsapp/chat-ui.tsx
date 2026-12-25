"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import { markChatRead, addQuickReply, deleteQuickReply } from "./actions";

export type ChatRow = { phone: string; name: string; isCustomer: boolean; last: string; lastKind: string; lastFromMe: boolean; lastAck: number; lastTs: string; unread: number };
export type Msg = {
  id: string; waId: string | null; fromMe: boolean; body: string; kind: string; ts: string;
  hasMedia: boolean; mime: string | null; fileName: string | null; ack: number; quoted: string | null; reactions: Record<string, string>;
  pending?: "sending" | "failed"; edited?: boolean;
};
export type QuickReply = { id: string; title: string; body: string };
export type Peer = { phone: string; name: string; customerId: string | null; next: string | null };

const KIND_LABEL: Record<string, string> = { image: "📷 Fotoğraf", video: "🎬 Video", audio: "🎤 Sesli mesaj", document: "📄 Belge", sticker: "🙂 Çıkartma", location: "📍 Konum", contact: "👤 Kişi kartı", other: "" };
const QUICK_REACT = ["👍", "❤️", "😂", "😮", "🙏", "🌸"];
const EMOJIS = "😀 😃 😄 😁 😊 🙂 😉 😍 🥰 😘 😋 😎 🤗 🤩 🥳 😇 🤔 😅 😂 🤣 😌 😴 😢 😭 😮 😱 😡 🙄 😬 🤝 👍 👎 👏 🙌 🙏 💪 👌 ✌️ 🤞 👋 💅 💆‍♀️ 💆‍♂️ 💇‍♀️ 🧖‍♀️ 🧴 🧼 💄 💋 🌸 🌺 🌷 🌹 🌼 🌿 🍃 🌱 🎋 ✨ ⭐ 🌟 💫 🔥 💧 ☀️ 🌙 ❤️ 🧡 💛 💚 💙 💜 🤍 💖 💕 💯 ✅ ❌ ⚠️ ❗ ❓ 📅 ⏰ 🕐 📍 📞 📩 💬 🎁 🎉 🎄 🎅 🛍️ 💳 💵 🏷️ 🚗 🏖️ 🌊 ☕ 🍵 🥂".split(" ");
const tz = "Europe/Istanbul";
const hm = (iso: string) => new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(iso));
const day = (iso: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: tz }).format(new Date(iso));
function listTime(iso: string) {
  if (day(iso) === day(new Date().toISOString())) return hm(iso);
  return new Intl.DateTimeFormat("tr-TR", { day: "2-digit", month: "2-digit", timeZone: tz }).format(new Date(iso));
}
const dayLabel = (iso: string) => new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", weekday: "long", timeZone: tz }).format(new Date(iso));

/* Mesajdaki bağlantılar tıklanır (konum → Google Haritalar) */
function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return <>{parts.map((p, i) => i % 2 ? <a key={i} href={p} target="_blank" rel="noreferrer" className="text-[#027eb5] underline break-all">{/maps\.google\./.test(p) ? "🗺️ Haritada aç" : p}</a> : p)}</>;
}
const fmtSec = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
/* Tarayıcının kaydedebildiği ses biçimi (Safari: m4a, Chrome: m4a ya da webm) */
function recMime() {
  if (typeof MediaRecorder === "undefined") return null;
  for (const t of ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"]) if (MediaRecorder.isTypeSupported(t)) return t;
  return "";
}

/* WhatsApp'taki gibi: ✓ gönderildi · gri ✓✓ telefona ulaştı · mavi ✓✓ okundu */
function TickMark({ ack, pending }: { ack: number; pending?: "sending" | "failed" }) {
  const base = "inline-block ml-1 align-[-1px] text-[13px] font-bold leading-none tracking-[-3px] pr-[3px]";
  if (pending === "failed") return <span className={`${base} text-[#e5484d] tracking-normal`} title="Gönderilemedi">!</span>;
  if (pending) return <span className={`${base} tracking-normal text-[11px]`} title="Gönderiliyor">🕓</span>;
  if (ack >= 4) return <span className={`${base} text-[#34b7f1]`} title="Okundu">✓✓</span>;
  if (ack >= 3) return <span className={`${base} text-[#8696a0]`} title="Telefona ulaştı">✓✓</span>;
  return <span className={`${base} text-[#8696a0]`} title="Gönderildi">✓</span>;
}
function Ticks({ m }: { m: Msg }) {
  return m.fromMe ? <TickMark ack={m.ack} pending={m.pending} /> : null;
}

function Media({ m }: { m: Msg }) {
  const t = useT();
  if (!m.hasMedia) return m.kind !== "text" && m.kind !== "location" && m.kind !== "contact" && KIND_LABEL[m.kind] ? <div className="text-xs text-[#667781]">{t(KIND_LABEL[m.kind])}{m.fileName ? ` · ${m.fileName}` : ""}</div> : null;
  const src = `/api/wa/media/${m.id}`;
  // eslint-disable-next-line @next/next/no-img-element
  if (m.kind === "image" || m.kind === "sticker") return <a href={src} target="_blank" rel="noreferrer"><img src={src} alt={t(KIND_LABEL[m.kind])} loading="lazy" className={`rounded-md ${m.kind === "sticker" ? "max-w-[140px]" : "max-w-full max-h-[320px] object-cover"}`} /></a>;
  if (m.kind === "video") return <video src={src} controls playsInline preload="metadata" className="rounded-md max-w-full max-h-[320px] bg-black" />;
  if (m.kind === "audio") return <audio src={src} controls preload="metadata" className="max-w-full" />;
  return <a href={src} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-md bg-black/5 px-2 py-2 text-sm"><span className="text-xl">📄</span><span className="truncate">{m.fileName || t("Belge")}</span></a>;
}

export function ChatUI({ rows, sel, msgs, peer, quick }: { rows: ChatRow[]; sel: string | null; msgs: Msg[]; peer: Peer | null; quick: QuickReply[] }) {
  const t = useT();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [reply, setReply] = useState<Msg | null>(null);
  const [showEmoji, setShowEmoji] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [menuAt, setMenuAt] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<Msg | null>(null);
  const [showQuick, setShowQuick] = useState(false);
  const [askLoc, setAskLoc] = useState(false);
  const [qForm, setQForm] = useState<{ title: string; body: string } | null>(null);
  const [rec, setRec] = useState<{ sec: number } | null>(null);
  const [voice, setVoice] = useState<{ file: File; url: string } | null>(null);
  const recRef = useRef<{ mr: MediaRecorder; stream: MediaStream; chunks: Blob[]; timer: number; cancel: boolean } | null>(null);

  // Yeni mesajlar için 3 sn'de bir yenile; pencereye dönünce hemen yenile
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 3000);
    const now = () => { if (document.visibilityState === "visible") router.refresh(); };
    window.addEventListener("focus", now); document.addEventListener("visibilitychange", now);
    return () => { clearInterval(id); window.removeEventListener("focus", now); document.removeEventListener("visibilitychange", now); };
  }, [router]);
  // Sohbet değişince kayıt/düzenleme yarıda kalmasın
  useEffect(() => () => { const r = recRef.current; if (r) { r.cancel = true; try { r.mr.stop(); } catch { /* */ } } }, [sel]);
  // Açık sohbet okundu sayılır; en alta kaydır
  const lastId = msgs[msgs.length - 1]?.id;
  useEffect(() => { if (sel) markChatRead(sel).catch(() => {}); endRef.current?.scrollIntoView({ block: "end" }); }, [sel, lastId]);

  const pick = (f: File | null) => {
    if (preview) URL.revokeObjectURL(preview);
    setFile(f);
    setPreview(f && f.type.startsWith("image/") ? URL.createObjectURL(f) : null);
  };

  const list = useMemo(() => {
    const s = q.trim().toLocaleLowerCase("tr");
    return s ? rows.filter((r) => r.name.toLocaleLowerCase("tr").includes(s) || r.phone.includes(s.replace(/\s/g, ""))) : rows;
  }, [rows, q]);

  const post = (fd: FormData, after?: () => void) => {
    if (!sel) return;
    fd.set("phone", sel);
    setErr(null);
    start(async () => {
      try {
        const r = await fetch("/api/wa/send", { method: "POST", body: fd }).then((x) => x.json());
        if (!r.ok) setErr(t(r.error ?? "Gönderilemedi.")); else { after?.(); router.refresh(); }
      } catch { setErr(t("Gönderilemedi.")); }
    });
  };
  const send = () => {
    if (editing) {
      if (!text.trim() || !editing.waId) return;
      const fd = new FormData(); fd.set("action", "edit"); fd.set("target", editing.waId); fd.set("text", text);
      post(fd, () => { setText(""); setEditing(null); setShowEmoji(false); });
      return;
    }
    if (voice) {
      const fd = new FormData(); fd.set("file", voice.file); fd.set("ptt", "1");
      if (reply?.waId) fd.set("target", reply.waId);
      post(fd, () => { URL.revokeObjectURL(voice.url); setVoice(null); setReply(null); });
      return;
    }
    if (!text.trim() && !file) return;
    const fd = new FormData();
    fd.set("text", text);
    if (file) fd.set("file", file);
    if (reply?.waId) fd.set("target", reply.waId);
    post(fd, () => { setText(""); pick(null); setReply(null); setShowEmoji(false); });
  };
  const react = (m: Msg, emoji: string) => { if (!m.waId) return; const fd = new FormData(); fd.set("action", "react"); fd.set("target", m.waId); fd.set("emoji", m.reactions?.me === emoji ? "" : emoji); post(fd); setMenu(null); };
  const remove = (m: Msg) => { if (!m.waId || !confirm(t("Bu mesaj herkesten silinsin mi?"))) return; const fd = new FormData(); fd.set("action", "delete"); fd.set("target", m.waId); post(fd); setMenu(null); };
  // Sesli mesaj: mikrofonla kaydet → dinle → gönder
  const startRec = async () => {
    setErr(null);
    const mime = recMime();
    if (mime === null || !navigator.mediaDevices?.getUserMedia) { setErr(t("Bu tarayıcı ses kaydını desteklemiyor.")); return; }
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch { setErr(t("Mikrofona izin verilmedi. Tarayıcı/uygulama ayarlarından mikrofon iznini açın.")); return; }
    const mr = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 64000 } : undefined);
    const st = { mr, stream, chunks: [] as Blob[], timer: 0, cancel: false };
    recRef.current = st;
    mr.ondataavailable = (e) => { if (e.data.size) st.chunks.push(e.data); };
    mr.onstop = () => {
      clearInterval(st.timer); stream.getTracks().forEach((x) => x.stop()); recRef.current = null; setRec(null);
      if (st.cancel || !st.chunks.length) return;
      const type = (mr.mimeType || mime || "audio/mp4").split(";")[0];
      const ext = type.includes("webm") ? "webm" : type.includes("ogg") ? "ogg" : "m4a";
      const blob = new Blob(st.chunks, { type });
      if (blob.size < 1500) { setErr(t("Kayıt çok kısa.")); return; }
      const f = new File([blob], `sesli-mesaj-${Date.now()}.${ext}`, { type });
      setVoice({ file: f, url: URL.createObjectURL(blob) });
    };
    mr.start(250);
    setRec({ sec: 0 });
    st.timer = window.setInterval(() => setRec((r) => { if (r && r.sec + 1 >= 300) { try { mr.stop(); } catch { /* */ } } return r ? { sec: r.sec + 1 } : r; }), 1000);
  };
  const stopRec = (cancel = false) => { const r = recRef.current; if (!r) return; r.cancel = cancel; try { r.mr.stop(); } catch { /* */ } };
  const dropVoice = () => { if (voice) URL.revokeObjectURL(voice.url); setVoice(null); };

  const startEdit = (m: Msg) => { setEditing(m); setReply(null); pick(null); setText(m.body); setMenu(null); requestAnimationFrame(() => taRef.current?.focus()); };
  const insertQuick = (q: QuickReply) => {
    const ta = taRef.current;
    const a = ta?.selectionStart ?? text.length, b = ta?.selectionEnd ?? text.length;
    setText(text.slice(0, a) + q.body + text.slice(b)); setShowQuick(false);
    requestAnimationFrame(() => ta?.focus());
  };
  const saveQuick = () => {
    if (!qForm?.title.trim() || !qForm.body.trim()) return;
    start(async () => { const r = await addQuickReply(qForm.title, qForm.body); if (!r.ok) setErr(t(r.error)); else { setQForm(null); router.refresh(); } });
  };
  const removeQuick = (q: QuickReply) => {
    if (!confirm(t("Bu hazır cevap silinsin mi?"))) return;
    start(async () => { const r = await deleteQuickReply(q.id); if (!r.ok) setErr(t(r.error)); else router.refresh(); });
  };

  const sendLocation = () => { const fd = new FormData(); fd.set("action", "location"); post(fd, () => setAskLoc(false)); };

  const addEmoji = (e: string) => {
    const ta = taRef.current;
    const a = ta?.selectionStart ?? text.length, b = ta?.selectionEnd ?? text.length;
    setText(text.slice(0, a) + e + text.slice(b));
    requestAnimationFrame(() => { if (ta) { ta.focus(); ta.selectionStart = ta.selectionEnd = a + e.length; } });
  };

  const withSep = msgs.map((m, i) => ({ m, sep: i === 0 || day(m.ts) !== day(msgs[i - 1].ts) }));
  return (
    <div className="panel p-0 grid md:grid-cols-[260px_minmax(0,1fr)] overflow-hidden w-full md:max-w-[max(640px,50vw)]" style={{ height: "calc(100vh - 150px)", minHeight: 420 }}>
      {/* Sohbet listesi */}
      <aside className={`${sel ? "hidden md:flex" : "flex"} flex-col border-r border-line min-h-0`}>
        <div className="p-2 border-b border-line"><span className="inp"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Ara: isim veya numara")} /></span></div>
        <div className="overflow-y-auto flex-1">
          {list.map((r) => (
            <Link key={r.phone} href={`/panel/whatsapp?p=${encodeURIComponent(r.phone)}`} scroll={false}
              className={`flex gap-2 px-3 py-2.5 border-b border-line/60 ${sel === r.phone ? "bg-green-soft" : "hover:bg-sunk"}`}>
              <span className={`w-9 h-9 shrink-0 rounded-full grid place-items-center text-sm font-bold ${r.isCustomer ? "bg-green text-white" : "bg-sunk text-muted"}`}>{(r.name.trim()[0] ?? "#").toLocaleUpperCase("tr")}</span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2"><b className="truncate text-sm">{r.name}</b><span className={`ml-auto text-[11px] ${r.unread ? "text-[#1fa855] font-bold" : "text-muted"}`}>{listTime(r.lastTs)}</span></span>
                <span className="flex items-center gap-2">
                  <span className="truncate text-xs text-muted flex-1">{r.lastFromMe && <TickMark ack={r.lastAck} />}{r.lastFromMe ? " " : ""}{r.last || t(KIND_LABEL[r.lastKind] ?? "")}</span>
                  {r.unread > 0 && <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#25d366] text-white text-[10px] font-bold grid place-items-center">{r.unread}</span>}
                </span>
              </span>
            </Link>
          ))}
          {!list.length && <p className="p-4 text-sm text-muted">{rows.length ? t("Eşleşen sohbet yok.") : t("Henüz kayıtlı sohbet yok. Yeni gelen ve giden mesajlar burada görünecek.")}</p>}
        </div>
      </aside>

      {/* Konuşma */}
      <section className={`${sel ? "flex" : "hidden md:flex"} flex-col min-h-0 min-w-0 bg-[#efeae2]`}>
        {!peer ? (
          <div className="flex-1 grid place-items-center text-sm text-[#54656f]">{t("Soldan bir sohbet seçin.")}</div>
        ) : (
          <>
            <div className="flex items-center gap-3 px-3 py-2 bg-surface border-b border-line">
              <Link href="/panel/whatsapp" className="md:hidden btn ghost sm" aria-label={t("Geri")}>←</Link>
              <div className="min-w-0 flex-1">
                <div className="font-bold truncate">{peer.name}</div>
                <div className="text-xs text-muted truncate">{peer.phone}{peer.next ? ` · ${t("Sıradaki randevu")}: ${peer.next}` : ""}</div>
              </div>
              {peer.customerId
                ? <Link href={`/panel/musteriler/${peer.customerId}`} className="btn ghost sm">{t("Müşteri kartı")}</Link>
                : <span className="pill text-[11px]">{t("CRM'de kayıtlı değil")}</span>}
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-3 grid content-start gap-2.5" onClick={() => setMenu(null)}>
              {withSep.map(({ m, sep }) => {
                const canDelete = m.fromMe && !!m.waId && menuAt - new Date(m.ts).getTime() < 2 * 24 * 3600_000;
                const canEdit = m.fromMe && !!m.waId && m.kind === "text" && !!m.body && menuAt - new Date(m.ts).getTime() < 15 * 60_000;
                const reacts = Object.values(m.reactions ?? {}).filter(Boolean);
                return (
                  <div key={m.id} className="grid gap-2.5">
                    {sep && <div className="justify-self-center text-[11px] bg-white/80 text-[#54656f] px-2 py-0.5 rounded-md shadow-sm">{dayLabel(m.ts)}</div>}
                    <div className={`group relative max-w-[78%] ${m.fromMe ? "justify-self-end" : "justify-self-start"}`}>
                      <div className={`rounded-lg px-2.5 py-1.5 text-sm shadow-sm whitespace-pre-wrap break-words text-[#111b21] ${m.fromMe ? "bg-[#d9fdd3]" : "bg-white"}`}>
                        {m.quoted && <div className="mb-1 rounded border-l-4 border-[#25d366] bg-black/5 px-2 py-1 text-xs text-[#54656f] line-clamp-3">{m.quoted}</div>}
                        <Media m={m} />
                        {m.body && <div className={m.hasMedia ? "mt-1" : ""}><Linkified text={m.body} /></div>}
                        <div className="text-[10px] text-[#667781] text-right mt-0.5">{m.edited && <span className="mr-1 italic">{t("düzenlendi")}</span>}{hm(m.ts)}<Ticks m={m} /></div>
                      </div>
                      {reacts.length > 0 && <div className={`absolute -bottom-3 ${m.fromMe ? "right-2" : "left-2"} bg-white rounded-full px-1.5 text-xs shadow`}>{reacts.join("")}</div>}
                      {m.waId && !m.pending && (
                        <button type="button" aria-label={t("Mesaj seçenekleri")} onClick={(e) => { e.stopPropagation(); setMenuAt(Date.now()); setMenu(menu === m.id ? null : m.id); }}
                          className={`absolute top-0 ${m.fromMe ? "-left-7" : "-right-7"} w-6 h-6 rounded-full bg-white/90 text-[#54656f] text-xs shadow opacity-60 group-hover:opacity-100 focus:opacity-100`}>⌄</button>
                      )}
                      {menu === m.id && (
                        <div className={`absolute z-20 top-7 ${m.fromMe ? "right-0" : "left-0"} bg-white text-[#111b21] rounded-lg shadow-lg p-1.5 grid gap-1 min-w-[200px]`} onClick={(e) => e.stopPropagation()}>
                          <div className="flex gap-1 justify-between">{QUICK_REACT.map((e) => <button key={e} type="button" className={`text-lg rounded px-1 hover:bg-black/5 ${m.reactions?.me === e ? "bg-black/10" : ""}`} onClick={() => react(m, e)}>{e}</button>)}</div>
                          <button type="button" className="text-left text-sm px-2 py-1 rounded hover:bg-black/5" onClick={() => { setReply(m); setMenu(null); taRef.current?.focus(); }}>↩︎ {t("Yanıtla")}</button>
                          {canEdit && <button type="button" className="text-left text-sm px-2 py-1 rounded hover:bg-black/5" onClick={() => startEdit(m)}>✏️ {t("Düzenle")}</button>}
                          {canDelete && <button type="button" className="text-left text-sm px-2 py-1 rounded hover:bg-black/5 text-[#e5484d]" onClick={() => remove(m)}>🗑 {t("Herkesten sil")}</button>}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              {!msgs.length && <p className="justify-self-center text-sm text-[#54656f]">{t("Bu numarayla kayıtlı mesaj yok.")}</p>}
              <div ref={endRef} className="h-2" />
            </div>
            <div className="bg-surface border-t border-line p-2 grid gap-1 relative">
              {err && <p className="pill bad text-xs justify-self-start">{err}</p>}
              {editing && (
                <div className="flex items-start gap-2 rounded border-l-4 border-[#027eb5] bg-sunk px-2 py-1 text-xs">
                  <span className="flex-1"><b>✏️ {t("Mesajı düzenliyorsunuz")}</b> · <span className="line-clamp-1">{editing.body}</span></span>
                  <button type="button" aria-label={t("Kapat")} onClick={() => { setEditing(null); setText(""); }}>✕</button>
                </div>
              )}
              {voice && (
                <div className="flex items-center gap-2 rounded bg-sunk px-2 py-1 text-xs">
                  <span className="text-lg">🎤</span>
                  <audio src={voice.url} controls className="h-8 flex-1 min-w-0" />
                  <button type="button" aria-label={t("Sil")} className="btn ghost sm" onClick={dropVoice}>🗑</button>
                </div>
              )}
              {showQuick && (
                <div className="absolute bottom-full left-2 right-2 sm:right-auto mb-1 z-20 sm:w-[380px] max-h-[340px] overflow-y-auto rounded-lg bg-surface border border-line shadow-lg p-2 grid gap-1">
                  <div className="flex items-center justify-between text-xs font-bold px-1">⚡ {t("Hazır cevaplar")}
                    {!qForm && <button type="button" className="btn ghost sm" onClick={() => setQForm({ title: "", body: text })}>+ {t("Yeni")}</button>}
                  </div>
                  {qForm && (
                    <div className="grid gap-1 rounded bg-sunk p-2">
                      <span className="inp"><input value={qForm.title} maxLength={60} onChange={(e) => setQForm({ ...qForm, title: e.target.value })} placeholder={t("Başlık (ör. Adres)")} /></span>
                      <span className="inp"><textarea rows={4} value={qForm.body} onChange={(e) => setQForm({ ...qForm, body: e.target.value })} placeholder={t("Mesaj metni")} /></span>
                      <div className="flex gap-1 justify-end">
                        <button type="button" className="btn ghost sm" onClick={() => setQForm(null)}>{t("Vazgeç")}</button>
                        <button type="button" className="btn sm" disabled={pending || !qForm.title.trim() || !qForm.body.trim()} onClick={saveQuick}>{t("Kaydet")}</button>
                      </div>
                    </div>
                  )}
                  {quick.map((q) => (
                    <div key={q.id} className="group/q flex items-start gap-1 rounded hover:bg-sunk">
                      <button type="button" className="flex-1 text-left px-2 py-1.5 min-w-0" onClick={() => insertQuick(q)}>
                        <b className="text-sm block truncate">{q.title}</b><span className="text-xs text-muted line-clamp-2 whitespace-pre-wrap">{q.body}</span>
                      </button>
                      <button type="button" aria-label={t("Sil")} className="px-2 py-1.5 text-xs text-muted opacity-50 group-hover/q:opacity-100" onClick={() => removeQuick(q)}>✕</button>
                    </div>
                  ))}
                  {!quick.length && !qForm && <p className="text-xs text-muted px-1 py-2">{t("Henüz hazır cevap yok. “+ Yeni” ile adres, çalışma saatleri gibi sık yazdığınız mesajları ekleyin.")}</p>}
                </div>
              )}
              {askLoc && (
                <div className="flex items-center gap-2 rounded bg-sunk px-2 py-1.5 text-xs">
                  <span className="flex-1">📍 {t("Salonun konumu (WhatsApp konum kartı + Google Maps bağlantısı) gönderilsin mi?")}</span>
                  <button type="button" className="btn ghost sm" onClick={() => setAskLoc(false)}>{t("Vazgeç")}</button>
                  <button type="button" className="btn sm" disabled={pending} onClick={sendLocation}>{t("Gönder")}</button>
                </div>
              )}
              {reply && (
                <div className="flex items-start gap-2 rounded border-l-4 border-[#25d366] bg-sunk px-2 py-1 text-xs">
                  <span className="flex-1 line-clamp-2">{reply.body || t(KIND_LABEL[reply.kind] ?? "")}</span>
                  <button type="button" aria-label={t("Kapat")} onClick={() => setReply(null)}>✕</button>
                </div>
              )}
              {file && (
                <div className="flex items-center gap-2 rounded bg-sunk px-2 py-1 text-xs">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {preview ? <img src={preview} alt="" className="h-10 w-10 object-cover rounded" /> : <span className="text-lg">📄</span>}
                  <span className="flex-1 truncate">{file.name} · {(file.size / 1024 / 1024).toFixed(1)} MB</span>
                  <button type="button" aria-label={t("Kaldır")} onClick={() => pick(null)}>✕</button>
                </div>
              )}
              {showEmoji && (
                <div className="absolute bottom-full left-2 mb-1 z-20 w-[300px] max-h-[220px] overflow-y-auto rounded-lg bg-surface border border-line shadow-lg p-2 grid grid-cols-8 gap-0.5">
                  {EMOJIS.map((e, i) => <button key={i} type="button" className="text-xl rounded hover:bg-sunk" onClick={() => addEmoji(e)}>{e}</button>)}
                </div>
              )}
              {rec ? (
                <div className="flex gap-2 items-center rounded bg-[#fff1f1] px-3 py-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#e5484d] animate-pulse" />
                  <span className="text-sm font-bold tabular-nums">{fmtSec(rec.sec)}</span>
                  <span className="text-xs text-muted flex-1">{t("Kaydediliyor…")}</span>
                  <button type="button" className="btn ghost sm" onClick={() => stopRec(true)}>{t("İptal")}</button>
                  <button type="button" className="btn sm" onClick={() => stopRec(false)}>■ {t("Bitir")}</button>
                </div>
              ) : (
              <div className="flex gap-1.5 items-end">
                <button type="button" className="btn ghost sm text-lg" aria-label={t("Emoji")} onClick={() => { setShowEmoji((x) => !x); setShowQuick(false); }}>😊</button>
                <button type="button" className="btn ghost sm text-lg" aria-label={t("Hazır cevaplar")} title={t("Hazır cevaplar")} onClick={() => { setShowQuick((x) => !x); setShowEmoji(false); }}>⚡</button>
                <button type="button" className="btn ghost sm text-lg" aria-label={t("Salonun konumunu gönder")} title={t("Salonun konumunu gönder")} disabled={!!editing} onClick={() => { setAskLoc((x) => !x); setShowQuick(false); setShowEmoji(false); }}>📍</button>
                <button type="button" className="btn ghost sm text-lg" aria-label={t("Dosya ekle")} disabled={!!editing} onClick={() => fileRef.current?.click()}>📎</button>
                <input ref={fileRef} type="file" hidden accept="image/*,video/*,audio/*,application/pdf,.doc,.docx,.xls,.xlsx,.txt" onChange={(e) => { const f = e.target.files?.[0]; if (f) pick(f); e.target.value = ""; }} />
                <span className="inp flex-1"><textarea ref={taRef} rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder={file ? t("Açıklama ekleyin (isteğe bağlı)") : t("Mesaj yazın… (Enter: gönder, Shift+Enter: yeni satır)")}
                  onPaste={(e) => { const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); pick(f); } }}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} /></span>
                {!text.trim() && !file && !voice && !editing
                  ? <button type="button" className="btn" aria-label={t("Sesli mesaj kaydet")} title={t("Sesli mesaj kaydet")} onClick={startRec}>🎤</button>
                  : <button className="btn" disabled={pending || (!text.trim() && !file && !voice)} onClick={send}>{pending ? "…" : editing ? t("Kaydet") : t("Gönder")}</button>}
              </div>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
