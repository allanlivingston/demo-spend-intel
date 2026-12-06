// The end of the work: a recap once everything open is handled, and chips that point forward instead of trailing off.
import { describe, expect, test } from "vitest";
import { inDefaultView } from "@/__tests__/helpers";
import { forecast, initialState, type DemoState } from "@/engine";
import { anythingDone, questionOpen, recapOf, recapStale, recapText, shouldRecap, stillTrue, whatNext } from "@/state/recap";
import { offlinePlan } from "@/agents/offline";
import { chipsFor } from "@/state/chipRules";
import { nextAction } from "@/state/nextAction";

inDefaultView();

/** "Waste and new work" after Fix all (the cache fix goes to its owner), Apply, and the approved brief. */
function finished(): DemoState {
  const fixed = { ...initialState("C"), appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] };
  const budget = Math.round(forecast(fixed, "pe").p50 - 40_000) + 40_000;
  return { ...fixed, budgetRevisions: { pe: budget } };
}

describe("recap", () => {
  test("says where the month was heading and where it lands now; a fix sent to its owner counts as saved", () => {
    const r = recapOf(finished(), "pe");
    expect(r.team).toBe("Platform Engineering");
    expect(r.before).toEqual({ lands: forecast(initialState("C"), "pe").p50, budget: 40_000 });
    expect(r.after.status).toBe("On budget");
    expect(r.after.lands).toBeLessThan(r.before.lands);
    // The cache fix is with its owner: it counts as saved, in waste fixed.
    expect(r.fixed).toBe(10_800);
    expect(r.budgetAdded).toBe(r.after.budget - 40_000);
    expect(r.waiting).toEqual([]);
    expect(r.declined).toBe(0);
  });

  test("the copied summary is plain lines, one per change", () => {
    const text = recapText(recapOf(finished(), "pe"));
    expect(text.split("\n")[0]).toBe("Platform Engineering, this month (day 18 of 30)");
    expect(text).toMatch(/^On budget: forecast \$[\d,]+ against a \$[\d,]+ budget\./m);
    expect(text).toContain("Waste fixed: $10,800.");
    expect(text).not.toContain("Sent to its owner");
    expect(text).not.toContain("Waiting on");
    expect(text).not.toMatch(/Declined|Rules saved/);
  });

  test("nothing is left waiting once the fixes are applied and sent, and over with nothing left to do says how far over", () => {
    // "Agents wasting spend" after Apply: the cache fix sent to its owner counts as saved, so it is on track.
    const sent = recapOf({ ...initialState("A"), appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] }, "pe");
    expect(sent.after.status).toBe("On budget");
    expect(stillTrue(sent)).toBe("");
    expect(stillTrue(recapOf(finished(), "pe"))).toBe("");
    // Over with nothing left to do (the funding declined): says how far over.
    expect(stillTrue(recapOf({ ...initialState("B"), declined: ["b-newhires"] }, "pe"))).toMatch(/^Platform Engineering is still forecast \$[\d,]+ over budget\.$/);
  });

  test("What happens next? says what is still true before saying nothing else needs you", () => {
    const ask = (demo: DemoState) => offlinePlan({ agent: "chat", prompt: "What happens next?", demo, group: "pe", pinned: [] }).text;
    const over = { ...initialState("A"), appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] };
    expect(ask(over)).toBe(whatNext(recapOf(over, "pe")));
    // A fix sent to its owner counts as saved, and is still theirs to make (round 41: Live said "no one else has to act").
    expect(ask(over)).toMatch(/^The reuse fix is with the dev tools team, and nothing else needs you this month\./);
    expect(ask({ ...over, appliedFixes: [...over.appliedFixes, "a-cache"], handedOff: [] })).toMatch(/^Nothing else needs you this month\./);
    // With something still open, that comes first.
    expect(ask(initialState("C"))).toMatch(/Next step: fix the waste\.$/);
  });

  test("a recap the month has moved on from (a fix undone after it) reads as earlier; the same month doesn't", () => {
    const r = recapOf(finished(), "pe");
    expect(recapStale(r, finished())).toBe(false);
    expect(recapStale(r, { ...finished(), appliedFixes: ["a-subagents"] })).toBe(true);
    const all = recapOf(finished(), "all");
    expect(recapStale(all, finished())).toBe(false);
    expect(recapStale(all, { ...finished(), appliedFixes: ["a-subagents"] })).toBe(true);
  });

  test("a month nothing was done in gets no recap", () => {
    expect(anythingDone(initialState("C"))).toBe(false);
    expect(anythingDone(finished())).toBe(true);
  });
});

