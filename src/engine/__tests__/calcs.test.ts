// Locks every figure written out in CALCS.md. If one of these fails, a change moved a figure: update CALCS.md (and
// check it again) before changing the expected value here.
import { describe, expect, test } from "vitest";
import {
  agentsOf, budgetAsk, draftCfoBrief, forecast, initialState, kpis, memberProjections, newWorkAsk, pacing, recoveryOf,
  driverEffects, throttle, usersOf, type DemoState,
} from "@/engine";
import { inView } from "@/agents/viewScope";

const start = initialState("C");
// Fix all the waste: the admin applies two fixes and sends the cache fix to the dev tools team; all three count as saved.
const fixed: DemoState = { ...start, appliedFixes: ["a-connector", "a-subagents", "a-cache"], handedOff: ["a-cache"] };
const approved: DemoState = { ...fixed, budgetRevisions: { pe: 46_100 } };
const v = <T>(fn: () => T) => inView(false, fn);
const r100 = (x: number) => Math.round(x / 100) * 100;

describe("CALCS.md", () => {
  test("section 2: what each fix saves", () => v(() => {
    const saves = Object.fromEntries(driverEffects(start, "pe").filter((e) => e.driver.kind === "waste").map((e) => [e.driver.id, recoveryOf(e.driver)]));
    expect(saves).toEqual({ "a-connector": 4_100, "a-subagents": 4_600, "a-cache": 2_100 });
    expect(kpis(start, "pe").fixableWaste).toBe(10_800);
  }));

  test("section 3: forecast and high case by stage", () => v(() => {
    const rows = [start, fixed, approved].map((s) => { const f = forecast(s, "pe"); return [Math.round(f.p50), f.pool, r100(f.p90), f.status]; });
    expect(rows).toEqual([
      [56_900, 40_000, 60_700, "Over budget"],
      [46_100, 40_000, 49_000, "Over budget"],
      [46_100, 46_100, 49_000, "On budget"],
    ]);
  }));

  test("section 4: the ask", () => v(() => {
    expect(budgetAsk(start)).toBe(6_100);
    expect(newWorkAsk(start)).toBe(6_100);
    expect(kpis(fixed, "pe").waitingOnOwner).toBe(0);
    const b = draftCfoBrief(fixed, "pe");
    expect([b.requested, b.newBudget]).toEqual([6_100, 46_100]);
    expect(b.covers).toBe("It covers $6,100 of new work.");
    // The request's parts add up to it: waste still to fix is not one of them (round 42), a declined fix is.
    expect(draftCfoBrief(start, "pe").covers).toBe("It covers $6,100 of new work.");
    const declinedJira = draftCfoBrief({ ...start, declined: ["a-connector"] }, "pe");
    expect([declinedJira.requested, declinedJira.covers]).toEqual([10_200, "It covers $6,100 of new work and $4,100 of waste you declined to fix."]);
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
      ["Jira link stuck retrying", 4_200, 4_100],
      ["Background helper tasks on the most expensive model", 4_900, 4_600],
      ["Claude redoing work it used to reuse", 2_400, 2_100],
      ["Agent runs started by the 14 new engineers", 3_300, null],
    ]);
    // The helper tasks' row is only what Opus costs over Sonnet, and says so (round 36 read $4,900 -> $300 as the prices).
    expect(agentsOf(start, "pe").find((a) => a.id === "a-subagents")?.note).toBe("extra cost of Opus over Sonnet");
  }));

  test("section 7: pacing", () => v(() => {
    const row = (s: DemoState) => { const p = pacing(s, "pe"); return [p.split.cheaper, p.split.deferred, p.split.held, Math.round(p.teamShare * 100)]; };
    expect(row(start)).toEqual([1_159, 521, 223, 12]);
    expect(row(fixed)).toEqual([667, 311, 133, 10]);
    expect(row(approved)).toEqual([0, 0, 0, 0]);
  }));

  test("section 8: all teams", () => v(() => {
    expect([start, fixed, approved].map((s) => { const f = forecast(s, "all"); return [Math.round(f.p50), f.pool]; })).toEqual([
      [83_100, 70_000], [72_300, 70_000], [72_300, 76_100],
    ]);
  }));
});
