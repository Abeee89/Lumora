import { describe, expect, it } from "vitest";

import { clockText, countText } from "@/ui/format";

/**
 * The shared display formatters. `clockText` is the face of three timers (A-3, A-1's
 * guided session and the A-2 card), so the wrap past an hour is pinned here once.
 */
describe("clockText", () => {
  it("keeps minutes and seconds under an hour and adds hours above it", () => {
    expect(clockText(0)).toBe("0:00");
    expect(clockText(59.9)).toBe("0:59");
    expect(clockText(600)).toBe("10:00");
    expect(clockText(3599)).toBe("59:59");
    expect(clockText(3600)).toBe("1:00:00");
    expect(clockText(3750)).toBe("1:02:30");
    expect(clockText(45_296)).toBe("12:34:56");
  });

  it("never renders a negative or fractional face", () => {
    expect(clockText(-5)).toBe("0:00");
    expect(clockText(-0.4)).toBe("0:00");
  });
});

describe("countText", () => {
  it("switches the noun on the count", () => {
    expect(countText(1, "topic", "topics")).toBe("1 topic");
    expect(countText(0, "topic", "topics")).toBe("0 topics");
    expect(countText(3, "topic", "topics")).toBe("3 topics");
  });
});
