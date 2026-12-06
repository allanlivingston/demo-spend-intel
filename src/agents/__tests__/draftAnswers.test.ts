// Answers to the questions a waiting draft offers (Why these changes?, the risk, What if the budget owner says no?):
// about that draft's own fixes, with figures from a what-if step.
import { describe, expect, test } from "vitest";
import { draftCfoBrief, draftPolicyDiff, initialState, type DemoState } from "@/engine";
import { isTooLong } from "@/agents/grounding";
import { stillOpen } from "@/agents/runAgent";
import { ask, inDefaultView, waiting } from "@/__tests__/helpers";

inDefaultView();

const start = initialState("C");
const ALL = ["a-subagents", "a-connector", "a-cache"];
/** A question about a fix draft of these fixes. */
const about = (prompt: string, ids: string[], demo: DemoState = start) => ask(prompt, demo, { pinned: waiting(draftPolicyDiff(demo, "pe", ids)) });

describe("the fix draft", () => {
  test("Why these changes? gives each fix's facts and the forecast, not what the changes do", () => {
    const why = about("Why these changes?", ALL).text;
    expect(why).toBe("Jira link stuck retrying: 9,400 retries since day 14, the Jira login is being refused; background helper tasks on the most expensive model: 71% run on Opus, Sonnet does these as well; Claude redoing work it used to reuse: 60% less reuse since day 12, today's date at the top makes every session look new. With all of them, Platform Engineering is forecast at $46,100.");
    expect(isTooLong(why)).toBe(false);
    expect(why).not.toMatch(/^It stops|moves helper tasks/);
  });

  test("a one-fix draft: Why this change? is about that fix alone, from a what-if step", () => {
    expect(about("Why this change?", ["a-connector"]).text).toMatch(/^Jira link stuck retrying: 9,400 retries since day 14, the Jira login is being refused\. With that, Platform Engineering is forecast at \$[\d,]+\.$/);
    const one = about("Why this change?", ["a-subagents"]);
    expect(one.text).toBe(about("Why these changes?", ["a-subagents"]).text);
    expect(one.calls.some((c) => c.tool === "simulate_policy")).toBe(true);
  });

  test("the risk answer: undo covers what you apply, and Opus comes up only when the draft moves helper tasks", () => {
    expect(about("What's the risk if I approve it?", ALL).text).toBe("Low. Each change you apply can be undone, and Opus stays available when asked for.");
    expect(about("What's the risk if I approve it?", ["a-connector"]).text).toBe("Low. Each change can be undone.");
  });

  test("the draft says both for two changes and that for one", () => {
    const q = (demo: DemoState) => ask("Why these changes?", demo, { pinned: ["Draft waiting: policy_diff"] }).text;
    expect(q({ ...start, declined: ["a-cache"] })).toContain("With both,");
    expect(q({ ...start, declined: ["a-cache", "a-connector"] })).toContain("With that,");
  });

  test("the answers leave out a declined fix, and so does the replay of a recorded Fix all", () => {
    const declined: DemoState = { ...start, declined: ["a-cache"] };
    const pinned = ["Draft waiting: policy_diff"];
    const why = ask("Why these changes?", declined, { pinned }).text;
    expect(why).not.toMatch(/reuse|dev tools/);
    expect(why).toContain("$48,200");
    expect(ask("Can I only approve part of it?", declined, { pinned }).text).not.toMatch(/reuse/);
    // A recorded Fix all run simulated all three fixes: replay leaves out the declined one, so its step shows $48,200 too.
    expect(stillOpen(declined, { tool: "simulate_policy", input: { group: "pe", apply_fixes: ["a-subagents", "a-cache", "a-connector"] } }))
      .toEqual({ group: "pe", apply_fixes: ["a-subagents", "a-connector"] });
    expect(stillOpen(start, { tool: "simulate_policy", input: { apply_fixes: ["a-cache"] } })).toEqual({ apply_fixes: ["a-cache"] });
  });
});

describe("the budget owner brief", () => {
  test("'What if the budget owner says no?' checks the forecast without the new budget; Why this amount? with it", () => {
    const s = { ...start, appliedFixes: ["a-connector", "a-subagents", "a-cache"], handedOff: ["a-cache"] };
    const pinned = waiting(draftCfoBrief(s, "pe"));
    const no = ask("What if the budget owner says no?", s, { pinned });
    expect(no.text).toMatch(/^If the budget owner says no, Platform Engineering stays \$6,100 over budget\./);
    expect(no.calls.find((c) => c.tool === "simulate_policy")?.input).toEqual({ group: "pe" });
    expect(ask("Why this amount?", s, { pinned }).calls.find((c) => c.tool === "simulate_policy")?.input).toEqual({ group: "pe", new_budget: 46_100 });
  });
});
