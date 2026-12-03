// The button beside the third figure is the next step on the way to on budget: the first chip's run, fix then fund,
// gone once nothing is left to do.
import { afterAll, beforeAll, expect, test } from "vitest";
import { initialState, setAdvancedView } from "@/engine";
import { chipsFor, stepButton } from "@/state/chipRules";

// The default view: funding is the budget owner brief.
beforeAll(() => setAdvancedView(false));
afterAll(() => setAdvancedView(true));

test("the button runs what the first chip runs, names what is left, then asks for the rest, then leaves", () => {
  const s = initialState("C");
  const step = stepButton(s, "pe");
  expect(step?.text).toBe("Fix all the waste");
  const chip = chipsFor({ demo: s, group: "pe", messages: [], auditCount: 0, forecastVisible: true })[0];
  expect(chip.action).toEqual({ type: "run", run: step?.run });
  expect(stepButton({ ...s, appliedFixes: ["a-connector"] }, "pe")?.text).toBe("Fix the rest of the waste");
  expect(stepButton({ ...s, appliedFixes: ["a-connector", "a-subagents"] }, "pe")?.text).toBe("Fix the cached setup");
  const fixed = { ...s, appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] };
  expect(stepButton(fixed, "pe")?.text).toBe("Ask for $6,100");
  expect(stepButton(fixed, "pe")?.run.prompt).toBe("Draft the budget owner brief.");
  expect(stepButton({ ...fixed, budgetRevisions: { ...fixed.budgetRevisions, pe: 46_100 } }, "pe")).toBeNull();
});
