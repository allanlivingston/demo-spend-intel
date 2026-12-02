// Cold read 12: a typed question no answer was written for gets the plain fallback, not the nearest FAQ section;
// the chip shown beside a held question names what it fixes.
import { afterAll, beforeAll, expect, test } from "vitest";
import { initialState, setAdvancedView } from "@/engine";
import { offlinePlan } from "@/agents/offline";
import { sections } from "@/knowledge/knowledge";
import { chipsFor } from "@/state/chipRules";
import { useStore } from "@/state/store";

beforeAll(() => setAdvancedView(false));
afterAll(() => setAdvancedView(true));

const start = initialState("C");
const q = (prompt: string) => offlinePlan({ agent: "chat", prompt, demo: start, group: "pe", pinned: [] });

test("a question that only shares a word or two with a saved answer gets the plain fallback", () => {
  for (const p of ["How much do the new engineers cost this month?", "Will slowing runs keep us under budget?", "Can I undo a fix?", "How does slowing work?"]) {
    const a = q(p);
    expect(a.calls.map((c) => c.tool)).not.toContain("lookup_faq");
    expect(a.text).toContain("Offline replay covers the suggested questions");
  }
  expect(q("What is offline mode?").text).not.toMatch(/outside what I can help with/);
});

test("every saved question still gets its own answer", () => {
  for (const s of sections("FAQ.md")) expect(q(s.q).text).not.toContain("Offline replay covers the suggested questions");
  expect(q("Why pacing and not hard caps?").text).toMatch(/^A monthly limit per person doesn't control spend/);
  expect(q("Does it read our prompts?").text).toMatch(/^No\. It only uses billing and usage numbers\./);
});

test("funded first, one fix applied: the chip beside the rules question names the rest of the waste", () => {
  const st = () => useStore.getState();
  st().setScenario("C");
  st().reset();
  st().approveRevision("pe", 46_100);
  st().applyPolicy(["a-connector"]);
  expect(st().messages.at(-1)!.rulesStatus).toBe("proposed");
  const chips = chipsFor({ demo: st().demo, group: st().group, messages: st().messages, auditCount: st().audit.length, forecastVisible: false });
  expect(chips.map((c) => c.text)).toEqual(["Fix the rest of the waste"]);
});
