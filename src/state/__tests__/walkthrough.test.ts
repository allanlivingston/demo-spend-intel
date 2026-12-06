// The walkthrough's captions say what the app shows at that point, with the engine's figures.
import { expect, test } from "vitest";
import { inDefaultView } from "@/__tests__/helpers";
import { initialState, type DemoState } from "@/engine";
import { atStart, dwell, WALK, walkText } from "../walkthrough";

inDefaultView();

const start = initialState("C");
const applied: DemoState = { ...start, appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] };
const funded: DemoState = { ...applied, budgetRevisions: { pe: 47_000 } };

test("every step has a caption, in the demo script's order", () => {
  expect(WALK.map((s) => s.id)).toEqual(["problem", "slowing", "cards", "fix", "changes", "saved", "rules", "fund", "amount", "brief", "done"]);
});

test("the captions at the start", () => {
  expect(walkText("problem", start).body).toBe("Platform Engineering is forecast at $56,900 against a $40,000 budget, $16,900 over. $10,800 of that is waste; the rest is the 14 new engineers' work.");
  expect(walkText("slowing", start).body).toBe("From today, Claude slows about 12% of the team's runs: a cheaper model, a short wait or held a few hours.");
  expect(walkText("cards", start).body).toBe("Three fixes save $4,600, $4,100 and $2,100.");
  expect(walkText("changes", start).body).toBe("Two changes apply now. The other fix is a code change, so it goes to the dev tools team.");
});

test("the captions after the changes are applied", () => {
  expect(walkText("saved", applied).body).toBe("Forecast $46,100, down from $56,900: the green area is the $10,800 saved. Still $6,100 over budget.");
  expect(walkText("fund", applied).body).toBe("What's left is the 14 new engineers' work. Fund it drafts a request for $6,100 to the budget owner.");
  expect(walkText("amount", applied).body).toBe("You can type your own figure. The walkthrough asks for $7,000 instead of $6,100, and Claude redrafts the brief.");
  expect(WALK.find((w) => w.id === "amount")?.type?.(applied)).toBe("Make it $7,000");
  expect(walkText("brief", applied).body).toBe("Request +$7,000 for Platform Engineering, $40,000 to $47,000. Here the demo marks the budget owner's answer.");
});

test("the closing caption", () => {
  expect(walkText("done", funded).body).toBe("Forecast $46,100 on a $47,000 budget: $10,800 of waste fixed and $7,000 added to the budget.");
});

test("it starts over unless the month is at its opening", () => {
  expect(atStart(start, "pe", 0)).toBe(true);
  expect(atStart(start, "pe", 2)).toBe(false);
  expect(atStart(start, "all", 0)).toBe(false);
  expect(atStart(applied, "pe", 0)).toBe(false);
  expect(atStart(initialState("A"), "pe", 0)).toBe(false);
});

test("a step that reads a card adds the card's words, up to 12 seconds; a caption alone stays 5 to 9", () => {
  const t = { title: "The budget owner brief", body: "Request +$6,100 for Platform Engineering, $40,000 to $46,100. Here the demo marks the budget owner's answer." };
  expect(dwell(t)).toBe(1000 + 20 * 250);
  expect(dwell(t, 40)).toBe(1000 + 20 * 250 + 40 * 125);
  expect(dwell(t, 400)).toBe(12_000);
  expect(dwell({ title: "a", body: "b" })).toBe(5000);
});
