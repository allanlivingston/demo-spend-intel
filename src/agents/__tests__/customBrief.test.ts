// The admin can name their own amount for the budget owner brief ("ask for $2,000"); without one it asks for the rest.
import { expect, test } from "vitest";
import { inDefaultView } from "@/__tests__/helpers";
import { draftCfoBrief, initialState, newWorkFunding, setAdvancedView } from "@/engine";
import { callTool } from "../tools";

inDefaultView();

const s = initialState("C");
const fixed = { ...s, appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] };

test("a custom amount is the request, and the brief says what it leaves over", () => {
  const b = draftCfoBrief(fixed, "pe", 2_000);
  expect(b.requested).toBe(2_000);
  expect(b.newBudget).toBe(42_000);
  expect(b.full).toBe(6_100);
  expect(b.statusAfter).toBe("Over budget");
  expect(b.done).toContain("the team stays $4,100 over budget once every fix is in");
  expect(b.markdown).toContain("Request +$2,000 for Platform Engineering ($40,000 to $42,000).");
});

test("no amount, or the full amount, is the usual brief", () => {
  expect(draftCfoBrief(fixed, "pe").requested).toBe(6_100);
  expect(draftCfoBrief(fixed, "pe", 6_100)).toEqual(draftCfoBrief(fixed, "pe"));
});

test("the tool takes the amount and gives what the brief card shows, with no work-at-risk figure", () => {
  const artifacts: never[] = [];
  const r = callTool({ demo: fixed, group: "pe", artifacts }, "draft_cfo_brief", { amount: 2_000 });
  expect(r.isError).toBe(false);
  const d = r.output.data as Record<string, unknown>;
  expect(d.requested).toBe(2_000);
  expect(d.admins_own_amount).toBe(true);
  expect(d.full_request_would_be).toBe(6_100);
  expect(d).toMatchObject({ current_budget: 40_000, new_budget: 42_000 });
  // No card in the default view shows work at risk, so the brief's answer has no such figure to quote.
  expect(JSON.stringify(d)).not.toMatch(/risk/);
  expect(artifacts).toHaveLength(1);
});

test("offline, 'make it $7,000' at the funding step redrafts the brief for that amount, and a what-if doesn't", async () => {
  const { namedAmount, offlinePlan } = await import("../offline");
  const { walkAmount } = await import("@/state/walkthrough");
  expect(walkAmount(fixed)).toBe(7_000);
  expect(namedAmount("make it $7,000")).toBe(7_000);
  expect(namedAmount("ask for $2k instead")).toBe(2_000);
  expect(namedAmount("what if we ask for $2,000?")).toBeNull();
  const plan = offlinePlan({ agent: "chat", prompt: "Make it $7,000", demo: fixed, group: "pe", pinned: [] });
  expect(plan.calls.at(-1)).toEqual({ tool: "draft_cfo_brief", input: { amount: 7_000 } });
  expect(plan.text).toBe("Here's the brief for $7,000: the $6,100 needed once every fix is in, and $900 more.");
  expect(draftCfoBrief(fixed, "pe", 7_000).done).toContain("It asks for $900 more than the $6,100 needed once every fix is in.");
  // Before the waste is fixed, it is a question for Claude, not a brief.
  expect(offlinePlan({ agent: "chat", prompt: "Make it $7,000", demo: s, group: "pe", pinned: [] }).calls.some((c) => c.tool === "draft_cfo_brief")).toBe(false);
});

test("an offline chat answer carries the brief it drafted", async () => {
  const { runAgent } = await import("../runAgent");
  const kinds: string[] = [];
  for await (const e of runAgent({ agent: "chat", prompt: "Make it $7,000", demo: fixed, group: "pe", pinned: [], offline: true, advanced: false })) {
    if (e.type === "artifact") kinds.push(`${e.artifact.kind} ${(e.artifact as { requested?: number }).requested}`);
  }
  expect(kinds).toEqual(["cfo_brief 7000"]);
});

test("an amount when nothing more is needed says so, not 'the $0 needed'", () => {
  const onBudget = { ...fixed, budgetRevisions: { pe: 46_100 } };
  const b = draftCfoBrief(onBudget, "pe", 2_000);
  expect(b.covers).toBe("Nothing more is needed once every fix is in.");
  expect(b.done).toContain("Nothing more is needed once every fix is in.");
  expect(b.recommendation).toBe("No increase needed: the budget covers where spend lands.");
});

test("after part of the increase is approved, the headline and the button ask for the rest", async () => {
  const { headline } = await import("@/engine");
  const { stepButton } = await import("@/state/chipRules");
  const part = { ...fixed, budgetRevisions: { pe: 42_000 } };
  expect(headline(part, "pe")).toBe("$4,100 over budget from the 14 new engineers. Ask the budget owner for $4,100.");
  expect(stepButton(part, "pe")?.text).toBe("Ask for $4,100");
  expect(draftCfoBrief(part, "pe").requested).toBe(4_100);
  expect(headline({ ...fixed, budgetRevisions: { pe: 46_100 } }, "pe")).toMatch(/^Budget is now \$46,100\. Nothing else needs you\./);
});

