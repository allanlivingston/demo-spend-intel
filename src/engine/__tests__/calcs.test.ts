// Locks every figure written out in CALCS.md. If one of these fails, a change moved a figure: update CALCS.md (and
// check it again) before changing the expected value here.
import { describe, expect, test } from "vitest";
import {
  agentsOf, budgetAsk, draftCfoBrief, forecast, initialState, kpis, memberProjections, newWorkAsk, pacing, recoveryOf,
  driverEffects, throttle, usersOf, type DemoState,
} from "@/engine";
import { inView } from "@/agents/viewScope";

const start = initialState("C");
const fixed: DemoState = { ...start, appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] };
const approved: DemoState = { ...fixed, budgetRevisions: { pe: 48_200 } };
const shipped: DemoState = { ...approved, appliedFixes: [...approved.appliedFixes, "a-cache"] };
const v = <T>(fn: () => T) => inView(false, fn);
const r100 = (x: number) => Math.round(x / 100) * 100;

describe("CALCS.md", () => {
  test("section 2: what each fix saves", () => v(() => {
    const saves = Object.fromEntries(driverEffects(start, "pe").filter((e) => e.driver.kind === "waste").map((e) => [e.driver.id, recoveryOf(e.driver)]));
    expect(saves).toEqual({ "a-connector": 4_100, "a-subagents": 4_600, "a-cache": 2_100 });
    expect(kpis(start, "pe").fixableWaste).toBe(10_800);
  }));

  test("section 3: forecast and high case by stage", () => v(() => {
    const rows = [start, fixed, approved, shipped].map((s) => { const f = forecast(s, "pe"); return [Math.round(f.p50), f.pool, r100(f.p90), f.status]; });
    expect(rows).toEqual([
      [56_900, 40_000, 60_700, "Over budget"],
      [48_200, 40_000, 51_100, "Over budget"],
      [48_200, 48_200, 51_100, "On track"],
      [46_100, 48_200, 49_000, "On track"],
    ]);
  }));

  test("section 4: the ask and its two parts", () => v(() => {
    expect(budgetAsk(start)).toBe(8_200);
    expect(newWorkAsk(start)).toBe(6_100);
    expect(kpis(fixed, "pe").waitingOnOwner).toBe(2_100);
    const b = draftCfoBrief(fixed, "pe");
    expect([b.requested, b.newBudget]).toEqual([8_200, 48_200]);
    expect(b.covers).toBe("It covers $6,100 of new work and $2,100 until the dev tools team ships their fix.");
  }));

  test("section 5: people over their monthly limit and work at risk", () => v(() => {
    const row = (s: DemoState) => { const t = throttle(s, "pe"); return [t.blockedMonth, t.newHiresCutOff, t.newHiresCutOffBy, t.value]; };
    expect(row(start)).toEqual([18, 9, 18, 3_506]);
    expect(row(fixed)).toEqual([9, 9, 18, 3_400]);
    expect(row(approved)).toEqual([0, 0, null, 0]);
    const newOnes = memberProjections(start, "pe").filter((m) => m.cohort === "new");
    expect(newOnes.reduce((a, m) => a + m.total, 0)).toBeCloseTo(6_500, 6);
    expect(newOnes.every((m) => m.limit === 250)).toBe(true);
  }));

  test("section 6: Users and Agents", () => v(() => {
    expect(usersOf(start, "pe").reduce((a, u) => a + u.landing, 0)).toBe(40_268);
    expect(agentsOf(start, "pe").map((a) => [a.label, a.landing, a.saves ?? null])).toEqual([
      ["Scheduled runs and service accounts", 11_700, null],
      ["Jira link stuck retrying", 4_100, 4_100],
      ["Background helper tasks on the most expensive model", 4_800, 4_600],
      ["Claude redoing work it used to reuse", 2_300, 2_100],
      ["Agent runs: 14 new engineers starting on the payments refactor", 3_300, null],
    ]);
  }));

  test("section 7: pacing", () => v(() => {
    const row = (s: DemoState) => { const p = pacing(s, "pe"); return [p.split.cheaper, p.split.deferred, p.split.held, Math.round(p.teamShare * 100)]; };
    expect(row(start)).toEqual([1_159, 521, 223, 9]);
    expect(row(fixed)).toEqual([726, 339, 145, 7]);
    expect(row(approved)).toEqual([0, 0, 0, 0]);
  }));

  test("section 8: all teams", () => v(() => {
    expect([start, fixed, approved, shipped].map((s) => { const f = forecast(s, "all"); return [Math.round(f.p50), f.pool]; })).toEqual([
      [83_100, 70_000], [74_400, 70_000], [74_400, 78_200], [72_300, 78_200],
    ]);
  }));
});
