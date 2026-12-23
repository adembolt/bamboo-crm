import type { NextRequest } from "next/server";
import { bridgeDb, extOf, MEDIA_MAX } from "@/lib/wa-bridge-auth";

/* Köprü ↔ CRM medya aktarımı.
   POST ?wa_id=&mime=&name=  gövde: dosya baytları → gelen/giden mesajın medyası kaydedilir
   GET  ?path=out/…          → CRM'den gönderilecek dosyayı köprü indirir */

const json = (b: unknown, status = 200) => Response.json(b, { status });

export async function POST(req: NextRequest) {
  const db = await bridgeDb(req);
  if (!db) return json({ error: "unauthorized" }, 401);
  const sp = req.nextUrl.searchParams;
  const waId = (sp.get("wa_id") ?? "").slice(0, 128), mime = (sp.get("mime") ?? "application/octet-stream").slice(0, 100), name = sp.get("name")?.slice(0, 200) ?? null;
  if (!waId) return json({ error: "bad_request" }, 400);
  if (Number(req.headers.get("content-length") ?? 0) > MEDIA_MAX) return json({ error: "too_large" }, 413);
  const { data: row } = await db.from("wa_messages").select("id, phone, media_path").eq("wa_id", waId).maybeSingle();
  if (!row) return json({ error: "not_found" }, 404);
  if (row.media_path) return json({ ok: true, skipped: true });
  const buf = Buffer.from(await req.arrayBuffer());
  if (!buf.length || buf.length > MEDIA_MAX) return json({ error: "too_large" }, 413);
  const path = `in/${row.phone.replace(/\D/g, "")}/${waId}.${extOf(mime, name)}`;
  const { error } = await db.storage.from("wa-media").upload(path, buf, { contentType: mime, upsert: true });
  if (error) return json({ error: "storage" }, 500);
  await db.from("wa_messages").update({ media_path: path, media_mime: mime, media_name: name }).eq("id", row.id);
  return json({ ok: true });
}

export async function GET(req: NextRequest) {
  const db = await bridgeDb(req);
  if (!db) return json({ error: "unauthorized" }, 401);
  const path = req.nextUrl.searchParams.get("path") ?? "";
  if (!/^out\/[A-Za-z0-9._-]{1,200}$/.test(path)) return json({ error: "bad_request" }, 400);
  const { data, error } = await db.storage.from("wa-media").download(path);
  if (error || !data) return json({ error: "not_found" }, 404);
  return new Response(data, { headers: { "Content-Type": data.type || "application/octet-stream" } });
}