describe("when the recap is posted", () => {
  const at = (hasStep: boolean, verdict: "fix" | "fund" | "waiting" | "funded" | "on-pace", key = "k") => ({ key, hasStep, verdict });
  test("when the last open step closes", () => expect(shouldRecap(at(true, "fund"), at(false, "waiting"), true)).toBe(true));
  test("when the owner ships the fix being waited on", () => expect(shouldRecap(at(false, "waiting"), at(false, "funded"), true)).toBe(true));
  test("not on first load, a team or situation switch, a step still open, or nothing done", () => {
    expect(shouldRecap(null, at(false, "funded"), true)).toBe(false);
    expect(shouldRecap(at(true, "fix", "pe"), at(false, "on-pace", "fpa"), true)).toBe(false);
    expect(shouldRecap(at(true, "fix"), at(true, "fund"), true)).toBe(false);
    expect(shouldRecap(at(true, "fix"), at(false, "on-pace"), false)).toBe(false);
    expect(shouldRecap(at(false, "funded"), at(false, "funded"), true)).toBe(false);
  });
});

test("an unanswered Why or suggested rule holds the recap back", () => {
  expect(questionOpen([{ why: {} }])).toBe(true);
  expect(questionOpen([{ why: { answer: "The team needs it" } }])).toBe(false);
  expect(questionOpen([{ rulesStatus: "proposed" }])).toBe(true);
  expect(questionOpen([{ rulesStatus: "dismissed" }, { rulesStatus: "saved" }])).toBe(false);
  // Moving on to the next step (the brief) leaves the rules question behind, so the wrap-up still comes.
  expect(questionOpen([{ role: "assistant", rulesStatus: "proposed" }, { role: "user" }, { role: "assistant" }])).toBe(false);
});

describe("chips once everything is handled", () => {
  const base = { messages: [], auditCount: 4, forecastVisible: true };
  test("point forward: another situation, what happens next; Activity gives way", () => {
    const demo = finished();
    expect(nextAction(demo, "pe").cta).toBeNull();
    const chips = chipsFor({ ...base, demo, group: "pe" });
    expect(chips.map((c) => c.text)).toEqual(["Try another situation", "What happens next?", "Summarize spend"]);
    expect(chips.find((c) => c.primary)).toBeUndefined();
    expect(chips[0].action).toEqual({ type: "situations" });
  });

  test("another team with work comes first, as the next step", () => {
    const chips = chipsFor({ ...base, demo: initialState("C"), group: "fpa" });
    expect(chips[0]).toEqual({ text: "Check Platform Engineering", primary: true, action: { type: "group", group: "pe" } });
  });

  test("a month that starts on pace offers other situations, with no headline button", () => {
    const chips = chipsFor({ ...base, auditCount: 0, demo: initialState("baseline"), group: "pe" });
    expect(chips.map((c) => c.text)).toContain("Try another situation");
    expect(chips.some((c) => c.primary && c.action.type === "run")).toBe(false);
  });
});

test("the all-teams recap gives each team's own forecast and budget, so the totals add up", () => {
  const s = { ...initialState("C"), appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"], budgetRevisions: { pe: 46_100 } };
  const r = recapOf(s, "all");
  expect(r.teams?.map((t) => [t.name, t.budget, t.budgetBefore])).toEqual([["Platform Engineering", 46_100, 40_000], ["FP&A", 18_000, 18_000], ["Marketing", 12_000, 12_000]]);
  expect(recapText(r)).toContain("By team: Platform Engineering $46,100 of $46,100 (was $40,000); FP&A $16,400 of $18,000; Marketing $9,800 of $12,000.");
  expect(recapOf(s, "pe").teams).toBeUndefined();
});
