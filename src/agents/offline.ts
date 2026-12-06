// Offline answers for questions (no Claude call): built from the engine's numbers and the FAQ, scoped to what was asked.
import { isAdvanced, isDeclined } from "@/engine";
// Used when Offline replay is on, and as the fallback when a live chat run fails. Drafts only one thing: the budget
// owner brief for an amount the admin names ("make it $7,000"), as Claude does live.
import {
  agentsOf, budgetAsk, declinedWaste, newWorkFunding, breakdown, confidenceOf, dayInfo, draftCfoBrief, findUser, WORKSTREAMS, workstreamPaces, draftOverride, draftRebalance, driverEffects, forecast, GROUP_IDS, GROUPS,
  headline, kpis, MAX_TARGET_CHANGE, newWorkAsk, ownerOf, rebalancePlan, recoveryOf, throttle, unfundedOver, waitingOnOwner,
  type DemoState, type Driver, type GroupId, type GroupSelection, isProtected, memberProjections, overLimitOf, pacing, pacingHealth, evidenceAge, PACE_STEP_LABEL, TODAY } from "@/engine";
import { bestSection, firstSentences, sections } from "@/knowledge/knowledge";
import type { AgentRequest } from "./types";
import { nextAction } from "@/state/nextAction";
import { recapOf, whatNext } from "@/state/recap";

/** The next step in plain words, so every answer ends with what to do. */
function nextStep(s: DemoState, sel: GroupSelection): string {
  const n = nextAction(s, sel);
  if (n.verdict === "fix") return " Next step: fix the waste.";
  if (n.cta) return ` Next step: ${n.cta.label.charAt(0).toLowerCase() + n.cta.label.slice(1)}.`;
  if (n.verdict === "waiting") return " Next step: wait for the dev tools team to ship the cache fix.";
  return "";
}

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const usd100 = (n: number) => usd(Math.round(n / 100) * 100);
/** "already over" when the day has passed, otherwise "over by day 22". */
const overBy = (day: number) => (day <= TODAY ? "already over" : `over by day ${day}`);
const name = (g: GroupSelection) => (g === "all" ? "All teams" : GROUPS[g].name);

export interface OfflinePlan {
  /** Engine tools to run first, so the steps shown are real. */
  calls: { tool: string; input: Record<string, unknown> }[];
  text: string;
}

function allDrivers(s: DemoState): { d: Driver; g: GroupId; fixed: boolean }[] {
  return GROUP_IDS.flatMap((g) => driverEffects(s, g).map((e) => ({ d: e.driver, g, fixed: e.fixed })));
}

/** The team a question is about: the selected one, or the team with problems when viewing all teams. */
function focus(s: DemoState, sel: GroupSelection): GroupId {
  if (sel !== "all") return sel;
  return GROUP_IDS.find((g) => driverEffects(s, g).length > 0) ?? "pe";
}

/** A driver label mid-sentence: "Prompt cache…" becomes "prompt cache…", but "Jira", "Claude Code" and "SOC 2" keep their capitals. */
const lc = (label: string) => label.replace(/^(Prompt|Planned)\b/, (w) => w.toLowerCase());

/** A driver's figure in a list: the new engineers by what it takes to fund them (the card's and brief's figure), every
 *  other driver by what it adds from today to month end. */
const figureOf = (s: DemoState, e: { driver: Driver; forward: number }) =>
  e.driver.cohort === "new" ? (newWorkFunding(s) > 0 ? `${usd(newWorkFunding(s))} to fund` : "funded") : usd(e.forward);

function aboutDriver(s: DemoState, d: Driver, fixed: boolean): string {
  const c = confidenceOf(d);
  if (d.kind === "waste") {
    const owner = ownerOf(d.id);
    const state = fixed ? "It is already fixed." : waitingOnOwner(s, d.id) ? `The fix is with ${owner!.short}; it counts once they ship it.` : owner ? `The fix belongs to ${owner.short}, so Fix it drafts a hand-off.` : "Fix it drafts the change for you to approve.";
    // From today forward only (CALCS.md section 10): what it adds from today to month end, and what the fix saves, as the card shows.
    const saves = recoveryOf(d);
    const why = saves >= d.forward ? "" : d.id === "a-subagents" ? " (Sonnet redoes a few tasks)" : d.id === "a-cache" ? " (reuse comes back most of the way, not all of it)" : "";
    return `${d.plain ?? d.label} adds ${usd(d.forward)} from today to month end, and fixing it saves ${saves >= d.forward ? "all of it" : `${usd(saves)}${why}`}. ${c.level} confidence: ${c.reason} ${state}`;
  }
  const results = `${(d.plainEvidence ?? d.evidence).slice(0, 2).join(", ")}. ${c.level} confidence: ${c.reason}`;
  // The new engineers: what it takes to fund them, the figure the card, headline and brief give.
  if (d.cohort === "new") {
    const need = newWorkFunding(s);
    // With waste declined the card asks for more than the new work: say the same split the brief gives.
    const declined = declinedWaste(s);
    if (need > 0 && declined > 0) return `We need ${usd(budgetAsk(s))}: ${usd(need)} to fund the ${d.plain ?? d.label} and ${usd(declined)} of waste you declined to fix. Their work is producing results: ${results}`;
    return need > 0 ? `We need ${usd(need)} to fund the ${d.plain ?? d.label}, and their work is producing results: ${results}`
      : `The ${d.plain ?? d.label} are funded, and their work is producing results: ${results}`;
  }
  return `${d.plain ?? d.label} adds ${usd(d.forward)} from today to month end, and it is producing work: ${results}`;
}

/** The amount in "make it $7,000", "ask for $2k instead", "request $6,500": an instruction naming a figure, not a what-if. */
export function namedAmount(p: string): number | null {
  const t = p.trim().toLowerCase();
  // A question is a what-if, not an instruction: "what would a $3,000 increase do instead?"
  if (t.endsWith("?") || /^(what|how|would|could|should|why|if|is|does|can)\b/.test(t)) return null;
  if (!/^(please\s+)?(make it|change it to|set it to|raise it to|ask for|request|go with|draft (it|the brief|a brief) for)\b|\binstead\b/.test(t)) return null;
  return dollars(t);
}

/** The first dollar figure in the text: "$7,000", "$2k". */
function dollars(t: string): number | null {
  const m = t.match(/\$\s?(\d[\d,]*(?:\.\d+)?)\s*(k\b)?/i);
  const n = m ? Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1) : 0;
  return n > 0 ? n : null;
}

