// Cold read 28: a draft that leaves some waste out keeps a way back to the full fix, and typing it in other words works.
import { afterAll, beforeAll, expect, test } from "vitest";
import { draftPolicyDiff, initialState, setAdvancedView } from "@/engine";
import { offlinePlan } from "@/agents/offline";
import { chipsFor, stepButton, typedAs } from "../chipRules";
import type { ChatMessage } from "../store";

beforeAll(() => setAdvancedView(false));
afterAll(() => setAdvancedView(true));

const chips = (ids: string[]) => {
  const s = initialState("C");
  const art = draftPolicyDiff(s, "pe", ids);
  // As in the app: the full draft came first (from Fix all the waste), then the one that leaves some out.
  const msgs: ChatMessage[] = [{ id: "u", role: "user", text: "Fix all the waste" }, { id: "a", role: "assistant", artifact: art, artifactStatus: "proposed" }];
  return chipsFor({ demo: s, group: "pe", messages: msgs, auditCount: 0, forecastVisible: true });
};

test("a draft without the background helper tasks offers Fix all the waste, after its Apply", () => {
  const c = chips(["a-connector", "a-cache"]);
  expect(c.map((x) => x.text).slice(0, 2)).toEqual(["Apply the changes", "Fix all the waste"]);
  expect(c[1].primary).toBe(false);
  // It runs what the button beside the figures runs.
  expect(c[1].action).toEqual({ type: "run", run: stepButton(initialState("C"), "pe")!.run });
});

test("a draft with every fix doesn't offer it", () => {
  expect(chips(["a-subagents", "a-connector", "a-cache"]).map((x) => x.text)).not.toContain("Fix all the waste");
});

test("typed words around a chip's or the button's words don't stop them working", () => {
  expect(typedAs("Actually, fix all the waste")).toBe("fix all the waste");
  expect(typedAs("OK, fix all the waste please.")).toBe("fix all the waste");
  expect(typedAs("  Fix all the waste!")).toBe("fix all the waste");
  expect(typedAs("Actually, why these changes?")).toBe("why these changes?");
  // Words that change the meaning stay.
  expect(typedAs("Don't fix all the waste")).toBe("don't fix all the waste");
});

test("offline, 'fix everything' after leaving some out redrafts every open fix", () => {
  const s = initialState("C");
  const plan = offlinePlan({ agent: "chat", prompt: "Fix everything", demo: s, group: "pe", pinned: [] });
  const ids = plan.calls.find((c) => c.tool === "draft_policy_diff")?.input.driver_ids as string[] | undefined;
  expect([...(ids ?? [])].sort()).toEqual(["a-cache", "a-connector", "a-subagents"]);
  expect(plan.text).toMatch(/^All three fixes: it .+\. With all three, Platform Engineering is forecast at \$46,100\.$/);
  // A question is not an instruction.
  const q = offlinePlan({ agent: "chat", prompt: "Can you fix everything?", demo: s, group: "pe", pinned: [] });
  expect(q.calls.some((c) => c.tool === "draft_policy_diff")).toBe(false);
});
