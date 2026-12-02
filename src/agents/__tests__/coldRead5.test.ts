// Fifth cold read: the ask holds after a fix is handed off, and all-teams answers say which team a figure is for.
import { expect, test } from "vitest";
import { initialState, newWorkAsk } from "@/engine";
import { scoped } from "@/agents/runAgent";

test("the ask for new work doesn't change when the cache fix is sent to its owner", () => {
  const s = initialState("C");
  const before = newWorkAsk(s);
  const after = newWorkAsk({ ...s, appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] });
  expect(after).toBe(before);
});

test("in the all-teams view, the one team over budget is named as such", () => {
  const demo = initialState("C");
  expect(scoped({ demo, group: "all" }, "Platform Engineering is now forecast at $48,200.")).toBe("Platform Engineering, the team over budget, is now forecast at $48,200.");
  expect(scoped({ demo, group: "pe" }, "Platform Engineering is forecast at $48,200.")).toBe("Platform Engineering is forecast at $48,200.");
});

test("a draft that only hands a fix to its owner folds to a line that says what it saves", async () => {
  const { settledLine } = await import("@/components/Drafts");
  const line = settledLine({ kind: "policy_diff", rows: [{ driverId: "a-cache", savings: 2100 }] } as never);
  expect(line).toBe("Sent 1 to the dev tools team · saves $2,100");
});

test("after the fixes, the all-teams headline gives Platform Engineering's own figures and the exact ask", async () => {
  const { headline } = await import("@/engine");
  const s = { ...initialState("C"), appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] };
  const pe = headline(s, "pe");
  // The same request the budget owner brief makes: the $6,100 gap. The cache fix sent to its owner counts as saved.
  expect(pe).toBe("$6,100 over budget from the 14 new engineers. Ask the budget owner for $6,100.");
  expect(headline(s, "all")).toBe(`Platform Engineering: ${pe}`);
});


test("the first screen's ask is what the brief asks once the admin's fixes are in", async () => {
  const { headline, headlineNote, draftCfoBrief } = await import("@/engine");
  const start = initialState("C");
  const fixed = { ...start, appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] };
  const asked = draftCfoBrief(fixed, "pe").requested;
  expect(asked).toBe(6_100);
  expect(headline(start, "pe")).toBe("Fix $10,800 of waste, then ask for $6,100.");
  expect(headlineNote(start, "pe")).toBe("The rest is to fund the 14 new engineers' work this month. Instead of a hard stop at people's limits, Claude slows about 12% of runs until the new budget is approved.");
});

test("\"Why this amount?\" says where the $6,100 comes from instead of repeating the brief reply", async () => {
  const { offlinePlan } = await import("@/agents/offline");
  const demo = { ...initialState("C"), appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] };
  const text = offlinePlan({ agent: "chat", prompt: "Why this amount?", demo, group: "pe", pinned: ["Draft waiting: cfo_brief"] }).text;
  expect(text).toBe("It's what's still over budget once all the waste is fixed. The 14 new engineers' work is forecast at $6,500 this month, and the $40,000 budget covers little of it: their lower monthly limit caps each person; it doesn't set money aside. That takes Platform Engineering from $40,000 to $46,100.");
});

test("the Agents tab names waste as the cards do, shows what it adds by month end and the card's saving", async () => {
  const { agentsOf, driverEffects, recoveryOf } = await import("@/engine");
  const s = initialState("C");
  for (const e of driverEffects(s, "pe").filter((x) => x.driver.kind === "waste")) {
    const row = agentsOf(s, "pe").find((a) => a.id === e.driver.id)!;
    expect(row.label).toBe(e.driver.plain);
    expect(row.saves).toBe(recoveryOf(e.driver));
    // From today forward only (CALCS.md section 10).
    expect(row.landing).toBe(e.forward);
  }
});

test("the brief reply is one short line: the brief carries the detail", async () => {
  const { freshSummary } = await import("@/agents/offline");
  const demo = { ...initialState("C"), appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] };
  expect(freshSummary(demo, "cfo_brief")).toBe("Here's the brief: $6,100 to fund the 14 new engineers' work.");
});
