// Round 14 picks: the first screen fits the first card above the message box, a walkthrough step that reads a card
// gives it time, "On budget" is the one word for a forecast at or near its budget, and two changes are "both".
import { afterAll, beforeAll, expect, test } from "vitest";
import { forecast, headline, initialState, setAdvancedView, type DemoState } from "@/engine";
import { chipsFor } from "@/state/chipRules";
import { useStore } from "@/state/store";
import { offlinePlan } from "@/agents/offline";
import { chartHeight } from "@/components/Dashboard";
import { dwell } from "@/state/walkthrough";

beforeAll(() => setAdvancedView(false));
afterAll(() => setAdvancedView(true));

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

test("a step that reads a card adds the card's words, up to 12 seconds; a caption alone stays 3.5 to 9", () => {
  const t = { title: "The budget owner brief", body: "Request +$6,100 for Platform Engineering, $40,000 to $46,100. Here the demo marks the budget owner's answer." };
  expect(dwell(t)).toBe(1000 + 20 * 250);
  expect(dwell(t, 40)).toBe(1000 + 20 * 250 + 40 * 125);
  expect(dwell(t, 400)).toBe(12_000);
  expect(dwell({ title: "a", body: "b" })).toBe(5000);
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

test("which agent costs the most: the Agents tab's top row and the biggest open waste, with the tab's figures", () => {
  const s = initialState("C");
  const q = (prompt: string, demo: DemoState = s, group: "pe" | "all" = "pe") => offlinePlan({ agent: "chat", prompt, demo, group, pinned: [] });
  const a = q("Which agent costs the most?");
  expect(a.text).toBe("The most expensive agent source is scheduled runs and service accounts: $11,700 this month, normal automation with nothing to fix. The biggest waste is background helper tasks on the most expensive model: it adds $4,800 from today to month end, and its fix saves $4,600. The Agents tab lists them all.");
  expect(a.calls.map((c) => c.tool)).toEqual(["list_agents"]);
  for (const p of ["What's the most expensive agent?", "What do the agents cost?"]) expect(q(p).text).toBe(a.text);
  expect(q("Which agent costs the most?", s, "all").text).toContain("scheduled runs and service accounts (Platform Engineering): $11,700");
  // A name keeps its capital mid-sentence; once every waste source is handled, it says so.
  expect(q("Which agent costs the most?", { ...s, appliedFixes: ["a-subagents"] }).text).toContain("The biggest waste is Jira link stuck retrying: it adds $4,100");
  expect(q("Which agent costs the most?", { ...s, appliedFixes: ["a-subagents", "a-connector"], handedOff: ["a-cache"] }).text).toContain("Every waste source is fixed or with its owner.");
  // Waste questions about agents get the waste answer; a card's Follow up keeps its own answer.
  expect(q("Which agent is wasting the most?").text).toMatch(/^\$10,800 of waste across 3 sources/);
  expect(q("Follow up on agent: Jira link stuck retrying").text).toMatch(/^Jira link stuck retrying adds \$4,100/);
});

test("two budget states: over budget, or on budget (no third state)", () => {
  const s = initialState("C");
  expect(forecast(s, "mkt").status).toBe("On budget");
  expect(forecast(s, "fpa").status).toBe("On budget");
  expect(forecast(s, "pe").status).toBe("Over budget");
  const sum = offlinePlan({ agent: "chat", prompt: "Summarize spend", demo: s, group: "all", pinned: [] }).text;
  expect(sum).not.toMatch(/remaining|under budget/i);
});

test("a fix the admin applies sends no ticket and logs one row, on its own as in Fix all", () => {
  const st = () => useStore.getState();
  st().setScenario("C");
  st().reset();
  st().applyPolicy(["a-connector"]);
  expect(st().demo.handedOff ?? []).not.toContain("a-connector");
  expect(st().audit).toHaveLength(1);
  expect(st().messages.at(-1)!.text).not.toMatch(/ticket/);
});

test("undo names what it undid; a fix left alone is named by its card's words in the next chip", () => {
  const st = () => useStore.getState();
  st().setScenario("C");
  st().reset();
  st().applyPolicy(["a-subagents", "a-cache"]);
  st().undoPolicy(["a-subagents", "a-cache"]);
  expect(st().messages.at(-1)!.text).toMatch(/^Undone: Background helper tasks on the most expensive model\./);
  expect(st().demo.handedOff).toContain("a-cache");
  st().applyPolicy(["a-connector"]);
  const chips = chipsFor({ demo: st().demo, group: "pe", messages: st().messages, auditCount: st().audit.length, forecastVisible: true }).map((c) => c.text);
  expect(chips).toContain("Fix the background helper tasks");
  expect(chips.join(" ")).not.toMatch(/opus/i);
});