/** "Draft that" after a question about an amount ("what would a $3,000 increase do?"): the amount asked about. */
export function amountFromPrevious(p: string, previous?: { q: string }): number | null {
  if (!previous || !/^(ok[,.]?\s+|yes[,.]?\s+)?(please\s+)?(draft|do|go with|ask for|request)\s+(that|it|this|that one)[.!]?$/.test(p.trim().toLowerCase())) return null;
  return /budget|increase|raise|ask for|request|brief/i.test(previous.q) ? dollars(previous.q) : null;
}

const DRAFT_Q = /why these changes|why this change|why this amount|risk if i approve|budget owner says no|only approve part/;

/** A live summary of a draft, used when a recorded run's wording no longer matches the numbers. */
/**
 * What a replayed draft does, from today's numbers, when the recorded wording no longer matches them.
 * A fix draft is described from its own rows, so a one-fix draft never talks about the others.
 */
export function freshSummary(s: DemoState, kind: string, art?: { kind: string; groupId?: GroupId; rows?: { driverId: string; savings: number }[] }): string {
  if (art?.kind === "policy_diff" && art.rows?.length && art.groupId) {
    const g = art.groupId;
    const label = (id: string) => { const d = driverEffects(s, g).find((e) => e.driver.id === id)?.driver; return lc(d ? d.plain ?? d.label : id); };
    const mine = art.rows.filter((r) => !ownerOf(r.driverId));
    const theirs = art.rows.filter((r) => ownerOf(r.driverId));
    const owner = theirs.length ? ownerOf(theirs[0].driverId)! : null;
    const after = forecast({ ...s, appliedFixes: [...s.appliedFixes, ...art.rows.map((r) => r.driverId)] }, g).p50;
    if (mine.length)
      return `It ${mine.map((r) => doesOf(r.driverId, label(r.driverId))).join(" and ")}.${owner ? ` Fixing ${label(theirs[0].driverId)} is a code change, so it goes to ${owner.short}, and it counts as saved once sent.` : ""} With ${art.rows.length > 2 ? "all of them" : art.rows.length > 1 ? "both" : "that"}, ${GROUPS[g].name} is forecast at ${usd100(after)}.`;
    if (owner) {
      const what = label(theirs[0].driverId);
      return `${what.charAt(0).toUpperCase()}${what.slice(1)}. The fix is a code change, so it goes to ${owner.short}. It saves ${usd(theirs[0].savings)}, counted as soon as it is sent.`;
    }
  }
  return draftAnswer(s, "", kind);
}

/** What applying a fix does, in plain words. */
const DOES: Record<string, string> = {
  "a-connector": "stops the Jira link retrying after 3 failures",
  "a-subagents": "moves helper tasks from Opus to Sonnet",
};
const doesOf = (id: string, label: string) => DOES[id] ?? `fixes ${label}`;

/** Whether pacing leaves anyone on the team alone because their work is producing results (the new engineers). */
const protects = (s: DemoState, g: GroupId) => memberProjections(s, g).some((m) => isProtected(s, g, m));

/** The fixes in the draft the question is about, from its id ("pd-a-connector+a-cache"); none when it isn't known. */
const draftIds = (ctx: string) => ctx.match(/"id":"pd-([^"]+)"/)?.[1]?.split("+");

function draftAnswer(s: DemoState, p: string, kind: string, ids?: string[]): string {
  const g: GroupId = "pe";
  if (kind === "policy_diff") {
    // The draft's own fixes when known (a Jira-only draft isn't about Opus), else every open one.
    const open = driverEffects(s, g).filter((e) => e.driver.kind === "waste" && !e.fixed && !waitingOnOwner(s, e.driver.id) && !isDeclined(s, e.driver.id) && (!ids || ids.includes(e.driver.id))).map((e) => e.driver);
    const mine = open.filter((d) => !ownerOf(d.id));
    const theirs = open.filter((d) => ownerOf(d.id));
    const after = forecast({ ...s, appliedFixes: [...s.appliedFixes, ...open.map((d) => d.id)] }, g).p50;
    if (/risk/.test(p)) {
      const ids = open.map((d) => d.id);
      // Undo reverses what the admin applies; a code fix sent to its owner is theirs to ship.
      return `Low. Each change ${theirs.length ? "you apply " : ""}can be undone${ids.includes("a-subagents") ? ", and Opus stays available when asked for" : ""}.`;
    }
    if (/part/.test(p)) return `Each row stands on its own: ${open.map((d) => `${lc(d.plain ?? d.label)} saves ${usd(recoveryOf(d))}`).join(", ")}. Tell me which to leave out and I will redraft it.`;
    // "Why these changes?": what shows each one is waste (its card's facts). What they do is the draft's own reply.
    if (/\bwhy\b/.test(p)) {
      // Each fix with the first and last facts on its card ("Jira link stuck retrying: 9,400 retries since day 14, the
      // Jira login is being refused"), in one sentence so the answer stays within three sentences and 70 words.
      const two = (e: string[]) => (e.length > 1 ? [e[0], e[e.length - 1]] : e).join(", ");
      const name = (t: string, i: number) => (i === 0 || /^(Jira|Claude)\b/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));
      const facts = open.map((d, i) => `${name(d.plain ?? d.label, i)}: ${two(d.plainEvidence ?? d.evidence)}`);
      return `${facts.join("; ")}. With ${open.length > 2 ? "all of them" : open.length > 1 ? "both" : "that"}, ${GROUPS[g].name} is forecast at ${usd100(after)}.`;
    }
    return `It ${mine.map((d) => doesOf(d.id, lc(d.plain ?? d.label))).join(" and ")}.${theirs.length ? ` Fixing ${lc(theirs[0].plain ?? theirs[0].label)} is a code change, so it goes to ${ownerOf(theirs[0].id)!.short}, and it counts as saved once sent.` : ""} With ${open.length > 2 ? "all of them" : open.length > 1 ? "both" : "that"}, ${GROUPS[g].name} is forecast at ${usd100(after)}.`;
  }
  if (kind === "rebalance_plan") {
    const r = draftRebalance(s, g);
    if (/risk/.test(p)) { const rp = rebalancePlan(s, g); return `Low. Budget moves between workstreams, never people, and no workstream's target changes by more than ${Math.round(MAX_TARGET_CHANGE * 100)}% (the largest is ${rp.largestChange.name} at ${Math.round(rp.largestChange.share * 100)}%). The donors keep enough to finish their month.`; }
    return `It moves ${usd(r.moved)} of unused budget to ${r.recipientName}, so work at risk drops from ${usd(r.throttledBefore)} to ${usd(r.throttledAfter)}. The budget comes from workstreams that have used less than half their target, and it is not taken back before the 30-day check.`;
  }
  if (kind === "governed_override") {
    const o = draftOverride(s, g);
    if (/risk/.test(p)) return "The approval, its reason and funding source are recorded in Activity, and the approval rate is visible to the budget owner, so it stays accountable.";
    return `The ${o.driverLabel.replace(/^Planned /, "")} was planned, so approving it counts its ${usd(o.amount)} as expected spend rather than a problem to fix. Check the suggested reason and source, then approve.`;
  }
  const b = draftCfoBrief(s, g);
  if (/risk|says no/.test(p)) return `If the budget owner says no, ${GROUPS[g].name} stays ${usd100(b.p50 - b.currentBudget)} over budget. The new engineers' work is protected, so it keeps running; the rest of the team's runs stay slowed.`;
  const declinedW = b.declinedWaste ?? 0;
  if (/amount/.test(p) && b.requested > 0) return declinedW > 0
    ? `It's the forecast once the other waste is fixed, ${usd(b.newBudget)}, minus the ${usd(b.currentBudget)} budget. That includes ${usd(declinedW)} of waste you declined to fix.`
    : `It's the forecast once all the waste is fixed, ${usd(b.newBudget)}, minus the ${usd(b.currentBudget)} budget.`;
  // Short: the brief itself carries the detail.
  if (b.requested <= 0) return `No increase needed: ${GROUPS[g].name}'s budget covers its forecast.`;
  const growth = driverEffects(s, g).find((e) => e.driver.kind === "growth" && e.driver.cohort === "new");
  const what = growth ? `the ${growth.driver.plain?.match(/^\d+ new engineers/)?.[0] ?? "new engineers"}' work` : "the new work";
  if (declinedW > 0) return b.fund > declinedW
    ? `Here's the brief: ${usd(b.requested)}, ${usd(b.fund - declinedW)} for ${what} and ${usd(declinedW)} of waste you declined to fix.`
    : `Here's the brief: ${usd(b.requested)}, all of it waste you declined to fix.`;
  return `Here's the brief: ${usd(b.requested)} to fund ${what}.`;
}

