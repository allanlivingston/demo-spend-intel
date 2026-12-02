// Cold read 10: answers agree with the tabs and cards in every order of steps.
import { afterAll, beforeAll, expect, test } from "vitest";
import { initialState, pacing, setAdvancedView, type DemoState } from "@/engine";
import { offlinePlan } from "@/agents/offline";

beforeAll(() => setAdvancedView(false));
afterAll(() => setAdvancedView(true));

const start = initialState("C");
const fundedFirst: DemoState = { ...start, budgetRevisions: { pe: 46_100 } };
const finished: DemoState = { ...start, appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"], budgetRevisions: { pe: 46_100 } };
const q = (prompt: string, demo: DemoState, group: "pe" | "all" = "pe") => offlinePlan({ agent: "chat", prompt, demo, group, pinned: [] }).text;

test("funded first: \"do nothing\" still gives the slowing the Users tab shows", () => {
  const pct = Math.round(pacing(fundedFirst, "pe").teamShare * 100);
  expect(pct).toBeGreaterThan(0);
  expect(q("What happens if we do nothing?", fundedFirst)).toContain(`About ${pct}% of the team's runs stay slowed each day.`);
});

test("Ask on the new engineers' card uses the card's words for their work", () => {
  const text = q("Tell me about this: 14 new engineers starting on the payments refactor.", start);
  expect(text).toContain("31 pull requests merged");
  expect(text).not.toContain("PRs");
});

test("All teams' summary, once everything is done, doesn't repeat the new budget", () => {
  const text = q("Summarize spend", finished, "all");
  expect(text).not.toContain("budget is now");
  expect(text.endsWith("Nothing needs you right now.")).toBe(true);
});
