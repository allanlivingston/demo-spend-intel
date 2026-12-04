// Cold read 23: "How did you get $6,100…" gets the "Why this amount?" answer, not the confidence one.
import { beforeAll, expect, test } from "vitest";
import { initialState, setAdvancedView } from "@/engine";
import { offlinePlan } from "@/agents/offline";

beforeAll(() => setAdvancedView(false));

const answer = (prompt: string) => offlinePlan({ agent: "chat", prompt, demo: initialState("C"), group: "pe", pinned: [] }).text;
const AMOUNT = "It's the forecast once all the waste is fixed, $46,100, minus the $40,000 budget.";

test("asking how the ask was worked out gets the amount answer", () => {
  expect(answer("How did you get $6,100 for the new engineers?")).toBe(AMOUNT);
  expect(answer("Where does the $6,100 come from?")).toBe(AMOUNT);
  expect(answer("How was the ask calculated?")).toBe(AMOUNT);
  // The chip's own words still give it.
  expect(answer("Why this amount?")).not.toMatch(/confidence/);
});

test("other questions keep their answers", () => {
  expect(answer("Why does the new engineers recommendation have medium confidence?")).toMatch(/isn't High\.$/);
  expect(answer("How did you get $4,600 for the helper tasks?")).not.toBe(AMOUNT);
});

test("after the budget owner approves, the same question says what was added", () => {
  const s0 = { ...initialState("C"), appliedFixes: ["a-connector", "a-subagents", "a-cache"], handedOff: ["a-cache"] };
  const s = { ...s0, budgetRevisions: { ...s0.budgetRevisions, pe: 46_100 } };
  expect(offlinePlan({ agent: "chat", prompt: "How did you get $6,100 for the new engineers?", demo: s, group: "pe", pinned: [] }).text)
    .toBe("The budget went up by $6,100 to $46,100, which covers the $46,100 forecast.");
});
