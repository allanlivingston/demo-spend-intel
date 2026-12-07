// The demo walkthrough's script: which element each step shows or clicks, and its caption. Every figure comes from
// the engine for the state on screen, so the captions can't drift from the app. Pure, so it is testable; the runner
// that highlights and clicks is src/components/Walkthrough.tsx.
import { breakdown, budgetAsk, draftCfoBrief, forecast, initialState, kpis, ownerOf, scenarioOf, usd, usd100, type DemoState, type GroupSelection } from "@/engine";
import { recapOf } from "./recap";

export type WalkId = "problem" | "cards" | "fix" | "changes" | "saved" | "rules" | "fund" | "amount" | "brief" | "done";

export interface WalkStep {
  id: WalkId;
  /** What to highlight: CSS selectors, first match wins; the newest (last) element matching it. */
  show: string[];
  /** What to click once the caption has been read (the newest match). */
  click?: string;
  /** Skipped when its element doesn't appear (the rules question is only asked once). */
  optional?: boolean;
  /** The ringed card is read too, not just the caption, so its words add to the reading time. */
  readCard?: boolean;
  /** Typed into the message box before the click (the click is Send), from the state on screen. */
  type?: (demo: DemoState) => string;
}

export const WALK: WalkStep[] = [
  { id: "problem", show: ["#start-here", "#headline"] },
  { id: "cards", show: ['[data-walk="recs"]'] },
  { id: "fix", show: ['[data-walk="start"]'], click: '[data-walk="start"]' },
  { id: "changes", show: ['[data-walk="changes"]'], click: '[data-walk="apply"]', readCard: true },
  { id: "saved", show: ["#forecast"] },
  { id: "rules", show: ["[data-rule-suggestion]"], click: '[data-walk="rules-no"]', optional: true },
  { id: "fund", show: ['[data-walk="fund-card"]'], click: '[data-walk="fund"]' },
  { id: "amount", show: ['[data-walk="brief"]'], type: (d) => `Make it ${usd(walkAmount(d))}`, click: '#composer [aria-label="Send"]' },
  { id: "brief", show: ['[data-walk="brief"]'], click: '[data-walk="approve"]', readCard: true },
  { id: "done", show: ['[data-walk="recap"]'] },
];

const G = "pe" as const;

/** The amount the walkthrough types over the brief's: a little more than it asks for, to the next $500 above 10% more. */
export const walkAmount = (demo: DemoState) => Math.ceil((budgetAsk(demo) * 1.1) / 500) * 500;
const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
/** A small count in words, for the start of a sentence. */
const count = (n: number) => WORDS[n] ?? String(n);

/** The walkthrough starts from the opening of "Waste and new work" on Platform Engineering, with nothing said yet. */
export function atStart(demo: DemoState, group: GroupSelection, messageCount: number): boolean {
  const a = initialState("C");
  return demo.scenarioId === "C" && group === G && messageCount === 0
    && !demo.appliedFixes.length && !(demo.handedOff ?? []).length && !demo.overrides.length && !(demo.declined ?? []).length
    && !(demo.rules ?? []).length && !demo.rebalanceApplied && !Object.keys(demo.budgetRevisions).length
    && demo.sharingLevel === a.sharingLevel && demo.tier3Arrived === a.tier3Arrived && demo.tier5Imported === a.tier5Imported
    && !Object.keys(demo.hurdleOverrides).length;
}

export interface WalkText { title: string; body: string }

/** How much of what a step describes (its rect on screen) a card of height h at `top` would cover, in pixels. */
export const covered = (r: { top: number; bottom: number } | null, top: number, h: number) =>
  r ? Math.max(0, Math.min(r.bottom, top + h) - Math.max(r.top, top)) : 0;

/** Where the card sits on a phone. The bottom, unless it covers more than 24px more of what the step describes than the
 *  top would; once moved, it stays until the other side covers 24px less, so it doesn't flip as the page scrolls. */
export function phoneSide(was: "top" | "bottom", coverBottom: number, coverTop: number): "top" | "bottom" {
  return was === "bottom" ? (coverBottom > coverTop + 24 ? "top" : "bottom") : coverTop > coverBottom + 24 ? "bottom" : "top";
}

