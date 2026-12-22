import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/database.types";
import { getT } from "@/lib/i18n/server";

export const getSession = cache(async () => {
  const supabase = await createClient();
  // getClaims: imzalı JWT yerelde doğrulanır → her sayfada Auth sunucusuna ayrıca gidilmez
  const { data } = await supabase.auth.getClaims();
  const c = data?.claims;
  if (!c?.sub) return null;
  const user = { id: c.sub, email: (c.email as string | undefined) ?? null };
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
  return { user, profile: (profile as Profile | null) ?? null, supabase };
});

export async function requireSession() {
  const s = await getSession();
  if (!s) redirect("/login");
  return s;
}

/** Randevu/kasa işlemleri: sahip, yönetici, resepsiyon — ve kendi kaydıyla sınırlı personel (rol "staff").
    Personel için veritabanı satır güvenliği (RLS) yalnız kendi randevularını, müşterilerini ve satışlarını açar;
    staffId dolu döner, işlemler buna göre ek kontrol yapar. */
export async function requireOps() {
  const s = await requireSession();
  const role = s.profile?.role;
  if (role === "staff" && s.profile?.staff_id) return { ...s, staffId: s.profile.staff_id as string };
  if (!role || !["owner", "manager", "reception"].includes(role)) {
    throw new Error((await getT())("Bu işlem için yetkiniz yok."));
  }
  return { ...s, staffId: null as string | null };
}

/** Personel girişinde açık sayfalar (geri kalanı takvime yönlenir) */
export function staffAllowedPath(path: string) {
  return path === "/panel/takvim" || path.startsWith("/panel/takvim/") || path === "/panel/musteriler"
    || /^\/panel\/musteriler\/[0-9a-f-]{36}$/.test(path) || path === "/panel/kazancim";
}

export async function requireManager() {
  const s = await requireSession();
  const role = s.profile?.role;
  if (!role || !["owner", "manager"].includes(role)) {
    throw new Error((await getT())("Bu işlem için yönetici yetkisi gerekir."));
  }
  return s;
}
