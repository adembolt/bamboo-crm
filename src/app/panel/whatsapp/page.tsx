import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { todayIso } from "@/lib/format";
import { ChatUI, type ChatRow, type Msg, type Peer, type QuickReply } from "./chat-ui";

export async function generateMetadata() { return { title: "WhatsApp" }; }

/* WhatsApp sohbetleri: köprünün kaydettiği yazışmalar + elle cevap */
export default async function WhatsAppPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const { supabase, profile } = await requireSession();
  if (!profile || !["owner", "manager", "reception"].includes(profile.role)) redirect("/panel/takvim");
  const t = await getT();
  const sel = typeof sp.p === "string" && /^\+\d{8,15}$/.test(sp.p) ? sp.p : null;

  const [{ data: chats }, { data: br }, { data: qr }] = await Promise.all([
    supabase.from("wa_chat_list").select("*").order("last_ts", { ascending: false }).limit(300),
    supabase.from("wa_bridge").select("state, send_enabled").eq("id", 1).maybeSingle(),
    supabase.from("wa_quick_replies").select("id, title, body").order("sort_order").order("created_at"),
  ]);
  const quick: QuickReply[] = (qr ?? []).map((x) => ({ id: x.id, title: x.title, body: x.body }));
  const ids = [...new Set((chats ?? []).map((c) => c.customer_id).filter(Boolean))] as string[];
  const { data: custs } = ids.length ? await supabase.from("customers").select("id, first_name, last_name").in("id", ids) : { data: [] };
  const nameOf = new Map((custs ?? []).map((c) => [c.id, `${c.first_name} ${c.last_name}`.trim()]));
  const rows: ChatRow[] = (chats ?? []).map((c) => ({
    phone: c.phone, name: (c.customer_id && nameOf.get(c.customer_id)) || c.push_name || c.phone, isCustomer: !!c.customer_id,
    last: c.last_body, lastKind: c.last_kind, lastFromMe: c.last_from_me, lastAck: c.last_ack ?? 0, lastTs: c.last_ts, unread: c.unread,
  }));

  let msgs: Msg[] = [], peer: Peer | null = null;
  if (sel) {
    const [{ data: m }, { data: pend }, { data: cust }] = await Promise.all([
      supabase.from("wa_messages").select("id, wa_id, from_me, body, kind, ts, media_path, media_mime, media_name, ack, quoted_body, reactions, edited_at").eq("phone", sel).order("ts", { ascending: false }).limit(300),
      supabase.from("wa_outbox").select("id, body, status, created_at, media_name, media_mime").eq("to_phone", sel).eq("kind", "manual").in("status", ["queued", "sending", "failed"]).order("created_at"),
      supabase.from("customers").select("id, first_name, last_name").eq("phone", sel).limit(1).maybeSingle(),
    ]);
    msgs = [...(m ?? [])].reverse().map((x) => ({ id: x.id, waId: x.wa_id, fromMe: x.from_me, body: x.body, kind: x.kind, ts: x.ts, hasMedia: !!x.media_path, mime: x.media_mime, fileName: x.media_name, ack: x.ack, quoted: x.quoted_body, reactions: x.reactions ?? {}, edited: !!x.edited_at }));
    for (const p of pend ?? []) msgs.push({ id: p.id, waId: null, fromMe: true, body: p.body || (p.media_name ? `📎 ${p.media_name}` : ""), kind: "text", ts: p.created_at, hasMedia: false, mime: null, fileName: null, ack: 0, quoted: null, reactions: {}, pending: p.status === "failed" ? "failed" : "sending" });
    let next: string | null = null;
    if (cust) {
      const { data: nv } = await supabase.from("visits").select("visit_date, items:visit_items(starts_at, service_name, status)").eq("customer_id", cust.id).gte("visit_date", todayIso()).neq("status", "cancelled").order("visit_date").limit(1).maybeSingle();
      const it = (nv?.items ?? []).filter((i) => i.status !== "cancelled").sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
      if (it) next = `${new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" }).format(new Date(it.starts_at))} · ${it.service_name}`;
    }
    const row = rows.find((r) => r.phone === sel);
    peer = { phone: sel, name: cust ? `${cust.first_name} ${cust.last_name}`.trim() : row?.name ?? sel, customerId: cust?.id ?? null, next };
  }

  return (
    <div className="grid gap-3">
      <header className="flex items-center gap-3 flex-wrap">
        <h1 className="text-xl font-bold">WhatsApp</h1>
        <span className={`pill text-[11px] ${br?.state === "connected" ? "good" : "bad"}`}>{br?.state === "connected" ? t("Bağlı") : t("Bağlı değil")}</span>
        {!br?.send_enabled && <span className="pill warn text-[11px]">{t("Gönderim kapalı")}</span>}
        <span className="text-xs text-muted basis-full">{t("Mesajlar telefonda da aynen görünür. Burada açmak WhatsApp'ta “okundu” göstermez.")}</span>
      </header>
      <ChatUI rows={rows} sel={sel} msgs={msgs} peer={peer} quick={quick} />
    </div>
  );
}
