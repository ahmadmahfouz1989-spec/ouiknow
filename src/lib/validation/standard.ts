import { z } from "zod";
import { budgetSchema, rateSchema } from "@/lib/validation/rate";
import { areaFields, coverageFields } from "@/lib/validation/area";
import { nationality } from "@/lib/validation/profile";
import { URGENCIES } from "@/lib/validation/maintenance";

// The standard form, shared by every category in STANDARD_CATEGORY_SLUGS
// (legal, engineering, medical, ...): what makes them different is only
// their subcategories, which come from the database and are checked
// against it by /api/generic-profile. generic_profiles keeps full_name and
// location_id as columns; the rest is attributes jsonb.

const locationId = z
  .string({ message: "Choose your governorate" })
  .uuid("Choose your governorate");
const contactPhone = z
  .string()
  .min(6, "Enter a valid phone number")
  .max(20, "Enter a valid phone number")
  .optional();
const subcategoryCode = z
  .string()
  .regex(/^[a-z][a-z0-9_]{1,39}$/, "Pick from the list");

// Who offers it: one person, a company, or an organization (an
// institution, center, office or team). Companies and organizations go by
// their own name (lib/business-profile.ts).
export const STANDARD_PROVIDER_TYPES = [
  "individual",
  "company",
  "organization",
] as const;
export type StandardProviderType = (typeof STANDARD_PROVIDER_TYPES)[number];

export const standardProviderSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Enter the name")
    .max(80, "Name is too long"),
  contactPhone,
  locationId,
  locationDetail: z.string().trim().max(120, "That's too long").default(""),
  ...areaFields,
  ...coverageFields,
  providerType: z.enum(STANDARD_PROVIDER_TYPES, "Choose one"),
  nationality: nationality.optional(),
  subcategories: z.array(subcategoryCode).min(1, "Pick at least one").max(30),
  yearsExperience: z
    .number()
    .int()
    .min(0, "Enter your years of experience")
    .max(70),
  // Online / remote work (a website, a translation, a consultation by call).
  worksRemotely: z.boolean().default(false),
  takesUrgentJobs: z.boolean().default(false),
  shortIntro: z.string().trim().max(1000, "That's too long").optional(),
  rate: rateSchema,
});

export type StandardProviderInput = z.infer<typeof standardProviderSchema>;

export const standardSeekerSchema = z.object({
  fullName: z
    .string()
    .min(2, "Enter your full name")
    .max(80, "Name is too long"),
  contactPhone,
  locationId,
  locationDetail: z.string().trim().max(120, "That's too long").default(""),
  ...areaFields,
  subcategories: z.array(subcategoryCode).min(1, "Pick what you need").max(10),
  jobDescription: z
    .string()
    .trim()
    .min(10, "Describe what you need in a few words")
    .max(1000, "That's too long"),
  // Can it be done online (no visit needed)?
  remoteOk: z.boolean().default(false),
  urgency: z.enum(URGENCIES, "Select how soon you need it"),
  budget: budgetSchema,
});

export type StandardSeekerInput = z.infer<typeof standardSeekerSchema>;