/** Which waste fix a typed question names, by everyday words for it. */
const FIX_WORDS: [string, RegExp][] = [
  ["a-connector", /connector|jira|retr(y|ies)/],
  ["a-subagents", /subagent|helper|opus|sonnet|routing|model/],
  ["a-cache", /cache|reus|cached setup|saved context|hook|setup/],
];
const namedFix = (p: string) => FIX_WORDS.find(([, re]) => re.test(p))?.[0];
/** Words that make a question about this app; anything without them is out of scope. */
const IN_SCOPE = /spend|budget|forecast|\bover\b|waste|fix|cost|\$|team|engineer|\bruns?\b|slow|limit|pac|model|opus|sonnet|haiku|claude|agent|cache|connector|jira|rule|draft|approve|declin|fund|owner|month|\bday\b|user|\bwho\b|\bwhy\b|what if|confidence|recommend|saving|save|money|usage|token|offline|replay/;

const ALIASES: [RegExp, string, string][] = [
  [/\bcaps?\b|\bcapp(?:ed|ing)\b|hard limits?|cut (?:people|them|everyone) off/, "Why pacing instead of caps?", ""],
  [/\bcfo\b|\bfinance\b/, "What is a budget owner brief?", "Use the budget owner brief: "],
];

/** Why a team is over, its parts adding up to the overage ("It comes from $10,800 of fixable waste and new work…").
 *  The Offline answer and Live's explain_overage (why_over) say it alike. */
export function overageOf(s: DemoState, g: GroupId): { text: string; askShown: boolean; declinedW: number } {
  const k = kpis(s, g);
  // Name each growth driver with its own figure: a sum would be a number no tool returned.
  // The new engineers' figure is what is left of their work once all the waste is fixed, when that is smaller (spare budget covers a little).
  // A declined fix stays in the forecast: it is its own part of the overage, and the new engineers' share of the ask is
  // what is left without it (else the parts don't add up: $8,700 + $6,200 of $16,900 over).
  const declinedW = breakdown(s, g).rows.filter((r) => r.side === "fix" && r.state === "declined" && r.driver.kind === "waste").reduce((t, r) => t + r.recoverable, 0);
  const ask0 = g === "pe" ? newWorkAsk(s) : null;
  const ask = ask0 != null ? ask0 - declinedW : null;
  let askShown = false;
  const funded = new Set(breakdown(s, g).rows.filter((r) => r.state === "funded").map((r) => r.driver.id));
  const growth = driverEffects(s, g).filter((e) => e.driver.kind === "growth" && !funded.has(e.driver.id)).map((e) => `${lc(e.driver.plain ?? e.driver.label)} (${e.driver.id === "b-newhires" && ask != null && ask >= 100 && ask <= e.driver.forward && (askShown = true) ? `${usd100(ask)} once all the waste is fixed` : figureOf(s, e)}${s.overrides.includes(e.driver.id) ? ", approved as planned" : ""})`);
  const parts = [k.fixableWaste > 0 && `${usd(k.fixableWaste)} of fixable waste`, declinedW > 0 && `${usd(declinedW)} of waste you declined to fix`, k.waitingOnOwner > 0 && `${usd(k.waitingOnOwner)} waiting on the dev tools team`, growth.length > 0 && `new work that is producing results: ${growth.join(", ")}`].filter((x): x is string => !!x);
  const list = parts.length < 3 ? parts.join(" and ") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
  return { text: `It comes from ${list}.`, askShown, declinedW };
}

