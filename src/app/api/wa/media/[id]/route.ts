import { requireSession } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";

/* CRM WhatsApp sayfası: bir mesajın fotoğrafı/videosu/sesi/belgesi (yalnız sahip, yönetici, resepsiyon) */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { profile } = await requireSession();
  if (!profile || !["owner", "manager", "reception"].includes(profile.role)) return new Response("forbidden", { status: 403 });
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("bad", { status: 400 });
  const db = createAdminClient();
  const { data: m } = await db.from("wa_messages").select("media_path, media_mime, media_name").eq("id", id).maybeSingle();
  if (!m?.media_path) return new Response("not found", { status: 404 });
  const { data } = await db.storage.from("wa-media").download(m.media_path);
  if (!data) return new Response("not found", { status: 404 });
  const name = (m.media_name ?? m.media_path.split("/").pop() ?? "dosya").replace(/[^\w.\- ]/g, "_");
  const mime = m.media_mime || data.type || "application/octet-stream";
  // Yalnız fotoğraf/video/ses/PDF sayfada açılır; diğer her şey indirilir (müşteriden gelen HTML vb. çalışmasın)
  const inline = /^(image\/(jpeg|png|webp|gif)|video\/|audio\/|application\/pdf$)/.test(mime);
  return new Response(data, { headers: {
    "Content-Type": inline ? mime : "application/octet-stream",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'",
    "Cache-Control": "private, max-age=86400",
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${name}"`,
  } });
}
