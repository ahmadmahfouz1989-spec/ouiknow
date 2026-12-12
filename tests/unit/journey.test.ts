import { describe, expect, it } from "vitest";
import { customerReach, funnels, inList, missingItems, providerReach, stageOf, tourSummary, whatsappNumber, type JourneyProfile, type JourneyRow } from "@/lib/journey";
import { whatsappTemplate } from "@/lib/journey-templates";

const NOW = Date.parse("2026-12-11T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString();

function person(over: Partial<JourneyRow> = {}): JourneyRow {
  return {
    id: "u1",
    name: "Rana Haddad",
    email: null,
    phone: "70123456",
    phone_verified: true,
    has_photo: true,
    photo_url: null,
    has_nationality: true,
    language: "ar",
    status: "active",
    created_at: daysAgo(10),
    last_seen_at: daysAgo(1),
    platform: "app",
    source: null,
    has_app: true,
    profiles: [],
    forms: [],
    sent: 0,
    last_message_at: null,
    received: 0,
    orders: 0,
    last_order_at: null,
    delivered: 0,
    viewed: 0,
    views: 0,
    views14: 0,
    followup: null,
    ...over,
  };
}

function profile(over: Partial<JourneyProfile> = {}): JourneyProfile {
  return {
    id: "p1",
    slug: "errands",
    name_en: "Delivery",
    name_ar: "توصيل",
    role: "provider",
    status: "draft",
    moderation: "pending",
    created_at: daysAgo(5),
    updated_at: daysAgo(5),
    has_photo: false,
    has_location: false,
    ...over,
  };
}

describe("where someone is", () => {
  it("no name or phone yet", () => {
    expect(stageOf(person({ name: null, phone: null }))).toBe("no_basics");
  });

  it("basics but nothing else", () => {
    expect(stageOf(person())).toBe("no_profile");
  });

  it("picked offer-a-service, never submitted", () => {
    expect(stageOf(person({ profiles: [profile()] }))).toBe("draft");
  });

  it("submitted and waiting", () => {
    expect(stageOf(person({ profiles: [profile({ status: "active", moderation: "pending" })] }))).toBe("in_review");
  });

  it("live without and with contact", () => {
    const live = profile({ status: "active", moderation: "approved" });
    expect(stageOf(person({ profiles: [live] }))).toBe("live_quiet");
    expect(stageOf(person({ profiles: [live], received: 2 }))).toBe("live_engaged");
    expect(stageOf(person({ profiles: [live], delivered: 1 }))).toBe("live_engaged");
  });

  it("customers: looking, then contacting", () => {
    expect(stageOf(person({ viewed: 3 }))).toBe("customer_browsing");
    expect(stageOf(person({ viewed: 3, sent: 1 }))).toBe("customer_engaged");
    expect(stageOf(person({ orders: 1 }))).toBe("customer_engaged");
  });

  it("says what's missing, including a form never opened", () => {
    expect(missingItems(person({ has_photo: false, profiles: [profile()] }))).toEqual(["photo", "formNeverOpened"]);
    expect(missingItems(person({ profiles: [profile()], forms: [{ slug: "errands", role: "provider", filled: 3, total: 9, updated_at: daysAgo(2) }] }))).toEqual([
      "formUnfinished",
    ]);
  });
});

describe("follow-up lists", () => {
  it("no profile only counts after two days", () => {
    expect(inList(person({ created_at: daysAgo(1) }), "no_profile", "me", NOW)).toBe(false);
    expect(inList(person({ created_at: daysAgo(3) }), "no_profile", "me", NOW)).toBe(true);
  });

  it("people marked not interested drop out of the to-contact lists", () => {
    const closed = person({ profiles: [profile()], followup: { status: "not_interested", assigned_to: null, note: null, remind_on: null, last_contacted_at: null } });
    expect(inList(closed, "draft", "me", NOW)).toBe(false);
  });

  it("away lists need a known last-seen date", () => {
    expect(inList(person({ last_seen_at: null }), "inactive_30", "me", NOW)).toBe(false);
    expect(inList(person({ last_seen_at: daysAgo(20) }), "inactive_14", "me", NOW)).toBe(true);
    expect(inList(person({ last_seen_at: daysAgo(40) }), "inactive_30", "me", NOW)).toBe(true);
  });

  it("due follow-ups and mine", () => {
    const f = { status: "contacted" as const, assigned_to: "me", note: null, remind_on: "2026-12-10", last_contacted_at: null };
    expect(inList(person({ followup: f }), "remind_due", "me", NOW)).toBe(true);
    expect(inList(person({ followup: f }), "mine", "me", NOW)).toBe(true);
    expect(inList(person({ followup: f }), "mine", "other", NOW)).toBe(false);
  });
});

describe("funnels", () => {
  it("count everyone at or past each step", () => {
    const rows = [
      person({ name: null, phone: null }),
      person({ profiles: [profile()] }),
      person({ profiles: [profile({ status: "active", moderation: "approved" })], received: 1 }),
      person({ viewed: 2, sent: 1 }),
    ];
    const f = funnels(rows, NOW);
    expect(f.provider.map((s) => s.count)).toEqual([4, 3, 2, 1, 1, 1, 1]);
    expect(f.customer.map((s) => s.count)).toEqual([4, 3, 1, 1, 1]);
    expect(providerReach(rows[1], NOW)).toBe(3);
    expect(customerReach(rows[0], NOW)).toBe(1);
  });
});

describe("WhatsApp", () => {
  it("adds Lebanon's code to local numbers", () => {
    expect(whatsappNumber("70 123 456")).toBe("96170123456");
    expect(whatsappNumber("03123456")).toBe("9613123456");
    expect(whatsappNumber("3123456")).toBe("9613123456");
    expect(whatsappNumber("+961 71 234 567")).toBe("96171234567");
    expect(whatsappNumber("0033612345678")).toBe("33612345678");
    expect(whatsappNumber("123")).toBeNull();
  });

  it("writes in the person's language with their first name", () => {
    const text = whatsappTemplate("draft", "ar", { name: "Rana Haddad", admin: "Ahmad", service: "توصيل", link: "https://oui-know.com/x" });
    expect(text).toContain("مرحبا Rana");
    expect(text).toContain("توصيل");
    expect(text.endsWith("https://oui-know.com/x")).toBe(true);
    expect(whatsappTemplate("no_profile", "en", { name: null, admin: "Ahmad", service: null, link: null }).startsWith("Hi,")).toBe(true);
  });
});

describe("guided tour summary", () => {
  it("counts each person once, by their latest tour event", () => {
    const at = daysAgo(1);
    const s = tourSummary([
      person(),
      person({ tour: { last: "tutorial_completed", step: null, at } }),
      person({ tour: { last: "tutorial_skipped", step: "3", at } }),
      person({ tour: { last: "tutorial_skipped", step: "3", at } }),
      person({ tour: { last: "tutorial_step_completed", step: "2", at } }),
    ]);
    expect(s).toEqual({ started: 4, completed: 1, inProgress: 1, skipped: 2, skippedAt: [0, 0, 2, 0, 0] });
  });
});
