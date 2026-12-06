// Claude's wording of a rule is kept only if every level passes: right team, short, plain, no figures, and no wider than
// the kind of change the question names.
import { expect, test } from "vitest";
import { checkWording } from "../ruleWording";
import { ruleQuestion, templateSentence, type PrefRule } from "@/engine";

const rule: PrefRule = { id: "rule-model-pe", topic: "model", groupId: "pe", level: "skip", basedOn: "You declined it.", createdAt: "" };
const good = {
  allow: "For Platform Engineering, move routine agent work to a cheaper Claude model without asking",
  ask: "For Platform Engineering, ask me before moving routine work to a cheaper Claude model.",
  skip: "For Platform Engineering, stop suggesting cheaper Claude models for their work.",
};

test("good wording is kept, with a full stop added", () => {
  expect(checkWording(rule, good)?.allow).toBe(`${good.allow}.`);
});

test("one bad level drops all of it, so the template is used", () => {
  expect(checkWording(rule, { ...good, ask: "For FP&A, ask me first." })).toBeUndefined();
  expect(checkWording(rule, { ...good, skip: "For Platform Engineering, don't suggest saving $4,600 on models." })).toBeUndefined();
});

test("allow is ignored where it isn't offered", () => {
  const owner = { ...rule, topic: "cache" as const };
  expect(checkWording(owner, { ...good, allow: "" })?.allow).toBeUndefined();
});

test("wording that widens the kind of change is dropped, and the template names the same work as the question", () => {
  expect(checkWording(rule, { ...good, ask: "For Platform Engineering, ask me before moving any other work, like chat or coding, to a cheaper Claude model." })).toBeUndefined();
  expect(checkWording(rule, { ...good, skip: "For Platform Engineering, don't suggest moving any work to a cheaper Claude model." })).toBeUndefined();
  expect(ruleQuestion(rule)).toContain("routine work");
  expect(templateSentence({ ...rule, level: "ask" })).toBe("For Platform Engineering, ask me before moving routine work to a cheaper Claude model.");
  expect(templateSentence({ ...rule, level: "skip" })).toBe("For Platform Engineering, don't suggest moving routine work to a cheaper Claude model.");
});

test("wording in the app's voice is dropped, so every saved rule reads in the admin's own voice", () => {
  // Round 34: "the app asks me first before limiting agents…" next to "ask me before moving…".
  expect(checkWording(rule, { ...good, ask: "For Platform Engineering, the app asks me first before moving routine work to a cheaper Claude model." })).toBeUndefined();
  expect(checkWording(rule, { ...good, ask: "For Platform Engineering, check with me before moving routine work to a cheaper Claude model." })).toBeUndefined();
});
