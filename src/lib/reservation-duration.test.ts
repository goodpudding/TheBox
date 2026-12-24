import { describe, expect, it } from "vitest";
import {
  defaultDurationMinutes,
  durationProblem,
  parseDurationMinutes,
  splitMinutes,
} from "./reservation-duration";

describe("parseDurationMinutes", () => {
  it("adds hours and minutes", () => {
    expect(parseDurationMinutes("1", "45")).toBe(105);
    expect(parseDurationMinutes("2", "")).toBe(120);
    expect(parseDurationMinutes("", "20")).toBe(20);
    expect(parseDurationMinutes(" 3 ", "0")).toBe(180);
  });

  it("takes fractional hours", () => {
    expect(parseDurationMinutes("1.5", "")).toBe(90);
  });

  it("is null when nothing usable was typed", () => {
    expect(parseDurationMinutes("", "")).toBeNull();
    expect(parseDurationMinutes("abc", "")).toBeNull();
    expect(parseDurationMinutes("-1", "30")).toBeNull();
    expect(parseDurationMinutes("1", "2.5")).toBeNull();
  });
});

describe("durationProblem", () => {
  it("accepts a length that fits", () => {
    expect(durationProblem(105, 240, 7)).toBeNull();
    expect(durationProblem(240, 240, 7)).toBeNull();
  });

  it("asks for a length when none was given", () => {
    expect(durationProblem(null, 240, 7)).toMatch(/how long/i);
    expect(durationProblem(0, 240, 7)).toMatch(/how long/i);
  });

  it("names the machine limit when that is what is exceeded", () => {
    expect(durationProblem(500, 420, 7)).toMatch(/up to 7 hours/);
  });

  it("names the open time left when a booking or closing comes first", () => {
    expect(durationProblem(200, 150, 7)).toMatch(/2 hr 30 min/);
  });
});

describe("defaultDurationMinutes", () => {
  it("starts at an hour, or whatever is open if less", () => {
    expect(defaultDurationMinutes(240)).toBe(60);
    expect(defaultDurationMinutes(30)).toBe(30);
  });
});

describe("splitMinutes", () => {
  it("splits into hour and minute fields", () => {
    expect(splitMinutes(105)).toEqual({ hours: "1", minutes: "45" });
    expect(splitMinutes(60)).toEqual({ hours: "1", minutes: "0" });
    expect(splitMinutes(30)).toEqual({ hours: "0", minutes: "30" });
  });
});
