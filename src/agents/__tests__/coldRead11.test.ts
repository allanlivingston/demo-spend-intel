// Cold read 11: a typed "who is over their limit?" gets the Users tab's counts, and answering the rules question once
// everything is done doesn't repeat old news.
import { afterAll, beforeAll, expect, test } from "vitest";
import { initialState, setAdvancedView, type DemoState } from "@/engine";
import { offlinePlan } from "@/agents/offline";
import { useStore } from "@/state/store";

beforeAll(() => setAdvancedView(false));
afterAll(() => setAdvancedView(true));

const start = initialState("C");
const fixed: DemoState = { ...start, appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] };
const done: DemoState = { ...fixed, budgetRevisions: { pe: 46_100 } };
const q = (prompt: string, demo: DemoState) => offlinePlan({ agent: "chat", prompt, demo, group: "pe", pinned: [] });

test("\"Who is over their limit?\" gives the Users tab's counts, not the private-note answer", () => {
  for (const p of ["Who is over their limit?", "Which engineers are over their monthly limit?"]) {
    const a = q(p, start);
    expect(a.text).toContain("18 people on Platform Engineering go over their monthly limit this month, 9 of them new engineers.");
    expect(a.text).toContain("Claude slows runs for 70 people, including 9 who go over their limit");
    expect(a.text).not.toMatch(/private note|8%/);
    expect(a.calls.map((c) => c.tool)).toEqual(["people_summary"]);
  }
  expect(q("Who is over their limit?", fixed).text).toContain("9 people on Platform Engineering go over their monthly limit this month, all of them new engineers.");
  // Funded (cold read 25): the Users tab still lists the 9 as over their limit, marked Funded, so chat counts them too.
  expect(q("Who is over their limit?", done).text).toMatch(/^9 people on Platform Engineering go over their monthly limit this month, all of them new engineers, and the added budget covers their work\. Nobody is slowed\./);
  expect(q("Who spends the most?", start).text).toMatch(/^Chat doesn't name or rank people\./);
});

test("the private-note answer quotes no fixed share", () => {
  const a = q("What do people see about their own spend?", start).text;
  expect(a).toMatch(/^A short private note/);
  expect(a).not.toMatch(/\d+%/);
});

test("funded first, then the fixes: \"No thanks\" on the rules doesn't post \"Budget is now $46,100\" again", () => {
  const st = () => useStore.getState();
  st().setScenario("C");
  st().reset();
  st().approveRevision("pe", 46_100);
  st().applyPolicy(["a-connector", "a-subagents", "a-cache"]);
  const proposal = st().messages.at(-1)!;
  expect(proposal.rulesStatus).toBe("proposed");
  const count = st().messages.length;
  st().dismissRules(proposal.id);
  expect(st().messages).toHaveLength(count);
  expect(st().messages.some((m) => m.held)).toBe(false);
  expect(st().messages.at(-1)!.text ?? "").not.toMatch(/Budget is now/);
});
