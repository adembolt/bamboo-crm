import { requireSession } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";

/* CRM WhatsApp sayfası: bir mesajın fotoğrafı/videosu/sesi/belgesi (yalnız sahip, yönetici, resepsiyon).
   Safari (ve iMac'teki Safari web uygulaması) video/ses için "Range" ile parça parça ister;
   206 Partial Content cevabı verilmezse video hiç açılmaz. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { profile } = await requireSession();
  if (!profile || !["owner", "manager", "reception"].includes(profile.role)) return new Response("forbidden", { status: 403 });
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("bad", { status: 400 });
  const db = createAdminClient();
  const { data: m } = await db.from("wa_messages").select("media_path, media_mime, media_name").eq("id", id).maybeSingle();
  if (!m?.media_path) return new Response("not found", { status: 404 });
  const { data } = await db.storage.from("wa-media").download(m.media_path);
  if (!data) return new Response("not found", { status: 404 });
  const buf = new Uint8Array(await data.arrayBuffer());
  const size = buf.byteLength;
  const name = (m.media_name ?? m.media_path.split("/").pop() ?? "dosya").replace(/[^\w.\- ]/g, "_");
  const mime = m.media_mime || data.type || "application/octet-stream";
  // Yalnız fotoğraf/video/ses/PDF sayfada açılır; diğer her şey indirilir (müşteriden gelen HTML vb. çalışmasın)
  const inline = /^(image\/(jpeg|png|webp|gif)|video\/|audio\/|application\/pdf$)/.test(mime);
  const headers: Record<string, string> = {
    "Content-Type": inline ? mime.split(";")[0] : "application/octet-stream",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'",
    "Cache-Control": "private, max-age=86400",
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${name}"`,
    "Accept-Ranges": "bytes",
  };

  const range = req.headers.get("range");
  const mr = range?.match(/^bytes=(\d*)-(\d*)$/);
  if (mr && (mr[1] || mr[2])) {
    let start: number, end: number;
    if (mr[1]) { start = Number(mr[1]); end = mr[2] ? Math.min(Number(mr[2]), size - 1) : size - 1; }
    else { start = Math.max(0, size - Number(mr[2])); end = size - 1; } // "bytes=-500": son 500 bayt
    if (!(start <= end) || start >= size) {
      return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${size}` } });
    }
    return new Response(buf.slice(start, end + 1), { status: 206, headers: {
      ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1),
    } });
  }
  return new Response(buf, { headers: { ...headers, "Content-Length": String(size) } });
}
