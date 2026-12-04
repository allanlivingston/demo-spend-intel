// Cold read 25: once the budget owner funds the new engineers, "Who is over their limit?" still counts them, as the
// Users tab does ("Funded"), instead of "Nobody goes over their monthly limit".
import { beforeAll, expect, test } from "vitest";
import { initialState, memberProjections, overLimitOf, setAdvancedView } from "@/engine";
import { offlinePlan } from "@/agents/offline";

beforeAll(() => setAdvancedView(false));

const ask = (demo: ReturnType<typeof initialState>) => offlinePlan({ agent: "chat", prompt: "Who is over their limit?", demo, group: "pe", pinned: [] }).text;

test("after funding, the people over their limit are counted and said to be covered", () => {
  const s0 = { ...initialState("C"), appliedFixes: ["a-connector", "a-subagents", "a-cache"], handedOff: ["a-cache"] };
  const s = { ...s0, budgetRevisions: { ...s0.budgetRevisions, pe: 46_100 } };
  const over = memberProjections(s, "pe").filter((m) => m.blockDay !== null);
  // The Users tab marks each of them Funded.
  expect(over.length).toBeGreaterThan(0);
  expect(over.every((m) => overLimitOf(s, { id: m.id, groupId: "pe", blockDay: m.blockDay, isNew: m.cohort === "new" }) === "funded")).toBe(true);
  expect(ask(s)).toBe(`${over.length} people on Platform Engineering go over their monthly limit this month, all of them new engineers, and the added budget covers their work. Nobody is slowed. The Users tab lists each person; chat doesn't name or rank people.`);
});

test("before funding, the answer is unchanged", () => {
  expect(ask(initialState("C"))).toMatch(/^18 people on Platform Engineering go over their monthly limit this month, 9 of them new engineers\. /);
});
