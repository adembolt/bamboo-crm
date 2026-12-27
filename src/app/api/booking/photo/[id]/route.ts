import { createAdminClient } from "@/lib/supabase/server";

/** Online randevu sayfasındaki uzman fotoğrafı. Depo (storage) internete kapalı olduğu için görsel buradan verilir. */
export async function GET(_req: Request, ctx: RouteContext<"/api/booking/photo/[id]">) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response(null, { status: 404 });
  const db = createAdminClient();
  const { data: s } = await db.from("staff").select("photo_url").eq("id", id).eq("is_active", true).eq("online_bookable", true).maybeSingle();
  const path = s?.photo_url?.split("/staff-photos/")[1];
  if (!path) return new Response(null, { status: 404 });
  const { data } = await db.storage.from("staff-photos").download(decodeURIComponent(path));
  if (!data) return new Response(null, { status: 404 });
  return new Response(await data.arrayBuffer(), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400" } });
}
