// Past days show the waste and the new engineers from the day each started, instead of a flat past and a jump at
// today. The totals are booked figures and never move.
import { afterAll, beforeAll, expect, test } from "vitest";
import { forecast, initialState, setAdvancedView, TODAY } from "@/engine";

beforeAll(() => setAdvancedView(false));
afterAll(() => setAdvancedView(true));

const daily = () => {
  const f = forecast(initialState("C"), "pe");
  const cum = f.series.map((p) => p.actual ?? p.p50 ?? 0);
  return { f, day: cum.map((c, i) => c - (i ? cum[i - 1] : 0)) };
};

test("the totals are unchanged", () => {
  const { f } = daily();
  expect(Math.round(f.p50 / 100) * 100).toBe(56_900);
  expect(Math.round(f.actualToDate)).toBe(23_482);
});

test("spend rises from day 9 instead of jumping at today", () => {
  const { day } = daily();
  // Same weekday, before and after the new engineers (day 9) and the waste (days 12, 14, 17) started.
  expect(day[TODAY - 1]).toBeGreaterThan(day[TODAY - 1 - 14] * 1.4);
  // Today to tomorrow is a step, not a doubling.
  expect(day[TODAY] / day[TODAY - 1]).toBeLessThan(1.5);
  expect(Math.min(...day)).toBeGreaterThan(0);
});

test("funded at the forecast, no day of the line is over the budget (no red last day)", () => {
  const s = { ...initialState("C"), appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"], budgetRevisions: { pe: 46_100 } };
  const f = forecast(s, "pe");
  expect(f.p50).toBe(46_100);
  for (const p of f.series) expect(p.actual ?? p.p50 ?? 0).toBeLessThanOrEqual(f.pool);
  expect(f.series[29].p50).toBe(f.p50);
});
