import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { flexPrice, PRICE_RULE_COLUMNS, type PriceRule, type PriceCtx } from "@/lib/flex-price";

/** Sunucuda esnek fiyat: kuralları okuyup taban fiyata uygular. Kural okunamazsa taban fiyat döner. */
export async function serverFlexPrice(db: SupabaseClient<Database>, base: number, ctx: PriceCtx): Promise<number> {
  const { data } = await db.from("price_rules").select(PRICE_RULE_COLUMNS).eq("is_active", true);
  return flexPrice(base, (data ?? []) as unknown as PriceRule[], ctx).price;
}
