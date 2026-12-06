// The budget owner ask. Every way into it asks for the amount the new engineers' card shows ($6,100), and the
// headline, the brief, the card's Ask and "Why this amount?" say the same; a declined fix is its own part of the ask.
// (Cold reads once only walked Fix all -> apply -> brief; "Fund it" first drafted the whole gap, $16,900.)
import { describe, expect, test } from "vitest";
import { budgetAsk, budgetAskNote, draftCfoBrief, headline, headlineNote, initialState, newWorkAsk, type DemoState } from "@/engine";
import { freshSummary } from "@/agents/offline";
import { ask, inDefaultView } from "@/__tests__/helpers";

inDefaultView();

const start = initialState("C");
const NEW_WORK = "Tell me about this: 14 new engineers starting on the payments refactor.";
const AMOUNT = "It's the forecast once all the waste is fixed, $46,100, minus the $40,000 budget.";
const paths: [string, DemoState][] = [
  ["Fund it first, nothing fixed", start],
  ["one fix applied", { ...start, appliedFixes: ["a-connector"] }],
  ["fixes applied, cache fix still open", { ...start, appliedFixes: ["a-connector", "a-subagents"] }],
  ["all fixed, cache fix sent to its owner", { ...start, appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] }],
];

describe.each(paths)("%s", (_name, demo) => {
  test("the brief asks for the card's $6,100", () => {
    const b = draftCfoBrief(demo, "pe");
    expect(newWorkAsk(demo)).toBe(6_100);
    expect(b.requested).toBe(6_100);
    expect(b.newBudget).toBe(46_100);
    expect(b.markdown).toContain("Request +$6,100 for Platform Engineering ($40,000 to $46,100).");
  });

  test("\"Why this amount?\" gives the same figures", () => {
    expect(ask("Why this amount?", demo, { pinned: ["Draft waiting: cfo_brief"] }).text).toBe(AMOUNT);
  });
});

test("the headline asks for the same $6,100 before and after the fixes, and all teams name the team", () => {
  expect(headline(start, "pe")).toBe("Fix $10,800 of waste, then ask for $6,100.");
  expect(headlineNote(start, "pe")).toBe("The $6,100 funds the 14 new engineers' work, once the budget owner approves it.");
  const fixed = paths[3][1];
  const pe = headline(fixed, "pe");
  expect(pe).toBe("$6,100 over budget from the 14 new engineers. Ask the budget owner for $6,100.");
  expect(headline(fixed, "all")).toBe(`Platform Engineering: ${pe}`);
});

test("with waste still open, the brief keeps it on its own line instead of in the request", () => {
  expect(draftCfoBrief(start, "pe").markdown).toContain("Still to fix: $10,800 of waste.");
});

test("the brief splits the ask: new work and the waste you declined", () => {
  const fixed: DemoState = { ...start, declined: ["a-cache"], appliedFixes: ["a-connector", "a-subagents"] };
  const b = draftCfoBrief(fixed, "pe");
  expect(b.requested).toBe(8_200);
  expect(b.declinedWaste).toBe(2_100);
  expect(b.recommendation).toContain("$2,100 of waste you declined to fix");
  expect(freshSummary(fixed, "cfo_brief")).toBe("Here's the brief: $8,200, $6,100 for the 14 new engineers' work and $2,100 of waste you declined to fix.");
  expect(ask("Why this amount?", fixed, { pinned: ["Draft waiting: cfo_brief"] }).text).toBe("It's the forecast once the other waste is fixed, $48,200, minus the $40,000 budget. That includes $2,100 of waste you declined to fix.");
  expect(headline(fixed, "pe")).toContain("$8,200 over budget: $6,100 from the 14 new engineers and $2,100 of waste you declined to fix.");
  expect(budgetAskNote(fixed)).toBe("$6,100 funds the 14 new engineers' work; $2,100 is waste you declined to fix.");
  // Nothing declined: the wording is unchanged.
  const plain: DemoState = { ...start, appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] };
  expect(freshSummary(plain, "cfo_brief")).toBe("Here's the brief: $6,100 to fund the 14 new engineers' work.");
  expect(budgetAskNote(plain)).toBe("$6,100 funds the 14 new engineers' work.");
});

describe("Ask on the new engineers' card", () => {
  test("gives the $6,100 in the card's words for their work", () => {
    const text = ask(NEW_WORK).text;
    expect(text).toMatch(/^We need \$6,100 to fund the 14 new engineers starting on the payments refactor, and their work is producing results: /);
    expect(text).toContain("31 pull requests merged");
    expect(text).not.toContain("PRs");
  });

  test("after declining helper tasks, gives the card's ask, split as the brief splits it", () => {
    const s = { ...start, declined: ["a-subagents"] };
    expect(budgetAsk(s)).toBe(10_700);
    expect(ask(NEW_WORK, s).text).toMatch(/^We need \$10,700: \$6,100 to fund the 14 new engineers starting on the payments refactor and \$4,600 of waste you declined to fix\. /);
    expect(draftCfoBrief(s, "pe").requested).toBe(10_700);
  });
});

describe("how the ask was worked out", () => {
  test("asking how it was worked out gets the amount answer", () => {
    for (const p of ["How did you get $6,100 for the new engineers?", "Where does the $6,100 come from?", "How was the ask calculated?"]) expect(ask(p).text).toBe(AMOUNT);
    // The chip's own words still give it.
    expect(ask("Why this amount?").text).not.toMatch(/confidence/);
  });

  test("other questions keep their answers", () => {
    expect(ask("Why does the new engineers recommendation have medium confidence?").text).toMatch(/isn't High\.$/);
    expect(ask("How did you get $4,600 for the helper tasks?").text).not.toBe(AMOUNT);
  });

  test("after the budget owner approves, the same question says what was added", () => {
    const s0 = { ...start, appliedFixes: ["a-connector", "a-subagents", "a-cache"], handedOff: ["a-cache"] };
    const s = { ...s0, budgetRevisions: { ...s0.budgetRevisions, pe: 46_100 } };
    expect(ask("How did you get $6,100 for the new engineers?", s).text).toBe("The budget went up by $6,100 to $46,100, which covers the $46,100 forecast.");
  });
});
