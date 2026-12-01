import { z } from "zod";

// A Store product, as admins edit it (Admin → Store).
const photo = z
  .string()
  .url()
  .max(500)
  .refine((u) => u.startsWith(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/`), "Upload the photo again");

export const productSchema = z
  .object({
    sectionId: z.string().uuid().nullable(),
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
  })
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
  };
}
