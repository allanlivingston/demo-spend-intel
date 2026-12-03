// Cold read 20: the new team's cards go at the end of the chat, and the offline answers keep the promises the app makes
// ("Tell me which to leave out and I will redraft it", "You can type your own figure").
import { expect, test } from "vitest";
import { draftCfoBrief, initialState, type DemoState } from "@/engine";
import { offlinePlan } from "@/agents/offline";
import { callTool } from "@/agents/tools";
import { useStore } from "@/state/store";

const st = () => useStore.getState();
const shown = () => st().messages.filter((m) => !m.runOf && !m.dismissed);

test("switching team after a later message posts the new team's cards at the end, once", () => {
  st().setScenario("C");
  st().reset();
  st().setGroup("pe");
  st().postView("forecast", "Budget raised to $46,100.");
  st().say({ role: "assistant", text: "A later message under the forecast." });
  st().setGroup("fpa");
  expect(shown().at(-1)!.view).toBe("forecast");
  const n = st().messages.length;
  // The newest message is already the live forecast: switching again doesn't add another.
  st().setGroup("mkt");
  expect(st().messages.length).toBe(n);
  st().setGroup("pe");
});

test("switching team before anything is said adds nothing", () => {
  st().setScenario("C");
  st().reset();
  st().setGroup("fpa");
  expect(st().messages.length).toBe(0);
  st().setGroup("pe");
});

function answer(demo: DemoState, prompt: string) {
  const plan = offlinePlan({ agent: "chat", prompt, demo, group: "pe", pinned: [] });
  const ctx = { demo, group: "pe" as const, artifacts: [] as { kind: string; driverIds?: string[] }[] };
  plan.calls.forEach((c) => callTool(ctx as never, c.tool, c.input));
  return { text: plan.text, artifacts: ctx.artifacts };
}

test("offline, 'Leave out the Jira link' redrafts the changes without it", () => {
  const a = answer(initialState("C"), "Leave out the Jira link");
  expect(a.artifacts.map((x) => x.kind)).toEqual(["policy_diff"]);
  expect(a.artifacts[0].driverIds).not.toContain("a-connector");
  expect(a.artifacts[0].driverIds!.length).toBe(2);
  expect(a.text).toMatch(/^Without Jira link stuck retrying: it moves helper tasks from Opus to Sonnet, and Claude redoing work it used to reuse goes to the dev tools team\. With both, Platform Engineering is forecast at \$[\d,]+\.$/);
  // A question about leaving one out is not an instruction: nothing is drafted.
  expect(answer(initialState("C"), "What if I leave out the Jira link?").artifacts).toEqual([]);
});

test("offline, a figure named once the team is on budget says so instead of 'can't answer'", () => {
  const s0 = { ...initialState("C"), appliedFixes: ["a-connector", "a-subagents", "a-cache"], handedOff: ["a-cache"] };
  const brief = draftCfoBrief(s0, "pe", 7_000);
  const s: DemoState = { ...s0, budgetRevisions: { ...s0.budgetRevisions, pe: brief.newBudget } };
  const a = answer(s, "Make it $6,500");
  expect(a.text).toMatch(/^Platform Engineering is on budget: forecast \$[\d,]+ on a \$[\d,]+ budget, so there is nothing left to ask for\.$/);
  expect(a.artifacts).toEqual([]);
});
