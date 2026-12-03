// Fix all the waste sits beside the Fixable waste figure: the first chip's run while waste is open, gone once none is left.
import { expect, test } from "vitest";
import { initialState } from "@/engine";
import { chipsFor, fixAllRun } from "@/state/chipRules";

test("the button runs what the first chip runs, names what is left, and leaves with the last of the waste", () => {
  const s = initialState("C");
  const run = fixAllRun(s, "pe");
  expect(run?.say).toBe("Fix all the waste");
  const chip = chipsFor({ demo: s, group: "pe", messages: [], auditCount: 0, forecastVisible: true })[0];
  expect(chip.action).toEqual({ type: "run", run });
  expect(fixAllRun({ ...s, appliedFixes: ["a-connector", "a-subagents"] }, "pe")?.say).toBe("Fix the cached setup");
  expect(fixAllRun({ ...s, appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] }, "pe")).toBeNull();
});
