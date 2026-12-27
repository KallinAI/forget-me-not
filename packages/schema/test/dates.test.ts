import { describe, expect, it } from "vitest";
import { addDays, isDay, localDay, momentOf } from "../src/dates.ts";

describe("localDay", () => {
  it("gives the date it was in that timezone", () => {
    const instant = new Date("2026-12-22T03:30:00.000Z");
    expect(localDay(instant, "America/Chicago")).toBe("2026-12-21");
    expect(localDay(instant, "UTC")).toBe("2026-12-22");
    expect(localDay(instant, "Asia/Tokyo")).toBe("2026-12-22");
    expect(localDay(new Date("2026-03-08T07:59:59.000Z"), "America/Chicago")).toBe("2026-03-08");
    expect(localDay(new Date("2026-01-01T00:30:00.000Z"), "America/Los_Angeles")).toBe("2025-12-31");
  });

  it("falls back to UTC for a timezone nobody recognizes", () => {
    expect(localDay(new Date("2026-12-22T03:30:00.000Z"), "Mars/Olympus")).toBe("2026-12-22");
    expect(localDay(new Date("2026-12-22T03:30:00.000Z"), "")).toBe("2026-12-22");
  });
});

describe("momentOf", () => {
  const at = (day: string, hour: number, timezone: string) => momentOf(day, hour, timezone).toISOString();

  it("gives the moment it is that hour there", () => {
    expect(at("2026-12-26", 21, "America/Chicago")).toBe("2026-12-27T03:00:00.000Z");
    expect(at("2026-12-26", 21, "UTC")).toBe("2026-12-26T21:00:00.000Z");
    expect(at("2026-12-27", 9, "Asia/Tokyo")).toBe("2026-12-27T00:00:00.000Z");
    expect(at("2027-01-01", 9, "Pacific/Auckland")).toBe("2026-12-31T20:00:00.000Z");
    expect(at("2026-12-26", 9, "Asia/Kolkata")).toBe("2026-12-26T03:30:00.000Z");
  });

  it("goes by the clocks of that day where they are changed", () => {
    expect(at("2026-03-07", 21, "America/Chicago")).toBe("2026-03-08T03:00:00.000Z");
    expect(at("2026-03-08", 1, "America/Chicago")).toBe("2026-03-08T07:00:00.000Z");
    expect(at("2026-03-08", 9, "America/Chicago")).toBe("2026-03-08T14:00:00.000Z");
    expect(at("2026-10-31", 21, "America/Chicago")).toBe("2026-11-01T02:00:00.000Z");
    expect(at("2026-11-01", 9, "America/Chicago")).toBe("2026-11-01T15:00:00.000Z");
    expect(at("2026-03-29", 9, "Europe/Berlin")).toBe("2026-03-29T07:00:00.000Z");
    expect(at("2026-10-25", 9, "Europe/Berlin")).toBe("2026-10-25T08:00:00.000Z");
  });

  it("falls back to UTC for a timezone nobody recognizes", () => {
    expect(at("2026-12-26", 21, "Mars/Olympus")).toBe("2026-12-26T21:00:00.000Z");
  });
});

describe("addDays", () => {
  it("crosses months, years and leap days", () => {
    expect(addDays("2026-12-21", 1)).toBe("2026-12-22");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
    expect(addDays("2026-12-21", 0)).toBe("2026-12-21");
  });
});

describe("isDay", () => {
  it("accepts only a full date that exists", () => {
    expect(isDay("2026-12-21")).toBe(true);
    expect(isDay("2026-12")).toBe(false);
    expect(isDay("2026")).toBe(false);
    expect(isDay("2026-02-30")).toBe(false);
    expect(isDay("yesterday")).toBe(false);
  });
});
