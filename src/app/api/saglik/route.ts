import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createAdminClient } from "@/lib/supabase/server";

/* Sağlık kontrolü: dış izleme servisi 5 dakikada bir buraya bakar.
   Her şey yolundaysa 200 ve "BAMBOO_OK"; değilse 503 ve neyin bozuk olduğu (gizli bilgi içermez).
   Kontroller: veritabanı, WhatsApp köprüsü (bağlı ve son 3 dakikada sinyal vermiş), gece yedeği (son 27 saat). */
export const dynamic = "force-dynamic";

const BRIDGE_STALE_MS = 3 * 60_000;
const BACKUP_MAX_AGE_MS = 27 * 3600_000;

async function lastBackupOk(): Promise<number | null> {
  try {
    const log = await readFile(join(homedir(), "BambooCRM", "yedekler", "yedek.log"), "utf8");
    // satır örneği: "Wed Dec 23 03:00:01 +03 2026 OK 2.4M"
    const lines = log.trim().split("\n").filter((l) => / OK /.test(l) && !/iCloud/.test(l));
    const last = lines.at(-1);
    if (!last) return null;
    const m = last.match(/^(\w{3}) (\w{3}) +(\d+) (\d\d:\d\d:\d\d) ([+-]\d\d)(\d\d)? (\d{4})/);
    if (!m) return null;
    const t = Date.parse(`${m[2]} ${m[3]} ${m[7]} ${m[4]} GMT${m[5]}${m[6] ?? "00"}`);
    return Number.isNaN(t) ? null : t;
  } catch {
    return null;
  }
}

export async function GET() {
  const problems: string[] = [];
  const now = Date.now();
  try {
    const db = createAdminClient();
    const { data, error } = await db.from("wa_bridge").select("state, last_seen").eq("id", 1).maybeSingle();
    if (error || !data) problems.push("veritabani");
    else {
      const seen = data.last_seen ? Date.parse(data.last_seen) : 0;
      if (data.state !== "connected" || now - seen > BRIDGE_STALE_MS) problems.push("whatsapp");
    }
  } catch {
    problems.push("veritabani");
  }
  const backupAt = await lastBackupOk();
  if (!backupAt || now - backupAt > BACKUP_MAX_AGE_MS) problems.push("yedek");

  const body = problems.length ? `BAMBOO_SORUN: ${problems.join(", ")}` : "BAMBOO_OK";
  return new Response(body + "\n", {
    status: problems.length ? 503 : 200,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
