// Which suggestion chips show under the message box. Pure: state in, chips out, so every state is testable.
// Order: the next step first, then questions that fit now, then "show again" chips for views that scrolled away.
import { breakdown, budgetAsk, forecast, GROUP_IDS, usd, GROUPS, isAdvanced, ownerOf, pacing, type BreakdownRow, type DemoState, type GroupId, type GroupSelection } from "@/engine";
import type { StartRun } from "./agentClient";
import { nextAction, wasteSources } from "./nextAction";
import type { ChatMessage, ViewKind } from "./store";
import { questionOpen } from "./recap";

export type ChipAction =
  | { type: "run"; run: StartRun }
  | { type: "ask"; q: string; context?: string[] }
  | { type: "view"; kind: ViewKind }
  | { type: "review"; artifactId: string }
  | { type: "decline"; artifactId: string }
  | { type: "approve"; artifactId: string }
  | { type: "shipped"; driverId: string }
  | { type: "group"; group: GroupId }
  | { type: "situations" }
  | { type: "activity" };

export interface ChipSpec { text: string; primary?: boolean; action: ChipAction }

export interface ChipInput {
  demo: DemoState;
  group: GroupSelection;
  messages: ChatMessage[];
  auditCount: number;
  /** Whether the newest forecast (with its recommendations) is on screen. */
  forecastVisible: boolean;
}

export const MAX_CHIPS = 4;
const REVIEW_KINDS = ["cfo_brief", "governed_override"];

/** The newest draft still waiting for the admin (older drafts of the same kind are superseded). */
export function pendingDraft(messages: ChatMessage[]): ChatMessage | null {
  return [...messages].reverse().find((m) => m.artifact && m.artifactStatus === "proposed" && m.artifact.kind !== "handoff" && !isSuperseded(m, messages)) ?? null;
}

/** True when a newer draft of the same kind came after this one, whether or not that one was approved. A draft that was
 *  applied and then undone counts too: its Apply would otherwise stay live beside the newer draft. */
export function isSuperseded(m: ChatMessage, messages: ChatMessage[]): boolean {
  if (!m.artifact || (m.artifactStatus !== "proposed" && m.artifactStatus !== "reverted")) return false;
  const i = messages.indexOf(m);
  return messages.slice(i + 1).some((x) => x.artifact?.kind === m.artifact!.kind);
}

const ask = (q: string, context?: string[]): ChipSpec => ({ text: q, action: { type: "ask", q, context } });

const SHORT: Record<string, string> = { "a-subagents": "background helper tasks", "a-connector": "Jira link", "a-cache": "redone work" };

/** The agent run behind a recommendation's Fix it / Fund it button. */
export function runFor(r: BreakdownRow): StartRun {
  const fix = r.side === "fix";
  return {
    agent: r.agent,
    // Default view has no workstreams: funding goes to the brief, so no driver (its recording is a budget move).
    driverId: fix || isAdvanced() || r.driver.id === "b-soc2" ? r.driver.id : undefined,
    prompt: fix ? `Fix with agent: ${r.driver.label}.`
      : r.driver.id === "b-soc2" ? `Fund with agent: ${r.driver.label}. Draft the planned spend approval.`
      : isAdvanced() ? `Fund with agent: ${r.driver.label}. Plan a rebalance.` : "Draft the budget owner brief.",
    say: fix ? `Fix the ${SHORT[r.driver.id] ?? r.driver.label.charAt(0).toLowerCase() + r.driver.label.slice(1)}.` : r.driver.id === "b-soc2" ? "Approve the SOC 2 sprint as planned spend." : `Fund ${(r.driver.plain ?? r.driver.label).replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}.`,
  };
}

/** The open fix the admin just asked about from its card ("Tell me about this: …"), so the next chip can fix that one. */
function askedFix(i: ChipInput): BreakdownRow | undefined {
  const lastUser = [...i.messages].reverse().find((m) => m.role === "user")?.text ?? "";
  const label = /^Tell me about this: (.+)\.$/.exec(lastUser)?.[1];
  if (!label) return undefined;
  return breakdown(i.demo, "all").rows.find((r) => (r.driver.plain ?? r.driver.label) === label && r.side === "fix" && r.state === "open");
}

/** What the next fix says: "Fix all the waste", "Fix the rest of the waste", or the one source left ("Fix the Jira link"). */
function fixText(demo: DemoState, group: GroupSelection): string {
  const sources = wasteSources(demo, group);
  return sources.length > 1 ? (demo.appliedFixes.length ? "Fix the rest of the waste" : "Fix all the waste") : `Fix the ${SHORT[sources[0].id] ?? sources[0].name.toLowerCase()}`;
}

