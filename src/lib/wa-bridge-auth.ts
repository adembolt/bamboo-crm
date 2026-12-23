import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/server";

const TOKEN_RE = /^[A-Za-z0-9_-]{32,128}$/;

/** Köprü isteğini kurulum koduyla doğrular; geçerliyse yönetici istemcisini döner */
export async function bridgeDb(req: Request) {
  const token = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(\S+)$/i)?.[1] ?? "";
  if (!TOKEN_RE.test(token)) return null;
  const db = createAdminClient();
  const { data } = await db.from("wa_bridge").select("token_hash").eq("id", 1).maybeSingle();
  const h = data?.token_hash;
  if (!h) return null;
  const x = Buffer.from(createHash("sha256").update(token).digest("hex"), "hex"), y = Buffer.from(h, "hex");
  return x.length === 32 && y.length === 32 && timingSafeEqual(x, y) ? db : null;
}

export const MEDIA_MAX = 16 * 1024 * 1024;
export const extOf = (mime: string, name?: string | null) => {
  const fromName = name?.match(/\.([A-Za-z0-9]{1,8})$/)?.[1];
  if (fromName) return fromName.toLowerCase();
  const m: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "video/mp4": "mp4", "audio/ogg": "ogg", "audio/mpeg": "mp3", "audio/mp4": "m4a", "application/pdf": "pdf" };
  return m[mime.split(";")[0]] ?? "bin";
};
