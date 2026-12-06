// The chips under the message box and the button beside the figures: the next step first, the questions a waiting
// draft offers, and a way back to the full fix from a draft that leaves some out.
import { describe, expect, test } from "vitest";
import { draftCfoBrief, draftPolicyDiff, initialState } from "@/engine";
import { pendingDraft, stepButton } from "../chipRules";
import type { ChatMessage } from "../store";
import { chips, fresh, inDefaultView, st } from "@/__tests__/helpers";

inDefaultView();

const start = initialState("C");
/** The chips while a fix draft of these fixes waits, after the messages given. */
const withDraft = (ids: string[], demo = start, before: ChatMessage[] = []) =>
  chips(demo, [...before, { id: "a", role: "assistant", artifact: draftPolicyDiff(demo, "pe", ids), artifactStatus: "proposed" }]);
const texts = (c: { text: string }[]) => c.map((x) => x.text);

describe("the next step", () => {
  test("the button runs what the first chip runs, names what is left, then asks for the rest, then leaves", () => {
    const step = stepButton(start, "pe");
    expect(step?.text).toBe("Fix all the waste");
    expect(chips(start)[0].action).toEqual({ type: "run", run: step?.run });
    expect(stepButton({ ...start, appliedFixes: ["a-connector"] }, "pe")?.text).toBe("Fix the rest of the waste");
    expect(stepButton({ ...start, appliedFixes: ["a-connector", "a-subagents"] }, "pe")?.text).toBe("Fix the redone work");
    const fixed = { ...start, appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] };
    expect(stepButton(fixed, "pe")?.text).toBe("Ask for $6,100");
    expect(stepButton(fixed, "pe")?.run.prompt).toBe("Draft the budget owner brief.");
    // The first chip says what the button says (round 40: "Draft the budget owner brief" beside "Ask for $6,100").
    expect(chips(fixed)[0].text).toBe("Ask for $6,100");
    expect(stepButton({ ...fixed, budgetRevisions: { ...fixed.budgetRevisions, pe: 46_100 } }, "pe")).toBeNull();
  });

  test("the button's step stays a chip though it was clicked before (round 38: after Undo, no chip offered it)", () => {
    const undone = { ...start, appliedFixes: ["a-connector"] };
    expect(chips(undone, [{ id: "u", role: "user", text: "Fix the rest of the waste" }])[0].text).toBe("Fix the rest of the waste");
  });

  test("a brief drafted before the waste is fixed keeps fixing it as a chip, after the approval", () => {
    const c = texts(chips(start, [{ id: "b", role: "assistant", artifact: draftCfoBrief(start, "pe"), artifactStatus: "proposed" }]));
    expect(c.slice(0, 2)).toEqual(["Budget owner approved", "Fix all the waste"]);
  });

  test("a draft only its owner can apply: the chip says what its button says (round 36: \"Send to the owner\")", () => {
    expect(withDraft(["a-cache"], { ...start, appliedFixes: ["a-connector", "a-subagents"] })[0].text).toBe("Send to dev tools team");
  });

  test("funded first, while the rules question is open: the chip names the rest of the waste, or still offers a step", () => {
    const rulesOpen = (fixes: string[]) => {
      fresh();
      st().approveRevision("pe", 46_100);
      st().applyPolicy(fixes);
      expect(st().messages.at(-1)!.rulesStatus).toBe("proposed");
      return chips(st().demo, st().messages, { group: st().group, auditCount: st().audit.length, forecastVisible: false });
    };
    expect(texts(rulesOpen(["a-connector"]))).toEqual(["Fix the rest of the waste"]);
    expect(rulesOpen(["a-connector", "a-subagents", "a-cache"]).length).toBeGreaterThan(0);
  });
});

describe("a waiting draft", () => {
  const draft = (id: string, status: "proposed" | "applied") =>
    ({ id, role: "assistant", artifact: { kind: "policy_diff", id: `art-${id}`, rows: [] }, artifactStatus: status }) as unknown as ChatMessage;

  test("only the newest proposed draft waits; an older one stops once a newer one comes, applied or not", () => {
    expect(pendingDraft([draft("a", "proposed"), draft("b", "applied")])).toBeNull();
    expect(pendingDraft([draft("a", "applied"), draft("b", "proposed")])?.id).toBe("b");
  });

  test("its first chip applies it: Apply the change for one, Apply the changes for more, one sent to its owner included", () => {
    expect(withDraft(["a-connector"])[0].text).toBe("Apply the change");
    const declined = { ...start, declined: ["a-connector"] };
    expect(withDraft(["a-subagents", "a-cache"], declined)[0].text).toBe("Apply the changes");
  });

  test("one change asks Why this change?, more than one Why these changes?", () => {
    expect(texts(withDraft(["a-subagents"]))).toContain("Why this change?");
    expect(texts(withDraft(["a-subagents"]))).not.toContain("Why these changes?");
    expect(texts(withDraft(["a-subagents", "a-connector"]))).toContain("Why these changes?");
  });

  test("a draft that leaves some waste out offers Fix all the waste after its Apply, though those words were used before", () => {
    // As in the app: the full draft came first (from Fix all the waste), then the one that leaves some out.
    const c = withDraft(["a-connector", "a-cache"], start, [{ id: "u", role: "user", text: "Fix all the waste" }]);
    expect(texts(c).slice(0, 2)).toEqual(["Apply the changes", "Fix all the waste"]);
    expect(c[1].primary).toBe(false);
    expect(c[1].action).toEqual({ type: "run", run: stepButton(start, "pe")!.run });
    expect(texts(withDraft(["a-subagents", "a-connector", "a-cache"]))).not.toContain("Fix all the waste");
  });
});