/** The next step's chip, naming what it fixes ("Fix the rest of the waste", "Fix the Jira retry loop"), never a bare "Fix it". */
function nextChip(i: ChipInput, next: ReturnType<typeof nextAction>): ChipSpec | null {
  if (!next.cta) return null;
  // The button's own words (round 40: the button said "Ask for $6,100" and the chip "Draft the budget owner brief").
  const text = next.verdict === "fix" ? fixText(i.demo, i.group)
    : next.cta.run.prompt === "Draft the budget owner brief." && budgetAsk(i.demo) >= 100 ? `Ask for ${usd(budgetAsk(i.demo))}` : next.cta.label;
  return { text, primary: true, action: { type: "run", run: { ...next.cta.run, say: text } } };
}

/** Typed words as a chip or the button beside the figures would say them: lower case, without the small words around
 *  them ("Actually, fix all the waste", "Fix all the waste please"), so typing them does what that chip or button does. */
export const typedAs = (q: string) => q.trim().toLowerCase().replace(/[.!\s]+$/, "")
  .replace(/^((actually|ok|okay|yes|no|so|then|instead|just|please|let's|lets)\b[,\s]*)+/, "")
  .replace(/([,\s]+(please|instead|then))+$/, "");

/** The button beside the third figure: the next step on the way to on budget, with the first chip's run. "Fix all the
 *  waste" (then what is left of it), then "Ask for $6,100"; none once nothing is left to do. */
export function stepButton(demo: DemoState, group: GroupSelection): { text: string; run: StartRun } | null {
  const next = nextAction(demo, group);
  if (!next.cta || (next.verdict !== "fix" && next.verdict !== "fund")) return null;
  const text = next.verdict === "fix" ? fixText(demo, group)
    : next.cta.run.prompt === "Draft the budget owner brief." ? `Ask for ${usd(budgetAsk(demo))}` : next.cta.label;
  return { text, run: { ...next.cta.run, say: text } };
}

export function chipsFor(i: ChipInput): ChipSpec[] {
  if (i.messages.some((m) => m.run?.status === "running")) return [];
  // One question at a time: while Claude's question holds the forecast back, its card's buttons are the only step.
  // Typing still works, and posts the held forecast first.
  const next = nextAction(i.demo, i.group);
  // With nothing left to do, a way on rather than an empty row; asking moves on from the question, so the recap follows.
  if (i.messages.some((m) => m.held)) { const c = nextChip(i, next); return [c ?? ask("What happens next?")]; }
  const asked = new Set(i.messages.filter((m) => m.role === "user").map((m) => m.text));
  const f = forecast(i.demo, i.group);
  const draft = pendingDraft(i.messages);
  const main: ChipSpec[] = [];
  /** Chips that stay though their words were used before: the way back to the full fix from a draft that leaves some
   *  out, and the next step the header's button names (round 38: after Undo, "Fix the rest of the waste" was the
   *  button but no chip, as it had been clicked before). */
  const keep = new Set<ChipSpec>();

  if (draft) {
    const art = draft.artifact!;
    // The draft's main step is always the first chip, wherever the page is scrolled, so the chips don't change as you
    // scroll. The brief's main step is the budget owner's answer itself.
    if (art.kind === "cfo_brief") {
      if (art.requested > 0) main.push({ text: "Budget owner approved", primary: true, action: { type: "approve", artifactId: art.id } });
      // Drafted before the waste was fixed (Fund it first): fixing it is still a step (round 38: no chip offered it).
      const c = next.verdict === "fix" ? nextChip(i, next) : null;
      if (c) { const k = { ...c, primary: false }; main.push(k); keep.add(k); }
    }
    else if (REVIEW_KINDS.includes(art.kind)) main.push({ text: "Go to the approval", primary: true, action: { type: "review", artifactId: art.id } });
    else if (art.kind === "policy_diff") {
      const n = art.rows.filter((r) => !ownerOf(r.driverId)).length;
      main.push({ text: n ? (art.rows.length === 1 ? "Apply the change" : "Apply the changes") : `Send to ${ownerOf(art.rows[0]?.driverId ?? "")?.short.replace(/^the /, "") ?? "owner"}`, primary: true, action: { type: "approve", artifactId: art.id } });
      // A draft that leaves some waste out ("Leave out the background helper tasks") keeps a way back to the full fix.
      const inDraft = new Set(art.rows.map((r) => r.driverId));
      const c = next.verdict === "fix" && wasteSources(i.demo, i.group).some((w) => !inDraft.has(w.id)) ? nextChip(i, next) : null;
      if (c) { const k = { ...c, primary: false }; main.push(k); keep.add(k); }
    }
    else if (art.kind === "rebalance_plan" && art.allowed) main.push({ text: "Move the budget", primary: true, action: { type: "approve", artifactId: art.id } });
    // The question is about the draft on screen, so it travels with it.
    const c = [`Draft waiting: ${draft.artifact!.kind}`, JSON.stringify(draft.artifact).slice(0, 1_000)];
    // A brief goes to the budget owner, so its questions are about the amount and their answer, not about changes.
    if (art.kind === "cfo_brief") main.push(ask("Why this amount?", c), ask("What if the budget owner says no?", c));
    else main.push(ask(art.kind === "policy_diff" && art.rows.length === 1 ? "Why this change?" : "Why these changes?", c), ask("What's the risk if I approve it?", c));
    // No Decline chip: the draft has its own Decline button, and a chip moving into the slot just clicked could decline by accident.
    if (draft.artifact!.kind === "policy_diff" && draft.artifact!.rows.length > 1) main.push(ask("What if I only approve part of it?", c));
  } else if (!next.cta) {
    // Nothing open for this team: point forward. Another team with work comes first, then other situations and what
    // happens from here. (A fix sent to its owner counts as saved, so there is no owner's side to wait for.)
    if (i.group !== "all")
      for (const g of GROUP_IDS) if (g !== i.group && nextAction(i.demo, g).cta) main.push({ text: `Check ${GROUPS[g].name}`, primary: !main.length, action: { type: "group", group: g } });
    main.push({ text: "Try another situation", action: { type: "situations" } });
    main.push(ask("What happens next?"));
    main.push(ask(f.p50 > f.pool ? "Why are we over budget?" : "Summarize spend"));
    if (isAdvanced()) main.push(ask("How do we know this pacing is any good?"));
  } else {
    const c = nextChip(i, next);
    if (c) { main.push(c); keep.add(c); }
    // Just asked about one fix from its card: fixing that one is the next step (the answer says "Fix it drafts the change").
    const one = askedFix(i);
    if (one) {
      const run = runFor(one);
      const text = `Fix the ${SHORT[one.driver.id] ?? one.driver.label.toLowerCase()}`;
      for (let k = main.length - 1; k >= 0; k--) if (main[k].text.toLowerCase() === text.toLowerCase()) main.splice(k, 1);
      // Second, not first: the main step keeps its place so the chips don't shift under the pointer.
      main.splice(main.length ? 1 : 0, 0, { text, primary: !main.length, action: { type: "run", run: { ...run, say: text } } });
    }
    main.push(ask(f.p50 > f.pool ? "Why are we over budget?" : "Summarize spend"));
    if (next.verdict === "fix" || next.verdict === "fund") main.push(ask("What happens if we do nothing?"));
    // The pacing story: how it slows spend while people are over, and how we know it works once the decisions are made.
    if (next.verdict === "fund" && pacing(i.demo, i.group).capsBlocked > 0) main.push(ask("How is spend slowed?"));
    else if (next.verdict !== "fix" && isAdvanced()) main.push(ask("How do we know this pacing is any good?"));
  }

  const fresh = main.filter((c) => keep.has(c) || !asked.has(c.text));
  const extra: ChipSpec[] = [];
  if (!i.forecastVisible) extra.push({ text: "Show forecast", action: { type: "view", kind: "forecast" } });
  // Once everything is handled the recap says what changed, so Activity gives way to the next steps.
  if (i.auditCount > 0 && next.cta) extra.push({ text: "View activity", action: { type: "activity" } });
  // "Show again" chips always fit: questions give way first.
  return [...fresh.slice(0, Math.max(1, MAX_CHIPS - extra.length)), ...extra].slice(0, MAX_CHIPS);
}

/**
 * Is there still something to do for the team on screen? A next step, a draft waiting, an open question, or a card
 * just declined whose Undo is still on screen. The month's recap waits until this is false.
 */
export function stepOpen(demo: DemoState, group: GroupSelection, messages: ChatMessage[], justDeclined: string | null): boolean {
  return !!nextAction(demo, group).cta || !!pendingDraft(messages) || questionOpen(messages) || !!justDeclined;
}
