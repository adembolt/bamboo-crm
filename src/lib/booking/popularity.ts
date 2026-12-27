import "server-only";
import { createAdminClient } from "@/lib/supabase/server";

/** Son 12 ayın randevu sayıları (hizmet → adet). Yalnız sıralama için kullanılır, sayılar müşteriye gönderilmez. 6 saat bellekte tutulur. */
let cache: { at: number; map: Record<string, number> } | null = null;

export async function servicePopularity(): Promise<Record<string, number>> {
  if (cache && Date.now() - cache.at < 6 * 3600_000) return cache.map;
  const db = createAdminClient();
  const since = new Date(Date.now() - 365 * 86400_000).toISOString();
  const map: Record<string, number> = {};
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await db.from("visit_items").select("service_id").gte("starts_at", since).neq("status", "cancelled").not("service_id", "is", null).order("id").range(from, from + 999);
    if (error) return cache?.map ?? {};
    for (const r of data ?? []) if (r.service_id) map[r.service_id] = (map[r.service_id] ?? 0) + 1;
    if ((data?.length ?? 0) < 1000) break;
  }
  cache = { at: Date.now(), map };
  return map;
}
