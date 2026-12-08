import { describe, expect, it } from "vitest";
import { locationBody, mapLinks, orderCardBody, parseLocation, parseOrderCard } from "@/lib/chat-special";

describe("chat cards", () => {
  it("a shared location round-trips, rounded to about a metre", () => {
    const body = locationBody(33.884123456, 35.502119);
    expect(body).toBe("📍 https://maps.google.com/?q=33.88412,35.50212");
    expect(parseLocation(body)).toEqual({ lat: 33.88412, lng: 35.50212 });
  });

  it("ordinary text, or a link with more in it, isn't a location", () => {
    expect(parseLocation("33.88412,35.50212")).toBeNull();
    expect(parseLocation("meet me 📍 https://maps.google.com/?q=33.8,35.5")).toBeNull();
    expect(parseLocation("📍 https://maps.google.com/?q=33.8,35.5 call 03123456")).toBeNull();
    expect(parseLocation("📍 https://maps.google.com/?q=133.8,35.5")).toBeNull();
  });

  it("an order card carries its number and id", () => {
    const id = "0d5c3a8e-3c1b-4b7a-9a40-2f7e5b1c9d10";
    const body = orderCardBody("https://oui-know.com/", 42, id);
    expect(body).toBe(`🛵 #42 https://oui-know.com/orders/${id}`);
    expect(parseOrderCard(body)).toEqual({ number: 42, orderId: id });
    expect(parseOrderCard(`look at https://oui-know.com/orders/${id}`)).toBeNull();
  });

  it("map links point at the spot", () => {
    const links = mapLinks({ lat: 33.9, lng: 35.5 });
    expect(links.google).toContain("query=33.9,35.5");
    expect(links.waze).toContain("ll=33.9,35.5");
  });
});
