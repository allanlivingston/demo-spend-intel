// Every way into the budget step asks for the same amount the Fund card shows, and says the same thing about it.
// Cold reads only walked Fix all -> apply -> brief; "Fund it" first once drafted the whole gap ($16,900).
import { afterAll, beforeAll, expect, test } from "vitest";
import { draftCfoBrief, headline, initialState, newWorkAsk, setAdvancedView, type DemoState } from "@/engine";
import { offlinePlan } from "@/agents/offline";

// The default view, as reviewers see it (the engine defaults to the advanced view, which adds the planned SOC 2 work).
beforeAll(() => setAdvancedView(false));
afterAll(() => setAdvancedView(true));

const start = initialState("C");
const paths: [string, DemoState][] = [
  ["Fund it first, nothing fixed", start],
  ["one fix applied", { ...start, appliedFixes: ["a-connector"] }],
  ["fixes applied, cache fix still open", { ...start, appliedFixes: ["a-connector", "a-subagents"] }],
  ["all fixed, cache fix sent to its owner", { ...start, appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] }],
];

for (const [name, demo] of paths) {
  test(`${name}: the brief asks for the card's $6,100`, () => {
    const b = draftCfoBrief(demo, "pe");
    expect(newWorkAsk(demo)).toBe(6_100);
    expect(b.requested).toBe(6_100);
    expect(b.newBudget).toBe(46_100);
    expect(b.markdown).toContain("Request +$6,100 for Platform Engineering ($40,000 to $46,100).");
  });

  test(`${name}: "Why this amount?" gives the same figures`, () => {
    const text = offlinePlan({ agent: "chat", prompt: "Why this amount?", demo, group: "pe", pinned: ["Draft waiting: cfo_brief"] }).text;
    expect(text).toBe("It's the forecast once all the waste is fixed, $46,100, minus the $40,000 budget.");
  });
}

test("the headline asks for the same $6,100 before and after the fixes", () => {
  expect(headline(start, "pe")).toBe("Fix $10,800 of waste, then ask for $6,100.");
  expect(headline(paths[3][1], "pe")).toBe("$6,100 over budget from the 14 new engineers. Ask the budget owner for $6,100.");
});

test("with waste still open, the brief keeps it on its own line instead of in the request", () => {
  expect(draftCfoBrief(start, "pe").markdown).toContain("Still to fix: $10,800 of waste.");
});

test("funded first: \"Why are we over budget?\" names only what is still open, and its parts add up", () => {
  const demo: DemoState = { ...start, budgetRevisions: { pe: 46_100 } };
  const text = offlinePlan({ agent: "chat", prompt: "Why are we over budget?", demo, group: "pe", pinned: [] }).text;
  expect(text).toContain("forecast at $56,900 against $46,100, $10,800 over. It comes from $10,800 of fixable waste.");
  expect(text).not.toContain("new work");
});
