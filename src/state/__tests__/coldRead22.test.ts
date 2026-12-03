// Cold read 22: answers about a draft are about its own fixes, and declining a draft logs every fix in it.
import { beforeAll, expect, test } from "vitest";
import { draftPolicyDiff, initialState, setAdvancedView } from "@/engine";
import { offlinePlan } from "@/agents/offline";
import { useStore } from "@/state/store";

beforeAll(() => setAdvancedView(false));

const ctxFor = (ids: string[]) => {
  const art = draftPolicyDiff(initialState("C"), "pe", ids);
  return [`Draft waiting: ${art.kind}`, JSON.stringify(art).slice(0, 1_000)];
};
const answer = (prompt: string, ids: string[]) => offlinePlan({ agent: "chat", prompt, demo: initialState("C"), group: "pe", pinned: ctxFor(ids) }).text;

test("a Jira-only draft: the risk answer doesn't bring up Opus, and the why answer is about Jira alone", () => {
  expect(answer("What's the risk if I approve it?", ["a-connector"])).toBe("Low. Each change can be undone.");
  const why = answer("Why this change?", ["a-connector"]);
  expect(why).toMatch(/^It stops the Jira link retrying after 3 failures\. With that, Platform Engineering is forecast at \$[\d,]+\.$/);
  // The full draft still covers every fix.
  expect(answer("What's the risk if I approve it?", ["a-subagents", "a-connector", "a-cache"])).toContain("Opus stays available");
});

test("declining a draft of two fixes logs both, in lower case", () => {
  const st = () => useStore.getState();
  st().setScenario("C");
  st().reset();
  const art = draftPolicyDiff(st().demo, "pe", ["a-subagents", "a-cache"]);
  st().openArtifact(art);
  st().declineDraft(art.id);
  const e = st().audit.at(-1)!;
  expect(e.action).toBe("Declined proposed changes");
  expect(e.detail).toBe("a-subagents, a-cache");
  expect(st().messages.some((m) => m.text === "Declined the proposed changes. Nothing changed.")).toBe(true);
});

test("declining the newest of two drafts with the same id declines that one", () => {
  const st = () => useStore.getState();
  st().setScenario("C");
  st().reset();
  const first = draftPolicyDiff(st().demo, "pe", ["a-connector"]);
  st().openArtifact(first);
  st().applyPolicy(["a-connector"], first.id);
  st().undoPolicy(["a-connector"], first.id);
  st().openArtifact(draftPolicyDiff(st().demo, "pe", ["a-connector"]));
  st().declineDraft(first.id);
  const drafts = st().messages.filter((m) => m.artifact?.id === first.id);
  expect(drafts.map((m) => m.artifactStatus)).toEqual(["reverted", "declined"]);
});
