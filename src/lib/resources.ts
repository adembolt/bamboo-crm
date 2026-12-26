import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

type Pick =
  | { ok: true; resourceId: string | null }
  | { ok: false; resourceId: string; names: string; busy: string };

/* Kabin / oda (kaynak) kontrolü: hizmete oda atanmışsa randevu o odalardan boş olanına yazılır.
   Hepsi doluysa ok:false döner; çağıran "yine de kaydet" (force) derse ilk odaya yazılır ve
   takvimde "Oda çakışması" uyarısı görünür. Oda atanmamış hizmette kontrol yok. */
export async function pickResource(db: SupabaseClient<Database>, serviceId: string | null, startsAt: string, endsAt: string, excludeItemId?: string | null, prefer?: string | null, excludeVisitId?: string | null): Promise<Pick> {
  if (!serviceId) return { ok: true, resourceId: null };
  const { data: links } = await db.from("service_resources").select("resource_id, resource:resources(id, name, capacity, is_active, sort_order)").eq("service_id", serviceId);
  const res = ((links ?? []) as unknown as { resource: { id: string; name: string; capacity: number; is_active: boolean; sort_order: number } | null }[])
    .map((l) => l.resource).filter((r): r is NonNullable<typeof r> => !!r && r.is_active).sort((a, b) => a.sort_order - b.sort_order);
  if (!res.length) return { ok: true, resourceId: null };
  let q = db.from("visit_items")
    .select("id, resource_id, starts_at, ends_at, service_name, visit:visits!inner(id, customer:customers(first_name, last_name))")
    .in("resource_id", res.map((r) => r.id)).lt("starts_at", endsAt).gt("ends_at", startsAt).not("status", "in", "(cancelled,no_show)");
  if (excludeItemId) q = q.neq("id", excludeItemId);
  if (excludeVisitId) q = q.neq("visit_id", excludeVisitId);
  const { data } = await q;
  const busy = (data ?? []) as unknown as { resource_id: string; starts_at: string; ends_at: string; service_name: string; visit: { customer: { first_name: string; last_name: string | null } | null } }[];
  const used = new Map<string, number>();
  for (const b of busy) used.set(b.resource_id, (used.get(b.resource_id) ?? 0) + 1);
  const order = prefer ? [...res.filter((r) => r.id === prefer), ...res.filter((r) => r.id !== prefer)] : res;
  const free = order.find((r) => (used.get(r.id) ?? 0) < Math.max(1, r.capacity));
  if (free) return { ok: true, resourceId: free.id };
  const hm = (iso: string) => new Date(iso).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
  const who = busy.slice(0, 3).map((b) => {
    const c = b.visit?.customer;
    return `${c ? `${c.first_name} ${c.last_name ?? ""}`.trim() : b.service_name} ${hm(b.starts_at)}–${hm(b.ends_at)}`;
  }).join(", ");
  return { ok: false, resourceId: order[0].id, names: res.map((r) => r.name).join(" / "), busy: who };
}

/** Kullanıcıya gösterilecek uyarı metni (çağıran "Yine de kaydet" sorar) */
export function roomConflictText(t: (s: string, v?: Record<string, string | number>) => string, p: { names: string; busy: string }, time?: string) {
  return t("{time}Bu saatte {room} dolu: {busy}.", { time: time ? `${time} — ` : "", room: p.names, busy: p.busy });
}
