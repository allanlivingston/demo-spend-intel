// Cold read 24: a what-if step never says "forecast $46,100 instead of $46,100", and "What if the budget owner says
// no?" checks the forecast with nothing approved.
import { beforeAll, expect, test } from "vitest";
import { draftCfoBrief, initialState, setAdvancedView } from "@/engine";
import { offlinePlan } from "@/agents/offline";
import { callTool } from "@/agents/tools";

beforeAll(() => setAdvancedView(false));

// All the waste fixed (the cache fix sent to its owner), the brief waiting.
const fixed = () => ({ ...initialState("C"), appliedFixes: ["a-connector", "a-subagents", "a-cache"], handedOff: ["a-cache"] });
const simulate = (input: object) => callTool({ demo: fixed(), group: "pe", artifacts: [] }, "simulate_policy", input).output.summary;

test("a what-if that doesn't move the forecast says it once", () => {
  expect(simulate({ group: "pe", new_budget: 46_100 })).toBe("With a $46,100 budget: forecast $46,100 (on budget)");
  expect(simulate({ group: "pe" })).toBe("Forecast stays $46,100 (over budget)");
  // A fix that moves it keeps the before and after.
  expect(callTool({ demo: initialState("C"), group: "pe", artifacts: [] }, "simulate_policy", { group: "pe", apply_fixes: ["a-subagents"] }).output.summary)
    .toMatch(/^With the fix: forecast \$[\d,]+ instead of \$56,900 \(over budget\)$/);
});

test("'What if the budget owner says no?' checks the forecast without the new budget", () => {
  const s = fixed();
  const art = draftCfoBrief(s, "pe");
  const pinned = [`Draft waiting: ${art.kind}`, JSON.stringify(art).slice(0, 1_000)];
  const plan = (prompt: string) => offlinePlan({ agent: "chat", prompt, demo: s, group: "pe", pinned });
  const no = plan("What if the budget owner says no?");
  expect(no.text).toMatch(/^If the budget owner says no, Platform Engineering stays \$6,100 over budget\./);
  expect(no.calls.find((c) => c.tool === "simulate_policy")?.input).toEqual({ group: "pe" });
  // "Why this amount?" still checks the new budget.
  expect(plan("Why this amount?").calls.find((c) => c.tool === "simulate_policy")?.input).toEqual({ group: "pe", new_budget: 46_100 });
});
