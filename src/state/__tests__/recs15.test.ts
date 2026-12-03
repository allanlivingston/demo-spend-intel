// Cold-read 15 fixes: Undo posts one reply, and the steps line states only what the screen also shows.
import { expect, test } from "vitest";
import { initialState } from "@/engine";
import { useStore } from "@/state/store";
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
