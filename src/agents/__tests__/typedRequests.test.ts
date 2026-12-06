// Typed instructions. Words around a chip's or the button's words still run it, and Offline replay redrafts the fixes
// when told what to leave out, put back or fix after all ("Tell me which to leave out and I will redraft it"); a fix by
// name drafts that fix. A question about any of these drafts nothing.
import { expect, test } from "vitest";
import { draftCfoBrief, initialState, type DemoState } from "@/engine";
import { callTool } from "@/agents/tools";
import { typedAs } from "@/state/chipRules";
import { ask, inDefaultView } from "@/__tests__/helpers";

inDefaultView();

const start = initialState("C");
/** The answer, with what its tool calls drafted. */
function answer(prompt: string, demo: DemoState = start, previous?: string) {
  const plan = ask(prompt, demo, { previous });
  const ctx = { demo, group: "pe" as const, artifacts: [] as { kind: string; driverIds?: string[] }[] };
  plan.calls.forEach((c) => callTool(ctx as never, c.tool, c.input));
  return { text: plan.text, drafts: ctx.artifacts, ids: [...(ctx.artifacts[0]?.driverIds ?? [])].sort() };
}

test("typed words around a chip's or the button's words don't stop them working", () => {
  expect(typedAs("Actually, fix all the waste")).toBe("fix all the waste");
  expect(typedAs("OK, fix all the waste please.")).toBe("fix all the waste");
  expect(typedAs("  Fix all the waste!")).toBe("fix all the waste");
  expect(typedAs("Actually, why these changes?")).toBe("why these changes?");
  // Words that change the meaning stay.
  expect(typedAs("Don't fix all the waste")).toBe("don't fix all the waste");
});

test("'Leave out the Jira link' redrafts the changes without it", () => {
  const a = answer("Leave out the Jira link");
  expect(a.drafts.map((x) => x.kind)).toEqual(["policy_diff"]);
  expect(a.ids).toEqual(["a-cache", "a-subagents"]);
  expect(a.text).toMatch(/^Leaving out the fix for Jira link stuck retrying: it moves helper tasks from Opus to Sonnet, and Claude redoing work it used to reuse goes to the dev tools team\. With both, Platform Engineering is forecast at \$[\d,]+\.$/);
  expect(answer("What if I leave out the Jira link?").drafts).toEqual([]);
});

test("'Put the Jira fix back in' after leaving it out redrafts with it, keeping out anything else left out", () => {
  const a = answer("Actually put the Jira fix back in", start, "Leave out the Jira link");
  expect(a.ids).toEqual(["a-cache", "a-connector", "a-subagents"]);
  expect(a.text).toMatch(/^With Jira link stuck retrying back in: it .+\. With all three, Platform Engineering is forecast at \$[\d,]+\.$/);
  const b = answer("Put the Jira link back in", start, "Leave out the Jira link and the cache");
  expect(b.ids).toEqual(["a-connector", "a-subagents"]);
  expect(b.text).toContain("With both,");
  expect(answer("Can you put the Jira link back in?").drafts).toEqual([]);
});

test("'Fix everything' after leaving some out redrafts every open fix", () => {
  const a = answer("Fix everything");
  expect(a.ids).toEqual(["a-cache", "a-connector", "a-subagents"]);
  expect(a.text).toMatch(/^All three fixes: it .+\. With all three, Platform Engineering is forecast at \$46,100\.$/);
  expect(answer("Can you fix everything?").drafts).toEqual([]);
});

test("a fix by name drafts that fix on its own, as its card's Fix it does; one already done says so", () => {
  for (const p of ["Fix the connector.", "fix the jira retries", "Stop the Jira retries"]) {
    const a = answer(p);
    expect(a.ids).toEqual(["a-connector"]);
    expect(a.text).toBe("Here's the change: it stops the Jira link retrying after 3 failures. With that, Platform Engineering is forecast at $52,800.");
  }
  const done = answer("fix the jira retries", { ...start, appliedFixes: ["a-connector"] });
  expect(done.drafts).toEqual([]);
  expect(done.text).toMatch(/^Jira link stuck retrying is already fixed\./);
  expect(answer("What if we only fix the connector?").drafts).toEqual([]);
});

test("a figure named once the team is on budget says so instead of 'can't answer'", () => {
  const s0 = { ...start, appliedFixes: ["a-connector", "a-subagents", "a-cache"], handedOff: ["a-cache"] };
  const s: DemoState = { ...s0, budgetRevisions: { ...s0.budgetRevisions, pe: draftCfoBrief(s0, "pe", 7_000).newBudget } };
  const a = answer("Make it $6,500", s);
  expect(a.text).toMatch(/^Platform Engineering is on budget: forecast \$[\d,]+ on a \$[\d,]+ budget, so there is nothing left to ask for\.$/);
  expect(a.drafts).toEqual([]);
});
