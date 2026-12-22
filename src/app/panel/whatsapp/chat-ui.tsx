"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import { sendChatMessage, markChatRead } from "./actions";

export type ChatRow = { phone: string; name: string; isCustomer: boolean; last: string; lastKind: string; lastFromMe: boolean; lastTs: string; unread: number };
export type Msg = { id: string; fromMe: boolean; body: string; kind: string; ts: string; pending?: "sending" | "failed" };
export type Peer = { phone: string; name: string; customerId: string | null; next: string | null };

const KIND_LABEL: Record<string, string> = { image: "📷 Fotoğraf", video: "🎬 Video", audio: "🎤 Sesli mesaj", document: "📄 Belge", sticker: "Çıkartma", other: "" };
const tz = "Europe/Istanbul";
const hm = (iso: string) => new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(iso));
const day = (iso: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: tz }).format(new Date(iso));
function listTime(iso: string) {
  const d = day(iso), today = day(new Date().toISOString());
  if (d === today) return hm(iso);
  return new Intl.DateTimeFormat("tr-TR", { day: "2-digit", month: "2-digit", timeZone: tz }).format(new Date(iso));
}
const dayLabel = (iso: string) => new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", weekday: "long", timeZone: tz }).format(new Date(iso));

export function ChatUI({ rows, sel, msgs, peer }: { rows: ChatRow[]; sel: string | null; msgs: Msg[]; peer: Peer | null }) {
  const t = useT();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);

  // Yeni mesajlar için 5 sn'de bir yenile
  useEffect(() => { const id = setInterval(() => router.refresh(), 5000); return () => clearInterval(id); }, [router]);
  // Açık sohbet okundu sayılır; en alta kaydır
  const lastId = msgs[msgs.length - 1]?.id;
  useEffect(() => { if (sel) markChatRead(sel).catch(() => {}); endRef.current?.scrollIntoView({ block: "end" }); }, [sel, lastId]);

  const list = useMemo(() => {
    const s = q.trim().toLocaleLowerCase("tr");
    return s ? rows.filter((r) => r.name.toLocaleLowerCase("tr").includes(s) || r.phone.includes(s.replace(/\s/g, ""))) : rows;
  }, [rows, q]);

  const send = () => {
    if (!sel || !text.trim()) return;
    setErr(null);
    const body = text;
    start(async () => {
      const r = await sendChatMessage(sel, body);
      if (!r.ok) setErr(t(r.error)); else { setText(""); router.refresh(); }
    });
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
                  <span className="truncate text-xs text-muted flex-1">{r.lastFromMe ? "✓ " : ""}{r.last || t(KIND_LABEL[r.lastKind] ?? "")}</span>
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
            <div className="flex-1 overflow-y-auto px-3 py-3 grid content-start gap-1.5">
              {withSep.map(({ m, sep }) => {
                return (
                  <div key={m.id} className="grid gap-1.5">
                    {sep && <div className="justify-self-center text-[11px] bg-white/80 text-[#54656f] px-2 py-0.5 rounded-md shadow-sm">{dayLabel(m.ts)}</div>}
                    <div className={`max-w-[78%] rounded-lg px-2.5 py-1.5 text-sm shadow-sm whitespace-pre-wrap break-words text-[#111b21] ${m.fromMe ? "justify-self-end bg-[#d9fdd3]" : "justify-self-start bg-white"}`}>
                      {m.kind !== "text" && KIND_LABEL[m.kind] && <div className="text-xs text-[#667781]">{t(KIND_LABEL[m.kind])}</div>}
                      {m.body}
                      <div className="text-[10px] text-[#667781] text-right mt-0.5">
                        {hm(m.ts)}{m.fromMe && (m.pending === "failed" ? ` · ${t("gönderilemedi")}` : m.pending ? ` · ${t("gönderiliyor…")}` : " ✓")}
                      </div>
                    </div>
                  </div>
                );
              })}
              {!msgs.length && <p className="justify-self-center text-sm text-[#54656f]">{t("Bu numarayla kayıtlı mesaj yok.")}</p>}
              <div ref={endRef} />
            </div>
            <div className="bg-surface border-t border-line p-2 grid gap-1">
              {err && <p className="pill bad text-xs justify-self-start">{err}</p>}
              <div className="flex gap-2 items-end">
                <span className="inp flex-1"><textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("Mesaj yazın… (Enter: gönder, Shift+Enter: yeni satır)")}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} /></span>
                <button className="btn" disabled={pending || !text.trim()} onClick={send}>{t("Gönder")}</button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
