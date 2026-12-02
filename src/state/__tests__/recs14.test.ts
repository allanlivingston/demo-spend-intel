// Round 14 picks: the first screen fits the first card above the message box, a walkthrough step that reads a card
// gives it time, "On budget" is the one word for a forecast at or near its budget, and two changes are "both".
import { afterAll, beforeAll, expect, test } from "vitest";
import { forecast, headline, initialState, setAdvancedView, type DemoState } from "@/engine";
import { offlinePlan } from "@/agents/offline";
import { chartHeight } from "@/components/Dashboard";
import { dwell } from "@/state/walkthrough";

beforeAll(() => setAdvancedView(false));
afterAll(() => setAdvancedView(true));

test("on arrival the chart takes what the first card leaves, and never grows once the chat starts", () => {
  expect(chartHeight(870, false, false, false)).toBe(127);
  expect(chartHeight(1003, false, false, false)).toBe(260);
  expect(chartHeight(760, false, false, false)).toBe(120);
  // Once the chat starts: the smaller of the two, so 870 keeps 127 rather than growing to 148.
  expect(chartHeight(870, true, false, false)).toBe(127);
  expect(chartHeight(1003, true, false, false)).toBe(171);
  expect(chartHeight(1003, false, true, false)).toBe(120);
  expect(chartHeight(844, false, false, true)).toBe(170);
});

test("a step that reads a card adds the card's words, up to 12 seconds; a caption alone stays 3.5 to 9", () => {
  const t = { title: "The budget owner brief", body: "Request +$6,100 for Platform Engineering, $40,000 to $46,100. Here the demo marks the budget owner's answer." };
  expect(dwell(t)).toBe(1000 + 20 * 250);
  expect(dwell(t, 40)).toBe(1000 + 20 * 250 + 40 * 125);
  expect(dwell(t, 400)).toBe(12_000);
  expect(dwell({ title: "a", body: "b" })).toBe(3500);
});

test("a forecast at or near its budget reads On budget everywhere", () => {
  const sent: DemoState = { ...initialState("A"), appliedFixes: ["a-subagents", "a-connector"], handedOff: ["a-cache"] };
  expect(forecast(initialState("baseline"), "pe").status).toBe("On budget");
  expect(headline({ ...initialState("A"), appliedFixes: ["a-subagents", "a-connector", "a-cache"] }, "pe")).toMatch(/^On budget\./);
  expect(offlinePlan({ agent: "chat", prompt: "Summarize spend", demo: sent, group: "all", pinned: [] }).text).not.toMatch(/on track/i);
});

test("the fix draft says both for two changes and all of them for three", () => {
  const s = initialState("C");
  const q = (demo: DemoState) => offlinePlan({ agent: "chat", prompt: "Why these changes?", demo, group: "pe", pinned: ["Draft waiting: policy_diff"] }).text;
  expect(q({ ...s, declined: ["a-cache"] })).toContain("With both,");
  expect(q({ ...s, declined: ["a-cache", "a-connector"] })).toContain("With that,");
});
