// Matching for the standard categories (legal, engineering, medical, ...;
// see validation/standard.ts). Same shape as ./maintenance-engine.ts: the
// subcategory decides whether there's a match at all; then place (or work
// that can be done online), how soon, and experience.

import { placeScore } from "./place";
import type { CriterionResult } from "./maintenance-engine";

export type StandardUrgency = "urgent" | "this_week" | "flexible";

export interface StandardSeekerMatchInput {
  governorateId: string | null;
  districtId?: string | null;
  subcategories: string[];
  urgency: StandardUrgency;
  remoteOk: boolean;
}

export interface StandardProviderMatchInput {
  governorateId: string | null;
  districtId?: string | null;
  coverDistrictIds?: string[];
  subcategories: string[];
  worksRemotely: boolean;
  takesUrgentJobs: boolean;
  yearsExperience: number;
}

export const STANDARD_CRITERIA_WEIGHTS = {
  service: 0.45,
  location: 0.25,
  availability: 0.15,
  experience: 0.15,
} as const;

export type StandardCriterion = keyof typeof STANDARD_CRITERIA_WEIGHTS;

export interface StandardMatchResult {
  score: number;
  breakdown: Record<StandardCriterion, CriterionResult>;
}

const FULL_EXPERIENCE_YEARS = 8;

export function computeStandardMatchScore(seeker: StandardSeekerMatchInput, provider: StandardProviderMatchInput): StandardMatchResult {
  const have = new Set(provider.subcategories);
  const raw: Record<StandardCriterion, number> = {
    service: seeker.subcategories.length === 0 ? 0 : seeker.subcategories.filter((s) => have.has(s)).length / seeker.subcategories.length,
    // Work that can be done online doesn't need them nearby.
    location: seeker.remoteOk && provider.worksRemotely ? 1 : placeScore(seeker, provider),
    availability: seeker.urgency === "urgent" ? (provider.takesUrgentJobs ? 1 : 0) : 1,
    experience: Math.min(1, Math.max(0, provider.yearsExperience) / FULL_EXPERIENCE_YEARS),
  };

  const breakdown = {} as Record<StandardCriterion, CriterionResult>;
  let score = 0;
  for (const key of Object.keys(STANDARD_CRITERIA_WEIGHTS) as StandardCriterion[]) {
    const weighted = raw[key] * STANDARD_CRITERIA_WEIGHTS[key];
    score += weighted;
    breakdown[key] = { raw: raw[key], weighted, met: raw[key] >= 0.75 };
  }
  // A lawyer is no match for a request for an accountant, however close.
  if (raw.service === 0) score = 0;
  return { score: Math.round(score * 10000) / 100, breakdown };
}
