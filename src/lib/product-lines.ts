import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

type Line = { productId: string; qty: number; unitPrice: number; staffId: string | null };

/** Ürün satış kalemlerini satışa ekler ve stoktan düşer. Yetki kontrolü çağıranın işidir
    (kasa kapanışı: personel için randevunun kendisine ait olduğu doğrulandıktan sonra yönetici istemcisiyle). */
export async function insertProductLines(db: SupabaseClient<Database>, userId: string, saleId: string, lines: Line[]) {
  const valid = lines.filter((l) => l.productId && l.qty > 0);
  if (!valid.length) return;
  const { data: prods } = await db.from("products").select("id, name, cost_price, stock_qty").in("id", valid.map((l) => l.productId));
  await db.from("sale_items").insert(valid.map((l) => ({
    sale_id: saleId, kind: "product" as const, product_id: l.productId, unit_cost: prods?.find((p) => p.id === l.productId)?.cost_price ?? null,
    name: prods?.find((p) => p.id === l.productId)?.name ?? "Ürün", staff_id: l.staffId, qty: l.qty, unit_price: l.unitPrice, discount: 0,
    total: Math.round(l.qty * l.unitPrice * 100) / 100,
  })));
  for (const l of valid) {
    const { data: p } = await db.from("products").select("stock_qty").eq("id", l.productId).single();
    if (!p) continue;
    await db.from("stock_moves").insert({ product_id: l.productId, kind: "sale", qty: -l.qty, unit_cost: null, note: "Satış", sale_id: saleId, staff_id: l.staffId, created_by: userId });
    await db.from("products").update({ stock_qty: Math.round((Number(p.stock_qty) - l.qty) * 100) / 100, updated_at: new Date().toISOString() }).eq("id", l.productId);
  }
}
