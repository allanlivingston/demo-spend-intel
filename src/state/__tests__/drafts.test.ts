// Applying, undoing and declining drafts. A change touches only the newest draft with its id (a redraft can reuse one:
// the same fixes after an Undo, a second brief), and each one says and logs what it did.
import { expect, test } from "vitest";
import { draftCfoBrief, draftPolicyDiff, initialState } from "@/engine";
import { isSuperseded } from "@/state/chipRules";
import { chips, fresh, inDefaultView, st } from "@/__tests__/helpers";

inDefaultView();

test("a second brief with the same id is approved alone; the first stays replaced", () => {
  fresh();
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
  fresh();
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

test("declining the newest of two drafts with the same id declines that one", () => {
  fresh();
  const first = draftPolicyDiff(st().demo, "pe", ["a-connector"]);
  st().openArtifact(first);
  st().applyPolicy(["a-connector"], first.id);
  st().undoPolicy(["a-connector"], first.id);
  st().openArtifact(draftPolicyDiff(st().demo, "pe", ["a-connector"]));
  st().declineDraft(first.id);
  const drafts = st().messages.filter((m) => m.artifact?.id === first.id);
  expect(drafts.map((m) => m.artifactStatus)).toEqual(["reverted", "declined"]);
});

test("declining a draft of two fixes logs both, in lower case", () => {
  fresh();
  const art = draftPolicyDiff(st().demo, "pe", ["a-subagents", "a-cache"]);
  st().openArtifact(art);
  st().declineDraft(art.id);
  const e = st().audit.at(-1)!;
  expect(e.action).toBe("Declined proposed changes");
  expect(e.detail).toBe("a-subagents, a-cache");
  expect(st().messages.some((m) => m.text === "Declined the proposed changes. Nothing changed.")).toBe(true);
});

test("a fix the admin applies sends no ticket and logs one row, on its own as in Fix all", () => {
  fresh();
  st().applyPolicy(["a-connector"]);
  expect(st().demo.handedOff ?? []).not.toContain("a-connector");
  expect(st().audit).toHaveLength(1);
  expect(st().messages.at(-1)!.text).not.toMatch(/ticket/);
});

test("undo names what it undid; a fix left alone is named by its card's words in the next chip", () => {
  fresh();
  st().applyPolicy(["a-subagents", "a-cache"]);
  st().undoPolicy(["a-subagents", "a-cache"]);
  expect(st().messages.at(-1)!.text).toMatch(/^Undone: Background helper tasks on the most expensive model\./);
  expect(st().demo.handedOff).toContain("a-cache");
  st().applyPolicy(["a-connector"]);
  const texts = chips(st().demo, st().messages, { auditCount: st().audit.length }).map((c) => c.text);
  expect(texts).toContain("Fix the background helper tasks");
  expect(texts.join(" ")).not.toMatch(/opus/i);
});