/** Reading time: about four words a second for the caption, 5 to 9 seconds (a short caption still points at
 *  something to look at: "What to fix" names three cards' figures in ten words). A card read along with it adds its
 *  words at half that weight (it is skimmed), up to 12 seconds in all. */
export function dwell(t: WalkText, cardWords = 0): number {
  const words = `${t.title} ${t.body}`.split(/\s+/).length;
  return cardWords > 0 ? Math.min(12_000, Math.max(5000, 1000 + words * 250 + cardWords * 125)) : Math.min(9000, Math.max(5000, 1000 + words * 250));
}

/** The caption for a step, from the state on screen when it shows. */
export function walkText(id: WalkId, demo: DemoState): WalkText {
  const f = forecast(demo, G);
  const start = forecast(initialState(demo.scenarioId), G);
  const name = "Platform Engineering";
  const hires = scenarioOf(demo).newMembers.filter((m) => m.groupId === G).length;
  const fixes = breakdown(demo, G).rows.filter((r) => r.side === "fix");
  // In the order the cards show them: biggest saving first.
  const open = fixes.filter((r) => r.state === "open").sort((a, b) => b.recoverable - a.recoverable);
  switch (id) {
    case "problem":
      return { title: "The month so far", body: `${name} is forecast at ${usd100(f.p50)} against a ${usd(f.pool)} budget, ${usd100(f.p50 - f.pool)} over. ${usd(kpis(demo, G).fixableWaste)} of that is waste; the rest is the ${hires} new engineers' work.` };
    case "cards": {
      const saves = open.map((r) => usd(r.recoverable));
      const list = saves.length > 1 ? `${saves.slice(0, -1).join(", ")} and ${saves.at(-1)}` : saves.join("");
      return { title: "What to fix", body: `${count(open.length)} ${open.length === 1 ? "fix saves" : "fixes save"} ${list}.` };
    }
    case "fix":
      return { title: "Fix all the waste", body: "Claude drafts a change for each fix. Nothing changes until you apply it." };
    case "changes": {
      const mine = open.filter((r) => !ownerOf(r.driver.id));
      const theirs = open.filter((r) => ownerOf(r.driver.id));
      const owner = theirs.length ? ownerOf(theirs[0].driver.id)!.short : "";
      const sent = theirs.length === 1 ? ` The other fix is a code change, so it goes to ${owner}.`
        : theirs.length > 1 ? ` The other fixes are code changes, so they go to ${owner}.` : "";
      return { title: "Proposed changes", body: `${count(mine.length)} ${mine.length === 1 ? "change applies" : "changes apply"} now.${sent}` };
    }
    case "saved":
      return { title: "Spend drops", body: `Forecast ${usd100(f.p50)}, down from ${usd100(start.p50)}: the green area is the ${usd100(start.p50 - f.p50)} saved. Still ${usd100(f.p50 - f.pool)} over budget.` };
    case "rules":
      return { title: "Next month", body: "Claude offers to handle the same problems on its own next month, or to ask you first. The walkthrough says No thanks." };
    case "fund":
      return { title: "Fund the new work", body: `What's left is the ${hires} new engineers' work. Fund it drafts a request for ${usd(budgetAsk(demo))} to the budget owner.` };
    case "amount":
      return { title: "Change the amount", body: `You can type your own figure. The walkthrough asks for ${usd(walkAmount(demo))} instead of ${usd(budgetAsk(demo))}, and Claude redrafts the brief.` };
    case "brief": {
      const b = draftCfoBrief(demo, G, walkAmount(demo));
      return { title: "The budget owner brief", body: `Request +${usd(b.requested)} for ${name}, ${usd(b.currentBudget)} to ${usd(b.newBudget)}. Here the demo marks the budget owner's answer.` };
    }
    case "done": {
      const r = recapOf(demo, G);
      return { title: "On budget", body: `Forecast ${usd100(f.p50)} on a ${usd(f.pool)} budget: ${usd(r.fixed)} of waste fixed and ${usd(r.budgetAdded)} added to the budget.` };
    }
  }
}
