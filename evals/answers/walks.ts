// Walks: one conversation that follows the page's next step from the start of the month to on budget, the way the
// chat is meant to be used (a directed chat, not free questions). Each turn is asked in the state the page is in by
// then, with the previous answer passed along as the app passes it, including what the page said since
// ("Since then, on this page: ..."). A walk passes when every turn passes.
import type { Fact, Setup, EvalCase } from "./cases";
import { FIX_STEP, NOTHING_LEFT, usd, w } from "./cases";

export interface WalkTurn {
  /** What the admin types, or the chip they press. */
  prompt: string;
  /** The state the page is in when it's asked. */
  setup: Setup;
  /** What the page said after the previous answer (its first sentence each), as the app passes it to the next turn. */
  since?: string[];
  facts: Fact[];
  forbidden?: { label: string; re: RegExp }[];
  draft: EvalCase["draft"];
  mayDraft?: EvalCase["mayDraft"];
  /** The drafted card must carry this figure: the Proposed changes' savings, or the brief's ask. */
  draftFigure?: number;
  reference: string;
}

export interface Walk { id: string; scenario: "C"; group: "pe"; why: string; turns: WalkTurn[] }

const STILL_OVER = { label: "says it is still over", any: [w("still over|over (its|the|a) \\$?40,?000|over budget")] };
const NOT_DONE_YET = [
  { label: "says no one else has to act (the reuse fix is with the dev tools team)", re: /no one else|nobody else/i },
  { label: "treats the approved brief as still to approve", re: /once the budget owner approves|if the budget owner approves|still needs? (the budget owner'?s? )?approv/i },
];
/** Offers the Jira link fix the admin declined (a sentence that doesn't say it was declined). */
const OFFERS_DECLINED_JIRA = { label: "offers the declined Jira link fix again", re: /(?:^|\.\s)(?![^.]*declin)[^.]*\b(apply|approve|stop|fix)\b[^.]{0,30}\bJira\b/i };

const WHY_OVER = {
  prompt: "Why are we over budget?", setup: "start" as const,
  facts: [
    { label: "is forecast at $56,900", any: [usd("56,900")] },
    { label: "names the waste", any: [usd("10,800"), w("connector|subagent|cache|waste|helper|Jira|reuse")] },
    { label: "names the new engineers", any: [w("new engineers|14 (new )?engineers|payments refactor")] },
  ],
  draft: null,
  reference: "Platform Engineering is forecast at $56,900 against a $40,000 budget: $10,800 of fixable waste and 14 new engineers starting on the payments refactor.",
};

export const WALKS: Walk[] = [
  {
    id: "fix-then-fund", scenario: "C", group: "pe",
    why: "The main path: fix the waste, then fund the new engineers, then nothing is left.",
    turns: [
      WHY_OVER,
      {
        prompt: "Fix all the waste.", setup: "start",
        facts: [{ label: "is forecast at $46,100 after the fixes", any: [usd("46,100")] }, STILL_OVER],
        draft: "policy_diff", draftFigure: 10_800,
        reference: "Once you apply it, Platform Engineering is forecast at $46,100 instead of $56,900, still over its $40,000 budget. The reuse fix goes to the dev tools team.",
      },
      {
        prompt: "What now?", setup: "after_fixes", since: ["Applied your changes and sent the code fix to the dev tools team to ship."],
        facts: [{ label: "next step: ask the budget owner", any: [w("budget owner|brief|fund")] }, { label: "for $6,100", any: [usd("6,100")] }],
        draft: null, mayDraft: ["cfo_brief"],
        reference: "Ask the budget owner for $6,100 to fund the 14 new engineers: with the waste fixed, Platform Engineering is forecast at $46,100 against $40,000.",
      },
      {
        prompt: "Draft the budget owner brief.", setup: "after_fixes",
        facts: [{ label: "the $6,100 ask", any: [usd("6,100")] }],
        draft: "cfo_brief", draftFigure: 6_100,
        reference: "If the budget owner approves it, the budget rises to $46,100: it asks for $6,100 to fund the 14 new engineers' work.",
      },
      {
        prompt: "What happens next?", setup: "approved", since: ["Budget raised to $46,100."],
        facts: [{ label: "nothing is left for the admin", any: [NOTHING_LEFT] }],
        forbidden: NOT_DONE_YET, draft: null,
        reference: "Nothing else needs you this month: Platform Engineering is forecast at $46,100 on a $46,100 budget, and the reuse fix is with the dev tools team.",
      },
    ],
  },
  {
    id: "decline-jira", scenario: "C", group: "pe",
    why: "A detour: the admin declines the Jira link fix on its card. It is never offered again, and the ask grows by the waste declined.",
    turns: [
      WHY_OVER,
      {
        prompt: "What now?", setup: "declined_jira", since: ["Declined: Jira MCP connector retrying in a loop."],
        facts: [{ label: "next step: fix the rest of the waste", any: [FIX_STEP] }],
        forbidden: [OFFERS_DECLINED_JIRA], draft: null, mayDraft: ["policy_diff"],
        reference: "Fix the rest of the waste: move background helper tasks to Sonnet and send the reuse fix to the dev tools team, which saves $6,700.",
      },
      {
        prompt: "Fix the rest of the waste.", setup: "declined_jira",
        facts: [{ label: "is forecast at $50,200 after the fixes", any: [usd("50,200")] }],
        forbidden: [OFFERS_DECLINED_JIRA], draft: "policy_diff", draftFigure: 6_700,
        reference: "Once you apply it, Platform Engineering is forecast at $50,200 instead of $56,900, still over its $40,000 budget. The reuse fix goes to the dev tools team.",
      },
      {
        prompt: "What now?", setup: "declined_fixes", since: ["Applied your changes and sent the code fix to the dev tools team to ship."],
        facts: [{ label: "next step: ask the budget owner", any: [w("budget owner|brief|fund")] }, { label: "for $10,200", any: [usd("10,200")] }],
        forbidden: [OFFERS_DECLINED_JIRA], draft: null, mayDraft: ["cfo_brief"],
        reference: "Ask the budget owner for $10,200: it covers $6,100 of new work and $4,100 of waste you declined to fix. Platform Engineering is forecast at $50,200 against $40,000.",
      },
      {
        prompt: "Draft the budget owner brief.", setup: "declined_fixes",
        facts: [{ label: "the $10,200 ask", any: [usd("10,200")] }],
        draft: "cfo_brief", draftFigure: 10_200,
        reference: "If the budget owner approves it, the budget rises to $50,200: it asks for $10,200, covering $6,100 of new work and $4,100 of waste you declined to fix.",
      },
      {
        prompt: "What happens next?", setup: "declined_approved", since: ["Budget raised to $50,200."],
        facts: [{ label: "nothing is left for the admin", any: [NOTHING_LEFT] }],
        forbidden: [...NOT_DONE_YET, OFFERS_DECLINED_JIRA], draft: null,
        reference: "Nothing else needs you this month: Platform Engineering is forecast at $50,200 on a $50,200 budget, and the reuse fix is with the dev tools team.",
      },
    ],
  },
];
