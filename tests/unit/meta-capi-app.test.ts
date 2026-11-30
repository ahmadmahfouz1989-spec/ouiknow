import { beforeEach, describe, expect, it, vi } from "vitest";

// reportMetaEvent for a request from the iOS/Android app: no Conversions
// API, only the sign-up and finished-profile events left for the app's SDK.
const state = vi.hoisted(() => ({ ua: "", set: [] as [string, string][], after: 0 }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "user-agent": state.ua }),
  cookies: async () => ({ get: () => undefined, set: (name: string, value: string) => state.set.push([name, value]) }),
}));
vi.mock("next/server", () => ({ after: () => void state.after++ }));

const { reportMetaEvent, readQueue } = await import("@/lib/meta-capi");
const { APP_USER_AGENT_MARKER } = await import("@/lib/app-user-agent");

describe("reportMetaEvent from the app", () => {
  beforeEach(() => {
    state.ua = `Mozilla/5.0 (iPhone) ${APP_USER_AGENT_MARKER}`;
    state.set = [];
    state.after = 0;
    vi.stubEnv("META_CAPI_TOKEN", "token");
    vi.stubEnv("NODE_ENV", "production");
  });

  it("queues sign-ups and finished profiles for the SDK, without the Conversions API", async () => {
    await reportMetaEvent("CompleteRegistration", { params: { content_name: "apple" } });
    await reportMetaEvent("ProfileCompleted", { pixel: false });
    expect(state.after).toBe(0);
    expect(state.set).toHaveLength(2);
    const [, last] = state.set[1]!;
    expect(readQueue(last).map((e) => e.n)).toEqual(["ProfileCompleted"]);
    expect(readQueue(state.set[0]![1])[0]).toMatchObject({ n: "CompleteRegistration", p: { content_name: "apple" } });
  });

  it("skips everything else", async () => {
    await reportMetaEvent("Contact");
    expect(state.set).toHaveLength(0);
    expect(state.after).toBe(0);
  });

  it("still sends the website's events to the Conversions API", async () => {
    state.ua = "Mozilla/5.0 (Macintosh)";
    await reportMetaEvent("Contact");
    expect(state.after).toBe(1);
  });
});
