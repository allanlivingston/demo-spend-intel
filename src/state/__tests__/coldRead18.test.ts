// Cold read 18: a draft with one change asks "Why this change?", and the offline answer knows the question.
import { afterAll, beforeAll, expect, test } from "vitest";
import { draftPolicyDiff, initialState, setAdvancedView } from "@/engine";
import { offlinePlan } from "@/agents/offline";
import { chipsFor } from "../chipRules";
import type { ChatMessage } from "../store";

beforeAll(() => setAdvancedView(false));
afterAll(() => setAdvancedView(true));

const chips = (ids: string[]) => {
  const s = initialState("C");
  const art = draftPolicyDiff(s, "pe", ids);
  const msgs: ChatMessage[] = [{ id: "a", role: "assistant", artifact: art, artifactStatus: "proposed" }];
  return chipsFor({ demo: s, group: "pe", messages: msgs, auditCount: 0, forecastVisible: true }).map((c) => c.text);
};

test("one change asks Why this change?, more than one Why these changes?", () => {
  expect(chips(["a-subagents"])).toContain("Why this change?");
  expect(chips(["a-subagents"])).not.toContain("Why these changes?");
  expect(chips(["a-subagents", "a-connector"])).toContain("Why these changes?");
});

test("offline, Why this change? gets the draft's answer, not the general one", () => {
  const s = initialState("C");
  const art = draftPolicyDiff(s, "pe", ["a-subagents"]);
  const pinned = [`Draft waiting: ${art.kind}`, JSON.stringify(art).slice(0, 1_000)];
  const one = offlinePlan({ agent: "chat", prompt: "Why this change?", demo: s, group: "pe", pinned });
  const many = offlinePlan({ agent: "chat", prompt: "Why these changes?", demo: s, group: "pe", pinned });
  expect(one.text).toBe(many.text);
  expect(one.calls.some((c) => c.tool === "simulate_policy")).toBe(true);
});

test("cold read 19: the brief says the cache fix is sent to its owner, not fixed", async () => {
  const { draftCfoBrief } = await import("@/engine");
  const s = { ...initialState("C"), appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] };
  expect(draftCfoBrief(s, "pe").done).toContain("Already done: $8,700 of waste fixed and $2,100 sent to its owner.");
  // As the app stores it: sending puts the fix in both lists.
  expect(draftCfoBrief({ ...s, appliedFixes: [...s.appliedFixes, "a-cache"] }, "pe").done).toContain("Already done: $8,700 of waste fixed and $2,100 sent to its owner.");
  expect(draftCfoBrief({ ...s, handedOff: [] }, "pe").done).toContain("Already done: $8,700 of waste fixed.");
  expect(draftCfoBrief({ ...initialState("C"), handedOff: ["a-cache"] }, "pe").done).toContain("Already done: $2,100 of waste sent to its owner.");
});

test("cold read 19: the helper-task Agents row says it is the extra cost of Opus over Sonnet", async () => {
  const { agentsOf } = await import("@/engine");
  const row = agentsOf(initialState("C"), "pe").find((r) => r.id === "a-subagents")!;
  expect(row.note).toBe("The extra cost of Opus over Sonnet");
  expect(agentsOf(initialState("C"), "pe").filter((r) => r.note).map((r) => r.id)).toEqual(["a-subagents"]);
});
