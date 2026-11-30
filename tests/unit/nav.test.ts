import { describe, expect, it } from "vitest";

import { isShipped, primaryNav, visibleNav } from "@/ui/nav";

describe("navigation (NAVIGATION-STRUCTURE section 2)", () => {
  it("renders nothing until a route is shipped", () => {
    expect(visibleNav(primaryNav, {})).toEqual([]);
  });

  it("keeps the documented order when routes ship", () => {
    const shipped = { "/dashboard": true, "/timer": true } as const;
    expect(visibleNav(primaryNav, shipped).map((item) => item.label)).toEqual(["Dashboard", "Timer"]);
  });

  it("never renders an item whose route is missing", () => {
    const labels = visibleNav(primaryNav, { "/notes": true }).map((item) => item.label);
    expect(labels).toEqual(["Notes"]);
  });

  it("ships the Dashboard and keeps the onboarding wizard out of the navigation (M13)", () => {
    expect(isShipped("/dashboard")).toBe(true);
    expect(isShipped("/onboarding")).toBe(true);
    expect(visibleNav(primaryNav)[0]?.label).toBe("Dashboard");
    expect(primaryNav.some((item) => item.href === "/onboarding")).toBe(false);
  });
});