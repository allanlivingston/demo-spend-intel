// Cold read 21: after a decline, the new engineers' Ask answer gives the figure on their card, split as the brief splits it.
import { beforeAll, expect, test } from "vitest";
import { budgetAsk, draftCfoBrief, initialState, setAdvancedView } from "@/engine";
import { offlinePlan } from "@/agents/offline";

beforeAll(() => setAdvancedView(false));

test("after declining helper tasks, Ask on the new engineers' card gives the card's ask and the brief's split", () => {
  const s = { ...initialState("C"), declined: ["a-subagents"] };
  const text = offlinePlan({ agent: "chat", prompt: "Tell me about this: 14 new engineers starting on the payments refactor.", demo: s, group: "pe", pinned: [] }).text;
  expect(budgetAsk(s)).toBe(10_700);
  expect(text).toMatch(/^We need \$10,700: \$6,100 to fund the 14 new engineers starting on the payments refactor and \$4,600 of waste you declined to fix\. /);
  // The brief gives the same split.
  expect(draftCfoBrief(s, "pe").requested).toBe(10_700);
});

test("with nothing declined the answer is unchanged: $6,100 to fund them", () => {
  const text = offlinePlan({ agent: "chat", prompt: "Tell me about this: 14 new engineers starting on the payments refactor.", demo: initialState("C"), group: "pe", pinned: [] }).text;
  expect(text).toMatch(/^We need \$6,100 to fund the 14 new engineers starting on the payments refactor, and their work is producing results: /);
});
