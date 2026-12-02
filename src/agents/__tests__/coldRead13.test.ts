// Cold read 13: after a Decline, every answer and the brief count the declined waste as its own part of the ask, not as
// the new engineers' work; questions with no saved answer get a plain fallback; the step count matches the rows shown;
// a held rules card still offers a next step.
import { afterAll, beforeAll, expect, test } from "vitest";
import { budgetAskNote, draftCfoBrief, headline, initialState, setAdvancedView, type DemoState } from "@/engine";
import { freshSummary, offlinePlan } from "@/agents/offline";
import { stillOpen } from "@/agents/runAgent";
import { mergeSteps } from "@/components/ui";
import { chipsFor } from "@/state/chipRules";
import { useStore } from "@/state/store";

beforeAll(() => setAdvancedView(false));
afterAll(() => setAdvancedView(true));

const start = initialState("C");
const declined: DemoState = { ...start, declined: ["a-cache"] };
const fixed: DemoState = { ...declined, appliedFixes: ["a-connector", "a-subagents"] };
const q = (prompt: string, demo: DemoState, pinned: string[] = []) => offlinePlan({ agent: "chat", prompt, demo, group: "pe", pinned });

test("after declining the cache fix, \"Why are we over budget?\" names the declined waste and the parts add up", () => {
  const a = q("Why are we over budget?", declined).text;
  expect(a).toContain("$16,900 over");
  expect(a).toContain("$8,700 of fixable waste, $2,100 of waste you declined to fix and new work");
  expect(a).toContain("($6,100 once all the waste is fixed)");
});

test("the fix draft's answers leave out the declined fix", () => {
  const pinned = ["Draft waiting: policy_diff"];
  const why = q("Why these changes?", declined, pinned).text;
  expect(why).not.toMatch(/reuse|dev tools/);
  expect(why).toContain("$48,200");
  expect(q("Can I only approve part of it?", declined, pinned).text).not.toMatch(/reuse/);
  // A recorded Fix all run simulated all three fixes: replay leaves out the declined one, so its step shows $48,200 too.
  expect(stillOpen(declined, { tool: "simulate_policy", input: { group: "pe", apply_fixes: ["a-subagents", "a-cache", "a-connector"] } }))
    .toEqual({ group: "pe", apply_fixes: ["a-subagents", "a-connector"] });
  expect(stillOpen(start, { tool: "simulate_policy", input: { apply_fixes: ["a-cache"] } })).toEqual({ apply_fixes: ["a-cache"] });
});

test("the brief splits the ask: new work and the waste you declined", () => {
  const b = draftCfoBrief(fixed, "pe");
  expect(b.requested).toBe(8_200);
  expect(b.declinedWaste).toBe(2_100);
  expect(b.recommendation).toContain("$2,100 of waste you declined to fix");
  expect(freshSummary(fixed, "cfo_brief")).toBe("Here's the brief: $8,200, $6,100 for the 14 new engineers' work and $2,100 of waste you declined to fix.");
  expect(q("Why this amount?", fixed, ["Draft waiting: cfo_brief"]).text).toBe("It's the forecast once the other waste is fixed, $48,200, minus the $40,000 budget. That includes $2,100 of waste you declined to fix.");
  expect(headline(fixed, "pe")).toContain("$8,200 over budget: $6,100 from the 14 new engineers and $2,100 of waste you declined to fix.");
  expect(budgetAskNote(fixed)).toBe("$6,100 funds the 14 new engineers' work; $2,100 is waste you declined to fix.");
  // Nothing declined: the wording is unchanged.
  const plain: DemoState = { ...start, appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] };
  expect(freshSummary(plain, "cfo_brief")).toBe("Here's the brief: $6,100 to fund the 14 new engineers' work.");
  expect(budgetAskNote(plain)).toBe("$6,100 funds the 14 new engineers' work.");
});

test("a question with no saved answer gets the plain fallback, with no status sentence in front", () => {
  for (const p of ["How much do the new engineers cost this month?", "Can I undo a fix?"]) {
    expect(q(p, start).text).toBe("I can't answer that offline. Offline replay covers the suggested questions; turn it off in the ⋯ menu to ask Claude anything.");
  }
});

test("the step count is the number of rows shown", () => {
  const steps = [{ phase: "Looked into it", summary: "a" }, { phase: "Looked into it", summary: "b" }, { phase: "Checked the result", summary: "c" }];
  expect(mergeSteps(steps)).toHaveLength(2);
});

test("funded first, every fix applied: while the rules question is open, a next step is still offered", () => {
  const st = () => useStore.getState();
  st().setScenario("C");
  st().reset();
  st().approveRevision("pe", 46_100);
  st().applyPolicy(["a-connector", "a-subagents", "a-cache"]);
  expect(st().messages.at(-1)!.rulesStatus).toBe("proposed");
  const chips = chipsFor({ demo: st().demo, group: st().group, messages: st().messages, auditCount: st().audit.length, forecastVisible: false });
  expect(chips.length).toBeGreaterThan(0);
});

test("common wordings of the caps and Finance questions reach their saved answers; off-topic still says so", () => {
  for (const p of ["Can we set a hard cap per person instead?", "Why not hard caps?", "Why not just cap each person?"])
    expect(q(p, start).text).toMatch(/^A monthly limit per person doesn't control spend/);
  for (const p of ["How do I explain this to my CFO?", "What do I tell finance?"])
    expect(q(p, start).text).toMatch(/^Use the budget owner brief: a short note asking the budget owner/);
  expect(q("Who is over their limit?", start).text).toMatch(/^18 people on Platform Engineering go over their monthly limit/);
  expect(q("What's the weather?", start).text).toMatch(/outside what I can help with/);
});
