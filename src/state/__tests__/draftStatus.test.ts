// Approving or applying a draft changes only the newest draft with that id: a redraft can reuse one (the same fixes
// after an Undo, a second brief), and the earlier draft keeps what happened to it.
import { expect, test } from "vitest";
import { draftCfoBrief, draftPolicyDiff, initialState } from "@/engine";
import { useStore } from "@/state/store";
import { isSuperseded } from "@/state/chipRules";

test("a second brief with the same id is approved alone; the first stays replaced", () => {
  const st = () => useStore.getState();
  st().setScenario("C");
  st().reset();
  const s = { ...initialState("C"), appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] };
  const first = draftCfoBrief(s, "pe");
  st().openArtifact(first);
  st().openArtifact(draftCfoBrief(s, "pe"));
  st().approveRevision("pe", first.newBudget, first.id);
  const briefs = st().messages.filter((m) => m.artifact?.kind === "cfo_brief");
  expect(briefs.map((m) => m.artifactStatus)).toEqual(["proposed", "approved"]);
  expect(isSuperseded(briefs[0], st().messages)).toBe(true);
});

test("undo, then the same fix drafted again: the undone draft is replaced and only the new one is applied", () => {
  const st = () => useStore.getState();
  st().setScenario("C");
  st().reset();
  const first = draftPolicyDiff(st().demo, "pe", ["a-connector"]);
  st().openArtifact(first);
  st().applyPolicy(["a-connector"], first.id);
  st().undoPolicy(["a-connector"], first.id);
  const again = draftPolicyDiff(st().demo, "pe", ["a-connector"]);
  expect(again.id).toBe(first.id);
  st().openArtifact(again);
  st().applyPolicy(["a-connector"], again.id);
  const drafts = st().messages.filter((m) => m.artifact?.kind === "policy_diff");
  expect(drafts.map((m) => m.artifactStatus)).toEqual(["reverted", "applied"]);
  expect(isSuperseded(drafts[0], st().messages)).toBe(true);
});