export function offlinePlan(req: AgentRequest): OfflinePlan {
  const s = req.demo;
  const sel = req.group;
  const p = req.prompt.toLowerCase();
  const ctx = req.pinned.join(" ");
  const g = focus(s, sel);
  const f = forecast(s, g);
  const k = kpis(s, g);
  const t = throttle(s, g);
  const base: OfflinePlan["calls"] = [{ tool: "get_forecast", input: { group: g } }, { tool: "list_drivers", input: { group: g } }];
  const plan = (text: string, calls = base): OfflinePlan => ({ calls, text });

  // "Make it $7,000", "ask for $2,000 instead", or "draft that" after asking about an amount: the brief for that
  // amount, once funding is the step.
  const amount = namedAmount(p) ?? amountFromPrevious(p, req.previous);
  if (amount && nextAction(s, "pe").verdict === "fund") {
    const b = draftCfoBrief(s, "pe", amount);
    const full = b.full ?? b.requested;
    const text = b.requested > full ? `Here's the brief for ${usd(b.requested)}: the ${usd(full)} needed once every fix is in, and ${usd(b.requested - full)} more.`
      : b.requested < full ? `Here's the brief for ${usd(b.requested)}. With it, the team stays ${usd(full - b.requested)} over budget once every fix is in.`
      : `Here's the brief for ${usd(b.requested)}, what is needed once every fix is in.`;
    return plan(text, [{ tool: "get_evidence", input: { group: "pe" } }, { tool: "draft_cfo_brief", input: { amount } }]);
  }

  // A figure named once the budget covers the forecast (after the walkthrough's brief): nothing is left to ask for.
  if (amount && !nextAction(s, "pe").cta && forecast(s, "pe").p50 <= forecast(s, "pe").pool)
    return plan(`${GROUPS.pe.name} is on budget: forecast ${usd100(forecast(s, "pe").p50)} on a ${usd(forecast(s, "pe").pool)} budget, so there is nothing left to ask for.`, [{ tool: "get_forecast", input: { group: "pe" } }]);

  // "Leave out the Jira link": the changes redrafted without it, as "What if I only approve part of it?" offers.
  // "Put the Jira fix back in" after leaving it out: redrafted with it, keeping out anything else the last message left out.
  const instruction = !p.trim().endsWith("?") && !/^(what|how|would|could|should|why|if|is|does|can)\b/.test(p.trim());
  const LEAVE_OUT = /\b(leave out|leave off|without|skip|drop|except|exclude)\b/;
  const openFixes = () => driverEffects(s, "pe").filter((e) => e.driver.kind === "waste" && !e.fixed && !isDeclined(s, e.driver.id)).map((e) => e.driver);
  const names = (d: { id: string }, text: string) => !!FIX_WORDS.find(([id]) => id === d.id)?.[1].test(text);
  const redraft = (lead: string, keep: ReturnType<typeof openFixes>) => {
    const mine = keep.filter((d) => !ownerOf(d.id)), theirs = keep.filter((d) => ownerOf(d.id));
    const after = forecast({ ...s, appliedFixes: [...s.appliedFixes, ...keep.map((d) => d.id)] }, "pe").p50;
    const does = [mine.length && `it ${mine.map((d) => doesOf(d.id, lc(d.plain ?? d.label))).join(" and ")}`, theirs.length && `${lc(theirs[0].plain ?? theirs[0].label)} goes to ${ownerOf(theirs[0].id)!.short}`].filter(Boolean).join(", and ");
    return plan(`${lead}: ${does}. With ${keep.length > 2 ? "all three" : keep.length > 1 ? "both" : "that"}, ${GROUPS.pe.name} is forecast at ${usd100(after)}.`,
      [{ tool: "list_drivers", input: { group: "pe" } }, { tool: "draft_policy_diff", input: { driver_ids: keep.map((d) => d.id) } }]);
  };
  if (instruction && LEAVE_OUT.test(p)) {
    const open = openFixes();
    const out = open.filter((d) => names(d, p));
    const keep = open.filter((d) => !out.includes(d));
    if (out.length && keep.length) return redraft(`Leaving out the fix for ${out.map((d) => lc(d.plain ?? d.label)).join(" and ")}`, keep); // "Without Claude redoing work..." read backwards (round 37)
  }
  if (instruction && /\bput\b.*\bback\b|\bback in\b|\badd\b.*\bback\b|\binclude\b/.test(p)) {
    const open = openFixes();
    const back = open.filter((d) => names(d, p));
    const prev = req.previous?.q.toLowerCase() ?? "";
    const stillOut = LEAVE_OUT.test(prev) ? open.filter((d) => !back.includes(d) && names(d, prev)) : [];
    if (back.length) return redraft(`With ${back.map((d) => lc(d.plain ?? d.label)).join(" and ")} back in`, open.filter((d) => !stillOut.includes(d)));
  }
  // "Fix everything", "fix all of them" after leaving some out: every open fix again.
  if (instruction && /\b(fix|draft|do|apply|include)\b.*\b(all|everything|every)\b|\ball (three|of (it|them)|the (fixes|changes))\b/.test(p)) {
    const open = openFixes();
    if (open.length > 1) return redraft(open.length > 2 ? "All three fixes" : "Both fixes", open);
  }

  if (DRAFT_Q.test(p)) {
    const kind = ctx.match(/Draft waiting: (\w+)/)?.[1] ?? (s.scenarioId === "B" || (s.scenarioId === "C" && kpis(s, "pe").fixableWaste === 0) ? (isAdvanced() ? "rebalance_plan" : "cfo_brief") : "policy_diff");
    // Figures about "after you approve" come from a real what-if step, not arithmetic in this file.
    // Every open fix, the owner's included: a fix sent to its owner counts as saved.
    const ids = draftIds(ctx);
    const mine = driverEffects(s, "pe").filter((e) => e.driver.kind === "waste" && !e.fixed && !waitingOnOwner(s, e.driver.id) && !isDeclined(s, e.driver.id) && (!ids || ids.includes(e.driver.id))).map((e) => e.driver.id);
    const sim = kind === "policy_diff" ? [{ tool: "simulate_policy", input: { group: "pe", apply_fixes: mine } }]
      : kind === "rebalance_plan" ? [{ tool: "simulate_policy", input: { group: "pe", rebalance: true } }]
      // "If the budget owner says no" checks the forecast with nothing approved, not with the new budget.
      : kind === "cfo_brief" ? [{ tool: "simulate_policy", input: /says no/.test(p) ? { group: "pe" } : { group: "pe", new_budget: draftCfoBrief(s, "pe").newBudget } }, { tool: "get_evidence", input: { group: "pe" } }] : [];
    return plan(draftAnswer(s, p, kind, ids), [...base, ...sim]);
  }

  const wsQ = req.prompt.match(/follow up on workstream: (.+?)\.?$/i)?.[1];
  if (wsQ) {
    const w = WORKSTREAMS.find((x) => x.name.toLowerCase() === wsQ.toLowerCase());
    if (w) {
      const p = workstreamPaces(s, w.groupId).find((x) => x.ws.id === w.id)!;
      const calls: OfflinePlan["calls"] = [{ tool: "get_workstream", input: { workstream: w.name } }];
      const inside = driverEffects(s, w.groupId).filter((e) => e.driver.workstreamId === w.id && !e.fixed);
      const over = p.landing > p.target;
      const lead = `${w.name} is forecast at ${usd(p.landing)} against its ${usd(p.target)} target${over ? "" : ", within it"}${p.membersBlocked ? `, and ${p.membersBlocked} people would go over their monthly limit` : ""}.`;
      const blocked = "";
      const why = inside.length ? ` Driving it: ${inside.map((e) => `${lc(e.driver.plain ?? e.driver.label)} (${figureOf(s, e)})`).join(", ")}.` : " Nothing unusual is driving it.";
      const age = evidenceAge(s, w.id);
      const conf = age.isNew ? ` It is new (${age.label}), so its forecast leans on the team average, and budget moved to it is not taken back before its 30-day check.` : "";
      return plan(`${lead}${why}${blocked}${conf}`.trim(), calls);
    }
  }

  const agentQ = req.prompt.match(/follow up on agent: (.+?)\.?$/i)?.[1];
  if (agentQ) {
    const calls: OfflinePlan["calls"] = [{ tool: "list_agents", input: { group: sel } }];
    const hit = allDrivers(s).find((x) => [x.d.label, x.d.plain].some((l) => l?.toLowerCase() === agentQ.toLowerCase()));
    if (hit) return plan(aboutDriver(s, hit.d, hit.fixed), [...calls, ...base]);
    const row = agentsOf(s, sel).find((x) => x.label.toLowerCase() === agentQ.toLowerCase());
    if (row) return plan(`${row.label} on ${row.team} is forecast at ${usd(row.landing)} this month, in line with its usual pattern. It is normal automation, so there is nothing to fix.`, calls);
  }

  const userQ = req.prompt.match(/follow up on (?!agent:)(.+?)$/i)?.[1];
  if (userQ) {
    const u = findUser(s, userQ.trim());
    if (u) {
      const calls: OfflinePlan["calls"] = [{ tool: "get_user", input: { user: u.name } }];
      const pm = pacing(s, u.groupId).members.find((m) => m.id === u.id);
      const o = pm ? null : overLimitOf(s, u);
      if (o === "funded") return plan(`${u.name} is forecast at ${usd(u.landing)} against a ${usd(u.limit)} limit, and the added budget covers their work, so nothing is slowed (a plain monthly limit would have cut them off on day ${u.blockDay}).${nextStep(s, u.groupId)}`, calls);
      if (o === "on-budget") return plan(`${u.name} is forecast at ${usd(u.landing)} against a ${usd(u.limit)} limit, but ${u.team} is within its budget, so nothing is slowed (a plain monthly limit would cut them off on day ${u.blockDay}).`, calls);
      if (o === "protected") return plan(`${u.name} is forecast at ${usd(u.landing)} against a ${usd(u.limit)} limit, but their work is producing results, so other spend is slowed first (a plain monthly limit would cut them off on day ${u.blockDay}).${nextStep(s, u.groupId)}`, calls);
      if (!pm) return plan(`${u.name} has spent ${usd(u.spent)} so far and is forecast at ${usd(u.landing)}, under the ${usd(u.limit)} monthly limit. Nothing to do.`, calls);
      if (u.blockDay === null) return plan(`${u.name} is forecast at ${usd(u.landing)}, under the ${usd(u.limit)} monthly limit. About ${Math.round(pm.trim * 100)}% of their runs from day ${TODAY + 1} move to a cheaper model, take a short wait, or are held a few hours.`, calls);
      if (pm.step === "rationed") {
        const growth = driverEffects(s, u.groupId).find((e) => e.driver.kind === "growth" && WORKSTREAMS.find((w) => w.id === e.driver.workstreamId)?.name === u.workstream);
        const why = growth ? `Their work is producing results (${(growth.driver.plainEvidence ?? growth.driver.evidence)[0]}), so fund it.` : "Check what their work is producing before raising the limit.";
        return plan(`${u.name} is forecast at ${usd(u.landing)} against a ${usd(u.limit)} limit, so a plain monthly limit would cut them off on day ${u.blockDay}; Claude slows about ${Math.round(pm.trim * 100)}% of their runs instead. ${why}`, calls);
      }
      if (pm.step !== "blocked") return plan(`${u.name} is forecast at ${usd(u.landing)} against a ${usd(u.limit)} limit. A plain monthly limit would cut them off on day ${u.blockDay}; Claude slows about ${Math.round(pm.trim * 100)}% of their runs from day ${TODAY + 1} instead (${PACE_STEP_LABEL[pm.step].toLowerCase()}).`, calls);
      const growth = driverEffects(s, u.groupId).find((e) => e.driver.kind === "growth" && WORKSTREAMS.find((w) => w.id === e.driver.workstreamId)?.name === u.workstream);
      const why = growth ? `Their work is producing results (${(growth.driver.plainEvidence ?? growth.driver.evidence).slice(0, 2).join(", ")}), so fund it rather than slow it.` : "Check what their work is producing before raising the limit.";
      return plan(`${u.name} is forecast at ${usd(u.landing)} against a ${usd(u.limit)} limit and is stopped for the month. ${why}`, calls);
    }
  }

  const about = req.prompt.match(/tell me about this: (.+?)\.?$/i)?.[1];
  if (about) {
    const hit = allDrivers(s).find((x) => [x.d.label, x.d.plain].some((n) => n?.toLowerCase() === about.toLowerCase()));
    if (hit) return plan(aboutDriver(s, hit.d, hit.fixed));
  }

  const day = Number(p.match(/day (\d+)/)?.[1] ?? 0);
  if (day >= 1 && day <= 30) {
    const d = dayInfo(s, sel, day);
    const calls: OfflinePlan["calls"] = [{ tool: "get_day", input: { day, group: sel } }];
    const started = allDrivers(s).find((x) => x.d.startDay === day && (sel === "all" || x.g === sel));
    if (started) return plan(`Day ${day}: ${aboutDriver(s, started.d, started.fixed)}`, [...calls, ...base]);
    const spent = d.past ? `${name(sel)} spent ${usd(d.spend)} on day ${day}, ${usd(d.cumulative)} to date.` : `${name(sel)} is forecast to spend about ${usd(d.spend)} on day ${day}, ${usd(d.cumulative)} to date by then.`;
    if (d.blocked) return plan(`${spent} ${d.blocked} engineers reach their monthly limit that day. Their work is producing results, so other spend is slowed first; funding it covers the overrun.`, calls);
    return plan(`${spent} Nothing unusual started that day.`, calls);
  }

  if (/pacing.*(good|work|tell)|how do we know|pacing health|health tab|is pacing better/.test(p)) {
    const h = pacingHealth();
    const row = (id: string) => h.rows.find((x) => x.metric.id === id)!.average;
    const pc = (v: number) => `${Math.round(v * 100)}%`;
    const [band, re, cut] = ["forecastInBand", "reshuffle", "fundedCut"].map(row);
    return plan(
      `Over the last six months (${h.months[0]} to ${h.months[h.months.length - 1]}), month-end spend landed inside the forecast range ${pc(band.pacing)} of the time, against a target of about 80%. ` +
      `About ${pc(re.pacing)} of the budget moved between workstreams each month, and ${cut.pacing === 0 ? "no funded workstream was cut the next month" : "funded workstreams were rarely cut the next month"}. ` +
      `The Health tab shows each month.`,
      [{ tool: "get_pacing_health", input: {} }],
    );
  }

  if (/slow.*(instead|down)|instead of block|cheaper model|defer|spend slowed/.test(p)) {
    const pc = pacing(s, g);
    if (!pc.members.length) return plan(`Nothing on ${GROUPS[g].name} needs slowing this month.`, [...base, { tool: "get_evidence", input: { group: g } }]);
    return plan(
      `From today to month end, Claude slows about ${usd100(pc.split.cheaper + pc.split.deferred + pc.split.held)} of the team's runs: about ${usd100(pc.split.cheaper)} move to a cheaper model, ${usd100(pc.split.deferred)} take a short wait and ${usd100(pc.split.held)} are held a few hours, spread evenly over those days and ${protects(s, g) ? "across everyone except the new engineers, whose work is protected" : "across the team"}. ` +
      (pc.blocked ? "A few runs still hit a hard stop as a last resort." : "Nobody is cut off this month.") + nextStep(s, sel),
      [...base, { tool: "get_evidence", input: { group: g } }],
    );
  }

  if (/confidence grow|own data|precision|how sure|team average|protected ramp/.test(p)) {
    const w = WORKSTREAMS.find((x) => evidenceAge(s, x.id).isNew) ?? WORKSTREAMS[0];
    const a = evidenceAge(s, w.id);
    return plan(
      `New workstreams are forecast from the team average until they have their own history. ${w.name} has ${a.label}, so its forecast is based ${Math.round(a.ownWeight * 100)}% on its own data${a.settles ? `; ${a.settles}` : ""}. Established workstreams have ${evidenceAge(s, "pe-infra").label}, so theirs is based ${Math.round(evidenceAge(s, "pe-infra").ownWeight * 100)}% on their own.`,
      [{ tool: "get_workstream", input: { workstream: w.name } }, { tool: "get_workstream", input: { workstream: "Infra and On-call" } }],
    );
  }

  if (/waits on|repo owner|owner/.test(p) && k.waitingOnOwner > 0) {
    const shipped = forecast({ ...s, appliedFixes: [...s.appliedFixes, ...s.handedOff] }, g).p50;
    return plan(`The prompt cache fix, worth ${usd(k.waitingOnOwner)}, is with the dev tools team, who own the shared Claude Code setup. Until they ship it, ${GROUPS[g].name} is forecast at ${usd100(f.p50)}; once they do, ${usd100(shipped)}.`, [...base, { tool: "simulate_policy", input: { group: g, apply_fixes: s.handedOff } }]);
  }

  // "Where does the month land if we fix all the waste?": the figures now and once the waste is fixed (round 40: it
  // matched the waste list below and never gave $46,100).
  if (/\bland(s|ing)?\b|where .{0,30}\bend up\b/.test(p)) {
    const who = `${GROUPS[g].name} is`;
    const vs = (x: number) => (x > f.pool ? `${usd100(x - f.pool)} over` : "on budget");
    const after = f.p50 - k.fixableWaste;
    const once = k.fixableWaste > 0 ? ` Once all the waste is fixed it is forecast at ${usd100(after)}, ${vs(after)}.` : "";
    return plan(`${who} forecast at ${usd100(f.p50)} against a ${usd(f.pool)} budget, ${vs(f.p50)}.${once}${nextStep(s, sel)}`);
  }

  if (/waste come from|where.*waste|fixable waste|\bagents?\b.*\bwast|\bwast\w*\b.*\bagents?\b/.test(p)) {
    const rows = breakdown(s, g).rows.filter((r) => r.side === "fix" && r.state === "open" && r.driver.kind === "waste");
    if (rows.length) return plan(`${usd(k.fixableWaste)} of waste across ${rows.length} sources: ${rows.map((r) => `${lc(r.driver.plain ?? r.driver.label)} (${usd(r.recoverable)})`).join(", ")}. None of it produced completed work, so fixing it loses nothing.`);
  }

  if (/work.*risk|at risk/.test(p)) {
    return plan(t.value > 0
      ? `${usd(t.value)} of useful work is at risk: ${t.blockedMonth} engineers on ${GROUPS[g].name} go over their monthly limit this month, ${t.newHiresCutOff} of them new engineers on the payments refactor ${overBy(t.newHiresCutOffBy ?? TODAY)}. ${(() => { const pc = pacing(s, g); return pc.members.length ? `Claude slows about ${Math.round(pc.teamShare * 100)}% of the team's runs each day instead.` : "Claude slows them instead of cutting them off."; })()}`
      : `No work is at risk on ${GROUPS[g].name}: nobody doing useful work goes over their limit this month.`, [...base, { tool: "get_evidence", input: { group: g } }]);
  }

  // "What if we only fix the connector?": the forecast with just that fix, from the engine; nothing is drafted.
  const whatIfFix = /what if|only fix|just fix/.test(p) ? namedFix(p) : undefined;
  if (whatIfFix) {
    const d = driverEffects(s, "pe").find((e) => e.driver.id === whatIfFix)?.driver;
    if (d) {
      const after = forecast({ ...s, appliedFixes: [...new Set([...s.appliedFixes, whatIfFix])] }, "pe");
      const own = ownerOf(whatIfFix);
      return plan(`With only that fix, ${GROUPS.pe.name} is forecast at ${usd100(after.p50)} against ${usd(after.pool)}, down from ${usd100(forecast(s, "pe").p50)}.${own ? ` It is a code change, so ${own.short} has to ship it.` : ""}${nextStep(s, sel)}`,
        [...base, { tool: "simulate_policy", input: { group: "pe", apply_fixes: [whatIfFix] } }]);
    }
  }

  // "Fix the jira retries": that fix drafted on its own, as its card's Fix it does. One already done says so.
  const fixAsk = /^(please\s+)?(fix|turn off|stop|apply)\b/.test(p.trim()) ? namedFix(p) : undefined;
  if (fixAsk) {
    const e = driverEffects(s, "pe").find((x) => x.driver.id === fixAsk);
    if (e?.fixed || (e && waitingOnOwner(s, fixAsk))) return plan(`${e.driver.plain ?? e.driver.label} is already ${e.fixed ? "fixed" : `with ${ownerOf(fixAsk)!.short}`}.${nextStep(s, sel)}`);
    if (e) return redraft("Here's the change", [e.driver]);
  }

  // "Who is over their limit?": the counts the Users tab shows, never names or a ranking (as people_summary answers live).
  // A question about how limits work ("what happens when someone goes over their limit?") is left to the FAQ.
  if (!/^(what happens|what if|how do|how does)/.test(p.trim()) && /\bover (their|the|my|our|a|his|her) (monthly )?limits?\b|\bwho('s| is| are| gets?)? (affected|slowed|cut off|throttled)\b|\bspends? the most\b|\btop spenders?\b/.test(p)) {
    const calls: OfflinePlan["calls"] = [{ tool: "people_summary", input: { group: g } }];
    const team = GROUPS[g].name;
    if (/\bspends? the most\b|\btop spenders?\b/.test(p)) return plan(`Chat doesn't name or rank people. The Users tab lists everyone on ${team} with what they've spent and their limit, the people who need attention first.`, calls);
    const over = unfundedOver(s, g).still;
    const pc = pacing(s, g);
    const slowedIds = new Set(pc.members.map((m) => m.id));
    const newOver = over.filter((m) => m.cohort === "new").length;
    const overSlowed = over.filter((m) => slowedIds.has(m.id)).length;
    const newSlowed = over.some((m) => m.cohort === "new" && slowedIds.has(m.id));
    // Everyone who goes over, as the Users tab lists them: those the added budget covers ("Funded") count too.
    const all = memberProjections(s, g).filter((m) => m.blockDay !== null);
    const funded = all.length - over.length;
    const newAll = all.filter((m) => m.cohort === "new").length;
    const who = all.length === 0 ? `Nobody on ${team} goes over their monthly limit this month.`
      : `${all.length} people on ${team} go over their monthly limit this month${newAll === all.length ? `, all of them new engineers` : newAll ? `, ${newAll} of them new engineers` : ""}${funded === all.length ? ", and the added budget covers their work" : funded ? `; the added budget covers ${funded} of them` : ""}.`;
    const slowed = pc.members.length === 0 ? (all.length ? " Nobody is slowed." : " Nobody is slowed either.")
      : ` Claude slows runs for ${pc.members.length} people${overSlowed ? `, including ${overSlowed} who go over their limit` : ""}${newOver && !newSlowed ? `; the new engineers aren't slowed, because their work is producing results` : ""}.`;
    return plan(`${who}${slowed} The Users tab lists each person; chat doesn't name or rank people.`, calls);
  }

  if (/over budget|how much.*\bover\b|\bover by\b/.test(p)) {
    if (f.p50 <= f.pool) return plan(`${GROUPS[g].name} is not over budget: it is forecast at ${usd100(f.p50)} of ${usd(f.pool)}.`);
    const o = overageOf(s, g);
    return plan(`${GROUPS[g].name} is forecast at ${usd100(f.p50)} against ${usd(f.pool)}, ${usd100(f.p50 - f.pool)} over. ${o.text}${nextStep(s, sel)}`, o.askShown || o.declinedW > 0 ? [...base, { tool: "explain_overage", input: { group: g } }] : base);
  }

  if (/do nothing/.test(p)) {
    const pc = pacing(s, g);
    const waste = k.fixableWaste > 0 ? ` and ${usd(k.fixableWaste)} of waste keeps running` : "";
    const slowed = Math.round(pc.teamShare * 100);
    const people = t.blockedMonth > 0 ? ` ${t.blockedMonth} engineers on the team go over their monthly limit${t.newHiresCutOff ? ` (${t.newHiresCutOff} of them new engineers, ${overBy(t.newHiresCutOffBy ?? TODAY)})` : ""}, and about ${slowed}% of the team's runs stay slowed each day.`
      : slowed > 0 ? ` About ${slowed}% of the team's runs stay slowed each day.` : "";
    return plan(`${GROUPS[g].name} is forecast at ${usd100(f.p50)} against ${usd(f.pool)}${waste}.${people}${nextStep(s, sel)}`, [...base, { tool: "get_evidence", input: { group: g } }]);
  }

  // "What should I tell Finance about where the month lands?" is about the figures now, not how the brief works (round 37).
  if (/summari[sz]e|how is each team|how are the teams|\bland(s|ing)?\b|where .{0,30}\bend up\b/.test(p)) {
    const teams = sel === "all" ? GROUP_IDS : [sel];
    const lines = teams.map((x) => { const fx = forecast(s, x); return `${GROUPS[x].name} is forecast at ${usd100(fx.p50)} of ${usd(fx.pool)}, ${fx.status.toLowerCase()}`; });
    const kx = kpis(s, g);
    const allDone = sel === "all" && teams.every((x) => Math.round(forecast(s, x).p50) <= forecast(s, x).pool) && kpis(s, "all").fixableWaste === 0 && kpis(s, "all").waitingOnOwner === 0;
    const left = allDone ? "Nothing needs you right now." : sel === "all" ? headline(s, sel)
      : kx.waitingOnOwner > 0 ? `${usd(kx.waitingOnOwner)} of waste is waiting on the dev tools team; nothing else needs you.`
      : kx.fixableWaste > 0 ? `${usd(kx.fixableWaste)} of waste is still open to fix.` : "Nothing needs you right now.";
    if (sel !== "all" && nextStep(s, sel)) return plan(`${lines.join("; ")}.${nextStep(s, sel)}`, [...teams.map((x) => ({ tool: "get_forecast", input: { group: x } })), { tool: "list_drivers", input: { group: g } }]);
    return plan(`${lines.join("; ")}. ${left}`.trim(), [...teams.map((x) => ({ tool: "get_forecast", input: { group: x } })), ...(sel === "all" ? [] : [{ tool: "list_drivers", input: { group: g } }])]);
  }

  if (/what happens next|what(?:'s| is) next/.test(p)) {
    // Something still open comes first; otherwise what is still true (over budget until a fix ships) and what to expect.
    if (nextAction(s, sel).cta) return plan(`${name(sel)}: ${headline(s, sel)}${nextStep(s, sel)}`);
    // The figure once the owner ships comes from a what-if step, like every figure in an answer.
    return plan(whatNext(recapOf(s, g)), s.handedOff.length ? [...base, { tool: "simulate_policy", input: { group: g, apply_fixes: s.handedOff } }] : base);
  }

  // "Which agent costs the most?": the Agents tab's list, most expensive first, with its figures and the same note on
  // what a waste row's figure covers. Questions about waste go to the waste answers instead.
  if (/\bagents?\b/.test(p) && /\b(cost|costs|costing|expensive|spend|spends|spending|most|biggest|largest|top)\b/.test(p) && !/wast|follow up on/.test(p)) {
    const rows = agentsOf(s, sel).slice().sort((a, b) => b.landing - a.landing);
    const where = (r: (typeof rows)[number]) => (sel === "all" ? ` (${r.team})` : "");
    // Mid-sentence, a label starts lower case unless it starts with a name (Jira, Claude).
    const mid = (x: string) => (/^(Jira|Claude|Opus|Sonnet|Haiku)\b/.test(x) ? x : x.charAt(0).toLowerCase() + x.slice(1));
    const adds = (r: (typeof rows)[number]) => `${usd(r.adds ?? r.landing)} from today to month end${r.state === "running" && r.saves ? `, and its fix saves ${usd(r.saves)}` : ""}`;
    const top = rows[0];
    if (top) {
      const what = top.kind === "waste" ? adds(top) : `${usd(top.landing)} this month${top.kind === "base" ? ", normal automation with nothing to fix" : ""}`;
      const lead = `The most expensive agent source is ${mid(top.label)}${where(top)}: ${what}.`;
      const waste = rows.find((r) => r !== top && r.kind === "waste" && r.state === "running");
      const anyWaste = rows.some((r) => r.kind === "waste");
      const next = waste ? ` The biggest waste is ${mid(waste.label)}${where(waste)}: it adds ${adds(waste)}.`
        : anyWaste && top.kind !== "waste" ? " Every waste source is fixed or with its owner." : "";
      return plan(`${lead}${next} The Agents tab lists them all.`, [{ tool: "list_agents", input: { group: sel } }]);
    }
  }

  // "How did you get $6,100 for the new engineers?": how the ask is worked out, the answer "Why this amount?" gives.
  // (Left to the FAQ, it shared "new engineers" with the confidence question and got that answer.)
  const howFigure = /\bhow (did|do|does) (you|it|that|claude) (get|reach|arrive at|come to|come up with|work out|calculate|figure)|\bhow (is|was|are|were) .{0,40}(calculated|worked out|figured|computed|derived)|\bwhere (does|did|do) .{0,40}come from|\bwhat makes up\b/.test(p);
  const named = dollars(p);
  if (howFigure && (/new engineers|\bask\b|\bfund|brief|increase|request/.test(p) || (named != null && [budgetAsk(s), newWorkFunding(s)].includes(named)))) {
    const b = draftCfoBrief(s, "pe");
    // Once the budget owner has approved, there is no ask left: say what was added instead.
    const r = recapOf(s, "pe");
    if (b.requested <= 0 && r.budgetAdded > 0) return plan(`The budget went up by ${usd(r.budgetAdded)} to ${usd(r.after.budget)}, which covers the ${usd100(r.after.lands)} forecast.`, [...base]);
    return plan(draftAnswer(s, "why this amount", "cfo_brief"), [...base, { tool: "simulate_policy", input: { group: "pe", new_budget: b.newBudget } }, { tool: "get_evidence", input: { group: "pe" } }]);
  }

  // Common wordings of two saved questions that share too few words with their headings to match below ("Why not hard
  // caps?", "How do I explain this to my CFO?").
  const alias = ALIASES.find(([re]) => re.test(p));
  const aliased = alias && sections("FAQ.md").find((x) => x.q === alias[1]);
  if (aliased) { const a = firstSentences(aliased.a, 3); return plan(alias[2] ? alias[2] + a.charAt(0).toLowerCase() + a.slice(1) : a, [{ tool: "lookup_faq", input: { question: req.prompt } }]); }

  // Only a saved answer to this question: half its words must be in the heading, or the plain fallback below says so.
  const faq = bestSection(req.prompt, sections("FAQ.md"), 2, 0.5);
  if (faq) return plan(firstSentences(faq.a, 3), [{ tool: "lookup_faq", input: { question: req.prompt } }]);

  if (!IN_SCOPE.test(p)) return plan("That's outside what I can help with here. I can answer questions about your team's Claude spend, its forecast and the recommendations.", []);
  // No answer for this question: say so plainly. (Leading with the team's status read as an answer to something else.)
  // Offline replay the admin turned on says how to turn it off; a live run that couldn't reach Claude says so instead
  // (round 37: "turn it off in the ⋯ menu" while it was already off).
  return plan(req.offline ? "I can't answer that offline. Offline replay covers the suggested questions; turn it off in the ⋯ menu to ask Claude anything."
    : "Claude couldn't be reached just now, so only the suggested questions have answers. Ask again in a minute.", []);
}

/** Demo guide questions, offline: the matching section of DEMO_GUIDE.md. */
export function offlineGuide(question: string): string {
  const hit = bestSection(question, sections("DEMO_GUIDE.md"), 1);
  return hit ? firstSentences(hit.a, 5) : "I don't have an answer for that one offline. Try asking what problem it solves, how Claude fits in, or why it's a chat and not a dashboard.";
}
