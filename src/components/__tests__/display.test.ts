// What the page shows: the chart's height for the window, a folded draft's one line, and the step count on a run.
import { expect, test } from "vitest";
import { chartHeight } from "@/components/Dashboard";
import { settledLine } from "@/components/Drafts";
import { mergeSteps } from "@/components/ui";

test("on arrival the chart takes what the first card leaves, and never grows once the chat starts", () => {
  expect(chartHeight(870, false, false)).toBe(127);
  expect(chartHeight(1003, false, false)).toBe(260);
  expect(chartHeight(760, false, false)).toBe(120);
  // Once the chat starts: the smaller of the two, so 870 keeps 127 rather than growing to 148.
  expect(chartHeight(870, true, false)).toBe(127);
  expect(chartHeight(1003, true, false)).toBe(171);
  expect(chartHeight(844, false, true)).toBe(170);
  // Tall windows get a taller chart, within limits: 340 on arrival, 300 once the chat starts.
  expect(chartHeight(1510, false, false)).toBe(340);
  expect(chartHeight(1510, true, false)).toBe(257);
  expect(chartHeight(2000, true, false)).toBe(300);
});

test("a draft that only hands a fix to its owner folds to a line that says what it saves", () => {
  expect(settledLine({ kind: "policy_diff", rows: [{ driverId: "a-cache", savings: 2100 }] } as never)).toBe("Sent 1 to the dev tools team · saves $2,100");
});

test("the step count is the number of rows shown", () => {
  const steps = [{ phase: "Looked into it", summary: "a" }, { phase: "Looked into it", summary: "b" }, { phase: "Checked the result", summary: "c" }];
  expect(mergeSteps(steps)).toHaveLength(2);
  // The same finding twice (a retry) is said once.
  expect(mergeSteps([...steps.slice(0, 2), { phase: "Looked into it", summary: "a" }])[0].summary).toBe("a; b");
  const long = { phase: "Looked into it", summary: "Forecast $56,900 on a $40,000 budget: over budget; Jira link stuck retrying: fix saves $4,100" };
  expect(mergeSteps([long, { ...long }])[0].summary).toBe(long.summary);
});
