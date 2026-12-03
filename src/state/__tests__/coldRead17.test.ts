// Cold read 17: the Agents tab compares like with like and follows funding; a draft's Apply says how many changes it
// holds; a chat keeps the name it started with.
import { afterAll, beforeAll, expect, test } from "vitest";
import { agentsOf, draftPolicyDiff, initialState, setAdvancedView } from "@/engine";
import { chipsFor } from "../chipRules";
import { chatTitle, type ChatMessage } from "../store";

beforeAll(() => setAdvancedView(false));
afterAll(() => setAdvancedView(true));

test("every Agents row is the month's forecast, and the new engineers' row says Funded once the budget is raised", () => {
  const s = initialState("C");
  const rows = Object.fromEntries(agentsOf(s, "pe").map((r) => [r.id, r]));
  expect(rows["a-subagents"].landing).toBe(4_900);
  expect(rows["a-subagents"].adds).toBe(4_800);
  expect(rows["b-newhires"].state).toBe("running");
  const funded = agentsOf({ ...s, budgetRevisions: { pe: 46_100 } }, "pe").find((r) => r.id === "b-newhires")!;
  expect(funded.state).toBe("funded");
});

test("a draft with one fix to apply and one to send says Apply the changes", () => {
  const s = { ...initialState("C"), declined: ["a-connector"] };
  const art = draftPolicyDiff(s, "pe", ["a-subagents", "a-cache"]);
  const msgs: ChatMessage[] = [{ id: "a", role: "assistant", artifact: art, artifactStatus: "proposed" }];
  expect(chipsFor({ demo: s, group: "pe", messages: msgs, auditCount: 0, forecastVisible: true })[0].text).toBe("Apply the changes");
});

test("a chat keeps the name of its first question after something is applied", () => {
  const art = draftPolicyDiff(initialState("C"), "pe");
  const asked: ChatMessage = { id: "q", role: "user", text: "Tell me about this: Background helper tasks" };
  expect(chatTitle([asked])).toBe("Tell me about this: Background helper tasks");
  expect(chatTitle([asked, { id: "d", role: "assistant", artifact: art, artifactStatus: "applied" }])).toBe("Tell me about this: Background helper tasks");
});
