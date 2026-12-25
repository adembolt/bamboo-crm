import { randomUUID } from "node:crypto";
import { requireSession } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { normalizePhone } from "@/lib/format";
import { extOf, MEDIA_MAX } from "@/lib/wa-bridge-auth";
import { SALON_LOCATION_TEXT } from "@/lib/salon-location";

/* CRM WhatsApp sayfasından gönderim: yazı, dosya (fotoğraf/video/ses/belge), sesli mesaj, alıntılı cevap, tepki, düzenleme, silme.
   Hepsi kuyruğa girer; köprü elle yazılanları bekletmeden gönderir. */
export async function POST(req: Request) {
  const { user, profile } = await requireSession();
  if (!profile || !["owner", "manager", "reception"].includes(profile.role)) return Response.json({ ok: false, error: "Bu işlem için yetkiniz yok." }, { status: 403 });
  const fd = await req.formData();
  const to = normalizePhone(String(fd.get("phone") ?? ""));
  if (!/^\+\d{8,15}$/.test(to)) return Response.json({ ok: false, error: "Geçersiz numara." });
  const action = String(fd.get("action") ?? "send");
  const db = createAdminClient();
  const { data: br } = await db.from("wa_bridge").select("send_enabled").eq("id", 1).maybeSingle();
  if (!br?.send_enabled) return Response.json({ ok: false, error: "WhatsApp gönderimi kapalı (Ayarlar → WhatsApp)." });
  const { data: c } = await db.from("customers").select("id").eq("phone", to).limit(1).maybeSingle();
  const base = { to_phone: to, customer_id: c?.id ?? null, created_by: user.id };
  const target = String(fd.get("target") ?? "").slice(0, 128);

  if (action === "location") {
    // Salonun konumu: WhatsApp konum kartı + altında Google Maps bağlantısı (köprü 1.6.0+)
    const { error } = await db.from("wa_outbox").insert({ ...base, kind: "wa_location", body: SALON_LOCATION_TEXT });
    if (error) return Response.json({ ok: false, error: error.message });
    await db.from("wa_chat_reads").upsert({ phone: to, read_at: new Date().toISOString() }, { onConflict: "phone" });
    return Response.json({ ok: true });
  }

  if (action === "edit") {
    // WhatsApp yalnız salonun kendi yazı mesajını, gönderdikten sonra 15 dk içinde düzenletir
    const { data: tm } = await db.from("wa_messages").select("wa_id, from_me, ts, kind").eq("wa_id", target).eq("phone", to).maybeSingle();
    if (!tm) return Response.json({ ok: false, error: "Mesaj bulunamadı." });
    if (!tm.from_me || tm.kind !== "text") return Response.json({ ok: false, error: "Yalnız salonun gönderdiği yazı mesajları düzenlenebilir." });
    if (Date.now() - new Date(tm.ts).getTime() > 15 * 60_000) return Response.json({ ok: false, error: "WhatsApp 15 dakikadan eski mesajın düzenlenmesine izin vermiyor." });
    const text = String(fd.get("text") ?? "").trim().slice(0, 4000);
    if (!text) return Response.json({ ok: false, error: "Mesaj boş." });
    await db.from("wa_outbox").insert({ ...base, kind: "wa_edit", body: text, quoted_wa_id: tm.wa_id });
    return Response.json({ ok: true });
  }

  if (action === "react" || action === "delete") {
    const { data: tm } = await db.from("wa_messages").select("wa_id, from_me, ts").eq("wa_id", target).eq("phone", to).maybeSingle();
    if (!tm) return Response.json({ ok: false, error: "Mesaj bulunamadı." });
    if (action === "delete") {
      if (!tm.from_me) return Response.json({ ok: false, error: "Yalnız salonun gönderdiği mesajlar silinebilir." });
      if (Date.now() - new Date(tm.ts).getTime() > 2 * 24 * 3600_000) return Response.json({ ok: false, error: "WhatsApp 2 günden eski mesajın silinmesine izin vermiyor." });
      await db.from("wa_outbox").insert({ ...base, kind: "wa_delete", body: tm.wa_id });
    } else {
      const emoji = String(fd.get("emoji") ?? "").slice(0, 16);
      await db.from("wa_outbox").insert({ ...base, kind: "wa_react", body: emoji, quoted_wa_id: tm.wa_id });
      const { data: cur } = await db.from("wa_messages").select("reactions").eq("wa_id", tm.wa_id).single();
      const r = { ...(cur?.reactions ?? {}) } as Record<string, string>;
      if (emoji) r.me = emoji; else delete r.me;
      await db.from("wa_messages").update({ reactions: r }).eq("wa_id", tm.wa_id);
    }
    return Response.json({ ok: true });
  }

  const text = String(fd.get("text") ?? "").trim().slice(0, 4000);
  const file = fd.get("file");
  let media: { media_path: string; media_mime: string; media_name: string } | null = null;
  if (file && typeof file === "object" && "arrayBuffer" in file && file.size > 0) {
    if (file.size > MEDIA_MAX) return Response.json({ ok: false, error: "Dosya çok büyük (en fazla 16 MB)." });
    const mime = file.type || "application/octet-stream";
    const path = `out/${randomUUID()}.${extOf(mime, file.name)}`;
    const { error } = await db.storage.from("wa-media").upload(path, Buffer.from(await file.arrayBuffer()), { contentType: mime });
    if (error) return Response.json({ ok: false, error: "Dosya yüklenemedi." });
    media = { media_path: path, media_mime: mime, media_name: (file.name || "dosya").slice(0, 200) };
  }
  if (!text && !media) return Response.json({ ok: false, error: "Mesaj boş." });
  // Mikrofonla kaydedilen ses: WhatsApp'ta "sesli mesaj" (ptt) olarak gider
  const ptt = fd.get("ptt") === "1" && !!media?.media_mime.startsWith("audio/");
  const { error } = await db.from("wa_outbox").insert({ ...base, kind: "manual", body: ptt ? "" : text, ...(media ?? {}), quoted_wa_id: target || null, ptt });
  if (error) return Response.json({ ok: false, error: error.message });
  await db.from("wa_chat_reads").upsert({ phone: to, read_at: new Date().toISOString() }, { onConflict: "phone" });
  return Response.json({ ok: true });
}
