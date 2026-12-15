import { z } from "zod";

// A Store product, as admins edit it (Admin → Store).
const photo = z
  .string()
  .url()
  .max(500)
  .refine((u) => u.startsWith(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/`), "Upload the photo again");

// One color and/or size the product comes in, with its own stock (null: always available).
const variant = z.object({
  colorEn: z.string().trim().min(1).max(40).nullable(),
  colorAr: z.string().trim().max(40).nullable(),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable(),
  photoUrl: photo.nullable(),
  size: z.string().trim().min(1).max(20).nullable(),
  stock: z.number().int().min(0).max(1000000).nullable(),
});
export type VariantInput = z.infer<typeof variant>;

const optionKey = (v: Pick<VariantInput, "colorEn" | "size">) => `${v.colorEn ?? ""}|${v.size ?? ""}`;

export const productSchema = z
  .object({
    sectionId: z.string({ message: "Choose a section" }).uuid("Choose a section"),
    nameEn: z.string().trim().min(2, "Give it an English name").max(120),
    nameAr: z.string().trim().min(2, "Give it an Arabic name").max(120),
    descriptionEn: z.string().trim().max(2000).nullable().optional(),
    descriptionAr: z.string().trim().max(2000).nullable().optional(),
    priceUsd: z.number().min(0.01, "Enter a price").max(100000),
    compareAtUsd: z.number().min(0.01).max(100000).nullable().optional(),
    photoUrls: z.array(photo).max(8).default([]),
    stock: z.number().int().min(0).max(1000000).nullable(),
    status: z.enum(["draft", "live", "hidden"]),
    sortOrder: z.number().int().min(0).max(100000).default(0),
    bestSeller: z.boolean().default(false),
    variants: z.array(variant).max(200).default([]),
  })
  .refine((p) => p.variants.every((v) => v.colorEn || v.size), { message: "Each option needs a color or a size", path: ["variants"] })
  .refine((p) => new Set(p.variants.map(optionKey)).size === p.variants.length, { message: "The same color and size is there twice", path: ["variants"] })
  .refine((p) => p.status !== "live" || p.photoUrls.length > 0, { message: "Add a photo before putting it live", path: ["photoUrls"] });

export type ProductInput = z.infer<typeof productSchema>;

export function productRow(p: ProductInput) {
  return {
    section_id: p.sectionId,
    name_en: p.nameEn,
    name_ar: p.nameAr,
    description_en: p.descriptionEn || null,
    description_ar: p.descriptionAr || null,
    price_usd: p.priceUsd,
    compare_at_usd: p.compareAtUsd && p.compareAtUsd > p.priceUsd ? p.compareAtUsd : null,
    photo_urls: p.photoUrls,
    stock: p.stock,
    status: p.status,
    sort_order: p.sortOrder,
    best_seller: p.bestSeller,
  };
}

type Db = ReturnType<typeof import("@/lib/supabase/admin").createAdminClient>;

/**
 * Makes a product's options what the admin saved: an option already there
 * (same color and size) keeps its id, so past orders still point to it.
 */
export async function saveVariants(db: Db, productId: string, variants: VariantInput[]): Promise<string | null> {
  const { data: existing, error: readError } = await db.from("store_variants").select("id, color_en, size").eq("product_id", productId);
  if (readError) return readError.message;
  const byKey = new Map((existing ?? []).map((v) => [optionKey({ colorEn: v.color_en, size: v.size }), v.id]));
  const keep = new Set<string>();
  for (const [i, v] of variants.entries()) {
    const row = {
      product_id: productId,
      color_en: v.colorEn || null,
      color_ar: v.colorEn ? v.colorAr || null : null,
      color_hex: v.colorEn ? v.colorHex : null,
      photo_url: v.colorEn ? v.photoUrl : null,
      size: v.size || null,
      stock: v.stock,
      sort_order: i,
    };
    const id = byKey.get(optionKey(v));
    const { error } = id ? await db.from("store_variants").update(row).eq("id", id) : await db.from("store_variants").insert(row);
    if (error) return error.message;
    if (id) keep.add(id);
  }
  const gone = (existing ?? []).filter((v) => !keep.has(v.id)).map((v) => v.id);
  if (gone.length) {
    const { error } = await db.from("store_variants").delete().in("id", gone);
    if (error) return error.message;
  }
  return null;
}