test("a what-if about an amount drafts nothing; 'draft that' then drafts the amount asked about", async () => {
  const { namedAmount, amountFromPrevious, offlinePlan } = await import("../offline");
  const q = "What would a $3,000 budget increase do instead?";
  expect(namedAmount(q)).toBeNull();
  expect(offlinePlan({ agent: "chat", prompt: q, demo: fixed, group: "pe", pinned: [] }).calls.some((c) => c.tool === "draft_cfo_brief")).toBe(false);
  const previous = { q, a: "A $3,000 increase would leave the forecast at $46,100, still $3,100 over the new $43,000 budget." };
  expect(amountFromPrevious("Draft that", previous)).toBe(3_000);
  expect(amountFromPrevious("Draft that", { q: "Why are we over budget?" })).toBeNull();
  expect(amountFromPrevious("Draft that", undefined)).toBeNull();
  const plan = offlinePlan({ agent: "chat", prompt: "Draft that", demo: fixed, group: "pe", pinned: [], previous });
  expect(plan.calls.at(-1)).toEqual({ tool: "draft_cfo_brief", input: { amount: 3_000 } });
});

test("the previous turn goes to Claude with a typed message, ahead of it", async () => {
  const { userPrompt } = await import("../prompts");
  const u = userPrompt("Draft that", [], { q: "What would a $3,000 budget increase do?", a: "It leaves the team $3,100 over." });
  expect(u).toContain("Admin: What would a $3,000 budget increase do?\nYou: It leaves the team $3,100 over.");
  expect(u).toMatch(/The admin now says: Draft that$/);
  expect(userPrompt("Draft that", [])).toBe("Draft that");
});

test("before the waste is fixed, the brief tool says how much is still to fix", () => {
  const before = callTool({ demo: s, group: "pe", artifacts: [] }, "draft_cfo_brief", { amount: 7_000 }).output.data as Record<string, unknown>;
  expect(before.waste_still_to_fix).toBe(10_800);
  const after = callTool({ demo: fixed, group: "pe", artifacts: [] }, "draft_cfo_brief", { amount: 7_000 }).output.data as Record<string, unknown>;
  expect(after.waste_still_to_fix).toBeUndefined();
});

test("when the new work is already funded and only declined waste is left, the brief never says '$0 of new work'", async () => {
  const { offlinePlan } = await import("../offline");
  const d = { ...s, budgetRevisions: { pe: 46_100 }, appliedFixes: ["a-subagents"], handedOff: ["a-cache"], declined: ["a-connector"] };
  const b = draftCfoBrief(d, "pe");
  expect(b.requested).toBe(4_100);
  expect(b.covers).toBe("It covers $4,100 of waste you declined to fix.");
  expect(b.recommendation).toBe("Approve $4,100: all of it is waste you declined to fix.");
  // The brief goes to the budget owner: the reason is the declined waste, never the funded new work, and not "you".
  expect(b.why).toBe("Why: waste the team chose not to fix this month (Jira link stuck retrying).");
  expect(b.done).toContain("$4,100 of the request is waste the team chose not to fix this month.");
  const text = offlinePlan({ agent: "chat", prompt: "Draft the budget owner brief.", demo: d, group: "pe", pinned: [] }).text;
  expect(text).not.toContain("$0");
});

test("Ask on the new engineers card gives the $6,100 it takes to fund them, then says they are funded", async () => {
  const { offlinePlan } = await import("../offline");
  const ask = (demo: typeof s) => offlinePlan({ agent: "chat", prompt: "Tell me about this: 14 new engineers starting on the payments refactor.", demo, group: "pe", pinned: [] }).text;
  expect(ask(s)).toMatch(/^We need \$6,100 to fund the 14 new engineers starting on the payments refactor, and their work is producing results: /);
  expect(ask(fixed)).toMatch(/^We need \$6,100 to fund/);
  expect(ask({ ...fixed, budgetRevisions: { pe: 46_100 } })).toMatch(/^The 14 new engineers starting on the payments refactor are funded/);
  // With waste declined the card asks for more: the answer gives that figure, split as the brief splits it.
  expect(ask({ ...s, declined: ["a-connector"] })).toMatch(/^We need \$10,200: \$6,100 to fund the 14 new engineers starting on the payments refactor and \$4,100 of waste you declined to fix\. /);
  const d = callTool({ demo: s, group: "pe", artifacts: [] }, "list_drivers", {}).output.data as { drivers: { id: string; budget_needed_to_fund_them?: number }[] };
  expect(d.drivers.find((x) => x.id === "b-newhires")?.budget_needed_to_fund_them).toBe(6_100);
});

test("in the advanced view the new engineers still need $6,100: the planned SOC 2 sprint is its own part of the ask", () => {
  setAdvancedView(true);
  try {
    expect(newWorkFunding(s)).toBe(6_100);
    expect(newWorkFunding({ ...s, overrides: ["b-soc2"] })).toBe(6_100);
  } finally {
    setAdvancedView(false);
  }
});
