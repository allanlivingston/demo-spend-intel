// Cold read 26: "Why these changes?" says why (each card's facts), not the draft's own reply again; the risk answer
// doesn't say a code fix sent to its owner can be undone.
import { beforeAll, expect, test } from "vitest";
import { draftPolicyDiff, initialState, setAdvancedView } from "@/engine";
import { offlinePlan } from "@/agents/offline";
import { isTooLong } from "@/agents/grounding";

beforeAll(() => setAdvancedView(false));

const ask = (prompt: string, ids: string[]) => {
  const s = initialState("C");
  const art = draftPolicyDiff(s, "pe", ids);
  return offlinePlan({ agent: "chat", prompt, demo: s, group: "pe", pinned: [`Draft waiting: ${art.kind}`, JSON.stringify(art).slice(0, 1_000)] }).text;
};
const ALL = ["a-subagents", "a-connector", "a-cache"];

test("Why these changes? gives each fix's facts and the forecast, not what the changes do", () => {
  const why = ask("Why these changes?", ALL);
  expect(why).toBe("Jira link stuck retrying: 9,400 retries since day 14, the Jira login is being refused; background helper tasks on the most expensive model: 71% run on Opus, Sonnet does these as well; Claude redoing work it used to reuse: 60% less reuse since day 12, today's date at the top makes every session look new. With all of them, Platform Engineering is forecast at $46,100.");
  expect(isTooLong(why)).toBe(false);
  expect(why).not.toMatch(/^It stops|moves helper tasks/);
});

test("the risk answer: undo covers what you apply when a fix goes to its owner", () => {
  expect(ask("What's the risk if I approve it?", ALL)).toBe("Low. Each change you apply can be undone, and Opus stays available when asked for.");
  expect(ask("What's the risk if I approve it?", ["a-connector"])).toBe("Low. Each change can be undone.");
});
