// Cold-read 15 fixes: Undo posts one reply, and the steps line states only what the screen also shows.
import { expect, test } from "vitest";
import { initialState } from "@/engine";
import { useStore, type ChatMessage } from "@/state/store";
import { chipsFor } from "@/state/chipRules";
import { TOOLS } from "@/agents/tools";

test("undo after a fix that offered a rule posts one reply, not the held view first", () => {
  const st = () => useStore.getState();
  st().setScenario("C");
  st().reset();
  st().approveRevision("pe", 46100);
  st().applyPolicy(["a-connector"]);
  const before = st().messages.length;
  st().undoPolicy(["a-connector"]);
  const added = st().messages.slice(before);
  expect(added).toHaveLength(1);
  expect(added[0].text).toMatch(/^Undone: Jira link stuck retrying\./);
  expect(st().messages.some((m) => m.held)).toBe(false);
});

test("the evidence step names confidence and the share slowed, no cut-off day or at-risk figure", () => {
  const ev = TOOLS.find((t) => t.name === "get_evidence")!;
  const { summary } = ev.run({ demo: initialState("C"), group: "pe", artifacts: [] }, { group: "pe" });
  expect(summary).toMatch(/^(High|Medium|Low) confidence; about \d+% of runs slowed each day$/);
});

test("undo closes the rule question about the fix it undid; a one-change draft says Apply the change", () => {
  const st = () => useStore.getState();
  st().setScenario("C");
  st().reset();
  st().applyPolicy(["a-connector"]);
  expect(st().messages.some((m) => m.rulesStatus === "proposed")).toBe(true);
  st().undoPolicy(["a-connector"]);
  expect(st().messages.some((m) => m.rulesStatus === "proposed" || m.rules?.length)).toBe(false);
  expect(st().messages.some((m) => /Want a rule/.test(m.text ?? ""))).toBe(false);
  const art = { id: "x", kind: "policy_diff", rows: [{ driverId: "a-connector" }] } as unknown as NonNullable<ChatMessage["artifact"]>;
  const msgs = [{ id: "m1", role: "assistant", text: "", artifact: art, artifactStatus: "proposed" }] as ChatMessage[];
  expect(chipsFor({ demo: st().demo, group: "pe", messages: msgs, auditCount: 0, forecastVisible: true })[0].text).toBe("Apply the change");
});
