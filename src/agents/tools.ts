// Engine functions exposed to Claude as tools. One definition serves every backend.
import { isAdvanced } from "@/engine";
// Claude decides what to look at and which artifact to draft; the engine computes every number.
import { z } from "zod";
import { ownerOf, newWorkFunding, budgetAsk, declinedWaste, usersOf,
  breakdown, draftCfoBrief, draftHandoff, draftOverride, draftPolicyDiff, draftRebalance, evidenceTier, forecast,
  GROUPS, kpis, MAX_TARGET_CHANGE, overrideRate, rebalancePlan, throttle, windowsCounterfactual, confidenceOf,
  type Artifact, type DemoState, type GroupId, type GroupSelection, dayInfo, pacing, userNote, evidenceAge, pacingHealth, TODAY, findUser, agentsOf, levelOfTier, WORKSTREAMS, driverEffects, workstreamPaces, unfundedOver, overLimitOf, memberProjections } from "@/engine";
import type { AgentId, StepPhase } from "./types";
import { answerArch } from "./arch";
import { inView } from "./viewScope";
import { bestSection, sections } from "@/knowledge/knowledge";
import { recapOf, whatNext } from "@/state/recap";
import { nextAction, verdictFor } from "@/state/nextAction";
import { overageOf } from "./offline";

export interface ToolContext {
  demo: DemoState;
  group: GroupSelection;
  /** Artifacts drafted during this run, in order. */
  artifacts: Artifact[];
  /** The run's view. Tools read it for themselves, whatever async context the backend calls them from. */
  advanced?: boolean;
}

export interface ToolOutput {
  data: unknown;
  summary: string;
}

export interface ToolDef {
  name: string;
  description: string;
  shape: z.ZodRawShape;
  phase: StepPhase;
  run: (ctx: ToolContext, args: Record<string, unknown>) => ToolOutput;
}

const r = (n: number) => Math.round(n);
/** Platform Engineering's 14 new engineers: described to Claude by what it takes to fund them. */
const isNewEngineers = (d: { cohort?: string; groupId: string }) => d.cohort === "new" && d.groupId === "pe";
const r100 = (n: number) => Math.round(n / 100) * 100;
/** Why a waste row's fix saves less than the row (round 40: "$60 of that is already spent" for a $300 gap): what was
 *  spent before today, and what the fix can't recover from today to month end. The two add up to the gap. */
const whySavesLess = (x: { landing: number; adds?: number; saves?: number }) => {
  const before = Math.max(0, x.landing - (x.adds ?? 0)), lost = Math.max(0, (x.adds ?? 0) - (x.saves ?? 0));
  return `${usd(before)} was spent before today${lost ? ` and the fix can't recover ${usd(lost)} from today to month end` : ""}, so it saves ${usd(x.saves ?? 0)} of ${usd(x.landing)}.`;
};
/** What a what-if tried, as its condition: "If the fixes go in and the budget is $46,100". */
const ifThe = (a: Record<string, unknown>) => {
  const n = ((a.apply_fixes as string[] | undefined) ?? []).length;
  const ifs = [n && (n === 1 ? "the fix goes in" : "the fixes go in"), a.rebalance && "unused budget moves", ((a.overrides as string[] | undefined) ?? []).length && "the planned work is approved", typeof a.new_budget === "number" && `the budget is ${usd(a.new_budget)}`].filter((x): x is string => typeof x === "string");
  return ifs.length ? `If ${ifs.join(" and ")}` : "With the change";
};
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const GroupArg = z.enum(["pe", "fpa", "mkt", "all"]).describe("SCIM group: pe = Platform Engineering, fpa = FP&A, mkt = Marketing, all = all teams. Leave out to use the team the admin is viewing.");
const focus = (ctx: ToolContext, g?: unknown): GroupSelection => (typeof g === "string" ? (g as GroupSelection) : ctx.group);
const single = (g: GroupSelection): GroupId => (g === "all" ? "pe" : g);
const WORKSTREAM_ID = (u: { groupId: GroupId; workstream: string }) => WORKSTREAMS.find((w) => w.groupId === u.groupId && w.name === u.workstream)?.id;
/** A cause by the name and evidence its card shows ("Jira link stuck retrying", "the Jira login is being refused"), so an
 *  answer never brings in words the page doesn't use ("subagents", "create_issue returns 401"). */
const nameOf = (d: { label: string; plain?: string }) => d.plain ?? d.label;
/** The team that owns a fix, as the page writes it mid-sentence: "dev tools team". */
const ownerName = (id: string) => ownerOf(id)?.name.toLowerCase();
const evidenceOf = (d: { evidence: string[]; plainEvidence?: string[] }) => d.plainEvidence ?? d.evidence;
/** The budget before the budget owner's approved increase, and the increase, when there is one. */
function raise(demo: DemoState, g: GroupSelection) {
  if (g === "all" || demo.budgetRevisions[g] === undefined) return {};
  const rest = { ...demo.budgetRevisions };
  delete rest[g];
  const before = forecast({ ...demo, budgetRevisions: rest }, g).pool;
  const now = forecast(demo, g).pool;
  return now !== before ? { budget_before_increase: r(before), approved_increase: r(now - before) } : {};
}

function landing(demo: DemoState, g: GroupSelection) {
  const f = forecast(demo, g);
  return { pool: r(f.pool), p50: r(f.p50), p90: r100(f.p90), status: f.status, delta_vs_budget: r(f.p50 - f.pool) };
}

export const TOOLS: ToolDef[] = [
  {
    name: "get_forecast",
    description: "The month's forecast (likely and high case), the budget, status and nudge level for a group; for all teams, also each team's landing (by_team). Call first.",
    shape: { group: GroupArg.optional() },
    phase: "Looked into it",
    run: (ctx, a) => {
      const g = focus(ctx, a.group);
      const f = forecast(ctx.demo, g);
      const k = kpis(ctx.demo, g);
      // Split the fixable total by who applies each fix, so answers don't credit an owner's fix to the admin.
      const openWaste = breakdown(ctx.demo, g).rows.filter((x) => x.driver.kind === "waste" && x.state === "open");
      const byOwner = r(openWaste.filter((x) => ownerOf(x.driver.id)).reduce((s, x) => s + x.recoverable, 0));
      const data = {
        group: g === "all" ? "All teams" : GROUPS[g].name,
        day: 18, days_in_month: 30,
        ...landing(ctx.demo, g),
        ...raise(ctx.demo, g),
        actual_to_date: r(f.actualToDate),
        over_original_forecast_pct: Math.round(f.overForecastPct * 1000) / 10,
        sd_off_pace: Math.round(k.nudge.d * 10) / 10,
        nudge: k.nudge.admin,
        fixable_waste_recoverable: r(k.fixableWaste),
        of_which_admin_applies: r(k.fixableWaste) - byOwner,
        of_which_owner_applies: byOwner,
        // Named for what it is, so it stays with questions about limits (round 39: "the work at risk stays at $3,400" in
        // an answer about moving helper tasks to Sonnet).
        work_hard_limits_would_stop: r100(k.throttledValue),
        // All teams: each team's own landing, so a summary can say which team is over.
        ...(g === "all" ? { by_team: (["pe", "fpa", "mkt"] as const).map((t) => { const x = landing(ctx.demo, t); return { team: GROUPS[t].name, budget: x.pool, lands_at: x.p50, status: x.status }; }) } : {}),
      };
      return { data, summary: `Forecast ${usd(f.p50)} on a ${usd(f.pool)} budget: ${f.status.toLowerCase()}` };
    },
  },
  {
    name: "list_drivers",
    description: "Drivers off forecast for a group: projected cost to month end, sunk cost, recoverable dollars, who applies each fix (applied_by), confidence (High, Medium, Low) with its reason, evidence, Fund or Fix side, and state.",
    shape: { group: GroupArg.optional() },
    phase: "Looked into it",
    run: (ctx, a) => {
      const g = focus(ctx, a.group);
      const b = breakdown(ctx.demo, g);
      const drivers = b.rows.map((x) => ({
        id: x.driver.id, label: nameOf(x.driver), kind: x.driver.kind, confidence: confidenceOf(x.driver).level, confidence_reason: confidenceOf(x.driver).reason, side: x.side, state: x.state,
        // The new engineers are described by what it takes to fund them (the card's, headline's and brief's figure),
        // never by what they add from today, which reads as a second, different amount.
        ...(isNewEngineers(x.driver) ? {} : { projected_to_month_end: x.projected, ...(() => { const month = Math.round((x.sunk + x.projected) / 100) * 100; return { sunk_so_far: month - x.projected, cost_this_month: month }; })() }),
        recoverable: x.recoverable,
        ...(x.driver.kind === "waste" ? { applied_by: ownerName(x.driver.id) ?? "you, on approval" } : {}),
        ...((ctx.demo.handedOff ?? []).includes(x.driver.id) ? { sent_to: ownerName(x.driver.id) ?? "its owner" } : {}),
        ...(isNewEngineers(x.driver) ? { budget_needed_to_fund_them: newWorkFunding(ctx.demo) } : {}),
        ...(isNewEngineers(x.driver) && declinedWaste(ctx.demo) > 0 ? { the_ask_on_its_card: budgetAsk(ctx.demo), of_the_ask_waste_you_declined_to_fix: declinedWaste(ctx.demo) } : {}),
        confidence_weighted_roi: Math.round(x.roiWeighted * 100) / 100, evidence: evidenceOf(x.driver), start_day: x.driver.startDay,
      }));
      return {
        data: {
          hurdle_rate: b.hurdle, underspend_recommended: b.underspend, unclassified_aggregate: b.unclassified,
          // Without this, a fixed driver's month-end figure reads as a cause of the overage.
          note: "A driver whose state is applied is already fixed, so it is no longer a cause of the overage; with sent_to, its owner got the code fix rather than the admin applying it, and it counts as saved. One whose state is sent is still a cause until its owner ships the fix. The figures for open and sent drivers are already inside the forecast, not on top of it. For waste, give recoverable (what the fix saves, the figure the app shows), not projected_to_month_end (what it costs if left alone).",
          drivers,
        },
        // The steps line uses the cards' names and figures; new work has no figure here (the ask is its one figure).
        summary: drivers.length ? drivers.map((d) => `${d.label}: ${d.state === "applied" ? "fixed" : d.state === "sent" ? "sent to its owner" : d.state === "overridden" ? "approved as planned" : d.state === "declined" ? "declined" : d.kind === "waste" ? `fix saves ${usd(d.recoverable)}` : "new work"}`).join("; ") : "No drivers off forecast",
      };
    },
  },
  {
    name: "get_evidence",
    description: "Value evidence for a group: confidence that the spend pays off (High, Medium, Low), members blocked under today's per-member limits (counts only), work at risk (evidenced spend those limits would block), override rate, and whether rebalancing is allowed.",
    shape: { group: GroupArg.optional() },
    phase: "Checked the results",
    run: (ctx, a) => {
      const g = single(focus(ctx, a.group));
      const t = throttle(ctx.demo, g);
      const rp = rebalancePlan(ctx.demo, g);
      const cf = windowsCounterfactual(ctx.demo);
      const data = {
        confidence: levelOfTier(evidenceTier(ctx.demo, g)),
        members_blocked_this_month: t.blockedMonth,
        members_blocked_today: t.blockedToday,
        members_blocked_by_day_22: t.blockedByDay22,
        work_hard_limits_would_stop: r100(t.value),
        planned_spend_approval_rate_pct: Math.round(overrideRate(ctx.demo, g) * 100),
        ...(() => { const b = draftCfoBrief(ctx.demo, g); return { brief_new_work_to_fund: b.fund - (b.declinedWaste ?? 0), brief_declined_waste: b.declinedWaste ?? 0, brief_waiting_on_owner: b.waiting ?? 0 }; })(),
        rebalance: { sharing_level: rp.rungLabel, allowed: rp.allowed, reason: rp.reason, headroom_movable: rp.moved },
        pacing: (() => {
          const p = pacing(ctx.demo, g);
          return {
            how: "Instead of cutting people off at their monthly limit, the overrun of people over their limit and of busy days is spread evenly across the month and across the team: first a cheaper model, then paused runs, then runs held for a few hours; a hard stop only as a last resort. Work producing results (the new engineers) is protected and not slowed. Slowing does not lower the forecast or close a budget gap: only fixes and an approved increase do.",
            people_affected: p.members.length, share_of_runs_slowed_or_held_pct: Math.round(p.teamShare * 100),
            over_monthly_limit: p.capsBlocked, first_cutoff_day_with_plain_monthly_limit: p.capsFirstBlockDay,
            from_today_cheaper_model: p.split.cheaper, from_today_paused: p.split.deferred, from_today_hard_throttled: p.split.held, from_today_slowed_total: p.split.cheaper + p.split.deferred + p.split.held,
          };
        })(),
        windows_counterfactual: cf && { hours_to_fallback: cf.hoursToFallback, loop_cost_actual: r(cf.actualCost), loop_cost_with_windows: Math.round(cf.windowsOnly / 100) * 100, loop_cost_with_windows_and_detection: Math.round(cf.withDetection / 100) * 100 },
      };
      return { data, summary: `${data.confidence} confidence; about ${data.pacing.share_of_runs_slowed_or_held_pct}% of runs slowed each day` };
    },
  },
  {
    name: "simulate_policy",
    description: "What-if without applying anything: landing before and after applying fixes (driver ids), the rebalance, overrides (driver ids) and/or a new budget.",
    shape: {
      group: GroupArg.optional(),
      apply_fixes: z.array(z.string()).optional().describe("Waste driver ids to fix"),
      rebalance: z.boolean().optional(),
      overrides: z.array(z.string()).optional().describe("Growth driver ids to count as approved planned spend"),
      new_budget: z.number().optional().describe("Revised pool budget in dollars for the group"),
    },
    phase: "Checked the result",
    run: (ctx, a) => {
      const g = focus(ctx, a.group);
      const d = ctx.demo;
      const after: DemoState = {
        ...d,
        appliedFixes: [...d.appliedFixes, ...((a.apply_fixes as string[]) ?? [])],
        rebalanceApplied: d.rebalanceApplied || Boolean(a.rebalance),
        overrides: [...d.overrides, ...((a.overrides as string[]) ?? [])],
        budgetRevisions: typeof a.new_budget === "number" && g !== "all" ? { ...d.budgetRevisions, [g]: a.new_budget } : d.budgetRevisions,
      };
      const before = landing(d, g);
      const aft = landing(after, g);
      const tg = single(g);
      return {
        data: { before, after: aft, change_in_p50: aft.p50 - before.p50, ...(a.rebalance && tg ? (() => { const rp = rebalancePlan(d, tg); return { moved: rp.moved, max_target_change_pct: Math.round(MAX_TARGET_CHANGE * 100), largest_target_change: { workstream: rp.largestChange.name, pct: Math.round(rp.largestChange.share * 100) } }; })() : {}), ...(typeof a.new_budget === "number" && g !== "all" ? { budget_increase: a.new_budget - forecast(d, g).pool, current_budget: forecast(d, g).pool } : {}), work_at_risk_before: throttle(d, tg).value, work_at_risk_after: throttle(after, tg).value, applied: false },
        // A forecast that doesn't move is said once: "With a $46,100 budget: forecast $46,100 (on budget)", or, with
        // nothing changed, "Forecast stays $46,100 (over budget)". Never "$46,100 instead of $46,100".
        // A what-if, said as one: round 36's fund-first run showed "With the fix: forecast $46,100 instead of $56,900
        // (on budget)" while nothing was fixed yet.
        summary: aft.p50 !== before.p50 ? `${ifThe(a)}: forecast ${usd(aft.p50)} instead of ${usd(before.p50)} (${aft.status.toLowerCase()})`
          : typeof a.new_budget === "number" ? `With a ${usd(a.new_budget)} budget: forecast ${usd(aft.p50)} (${aft.status.toLowerCase()})`
          : `Forecast stays ${usd(aft.p50)} (${aft.status.toLowerCase()})`,
      };
    },
  },
  {
    name: "draft_policy_diff",
    description: "Draft proposed changes for open waste drivers. Omit driver_ids to include all open waste. Nothing changes until the admin approves.",
    shape: { driver_ids: z.array(z.string()).optional() },
    phase: "Drafted the change",
    run: (ctx, a) => {
      const art = draftPolicyDiff(ctx.demo, "pe", a.driver_ids as string[] | undefined);
      ctx.artifacts.push(art);
      // The admin applies their own rows; a row with an owner is sent to that owner on approval, and a fix sent to its
      // owner counts as saved. So the forecast after it is the card's: every row in.
      const owned = art.rows.filter((x) => ownerOf(x.driverId));
      return { data: {
        drafted: "policy_diff", card_name: "Proposed changes", total_savings: art.total,
        rows: art.rows.map((x) => ({ control: x.control, after: x.after, savings: x.savings, applied_by: ownerName(x.driverId) ?? "you, on approval" })),
        p50_before: r(art.before.p50), p50_after: r(art.after.p50), status_after: art.after.status,
        ...(owned.length ? { note: `On approval, your rows are applied and ${owned.map((x) => ownerName(x.driverId)).join(" and ")} gets the code fix. A fix sent to its owner counts as saved, so p50_after counts every row, as the card does.` } : {}),
      }, summary: `Drafted proposed changes: ${art.rows.length} ${art.rows.length === 1 ? "change" : "changes"}, saves ${usd(art.total)}` };
    },
  },
  {
    name: "draft_rebalance_plan",
    description: "Draft a budget move plan moving unused workstream headroom to the evidenced workstream at the current sharing level. Workstream level only, never individuals.",
    shape: {},
    phase: "Drafted the change",
    run: (ctx) => {
      const art = draftRebalance(ctx.demo, "pe");
      ctx.artifacts.push(art);
      return { data: { drafted: "rebalance_plan", card_name: "Move unused budget", allowed: art.allowed, reason: art.reason, moved: art.moved, donors: art.donors, recipient: art.recipientName, work_at_risk_before: art.throttledBefore, work_at_risk_after: art.throttledAfter, p50_after: r(art.after.p50), stability_rules: art.limits }, summary: `Drafted a rebalance: move ${usd(art.moved)} to ${art.recipientName}; work at risk ${usd(art.throttledBefore)} to ${usd(art.throttledAfter)}` };
    },
  },
  {
    name: "draft_override",
    description: "Draft a planned spend approval that counts a growth driver as planned, funded work. The admin must pick a reason and a funding source.",
    shape: { driver_id: z.string() },
    phase: "Drafted the change",
    run: (ctx, a) => {
      const art = draftOverride(ctx.demo, "pe", String(a.driver_id));
      ctx.artifacts.push(art);
      return { data: { drafted: "governed_override", card_name: "Planned spend approval", driver: art.driverLabel, amount: art.amount, confidence: levelOfTier(art.tier), suggested_reason: art.suggestedReason, suggested_funding: art.suggestedFunding }, summary: `Drafted a planned spend approval: ${art.driverLabel}` };
    },
  },
  {
    name: "draft_cfo_brief",
    description: "Draft a budget owner brief requesting a budget increase backed by evidence. Omit amount to ask for what is left once every fix is in; pass amount when the admin names their own figure (for example 'ask for $2,000'), in this message or, for 'draft that', in the previous turn. waste_still_to_fix is waste not fixed yet: the forecast stays over until it is.",
    shape: { amount: z.number().positive().optional().describe("The increase the admin asked for, in dollars. Omit for the full request.") },
    phase: "Drafted the change",
    run: (ctx, a) => {
      const art = draftCfoBrief(ctx.demo, "pe", typeof a.amount === "number" ? a.amount : undefined);
      ctx.artifacts.push(art);
      return { data: { drafted: "cfo_brief", card_name: "Budget owner brief", requested: art.requested, current_budget: r(art.currentBudget), new_budget: art.newBudget, p50: r(art.p50), p90: r100(art.p90), status_after: art.statusAfter, new_work_to_fund: art.fund - (art.declinedWaste ?? 0), declined_waste_in_request: art.declinedWaste ?? 0, waiting_on_owner: art.waiting ?? 0, covers: art.covers, ...(art.fix > 0 ? { waste_still_to_fix: art.fix } : {}), ...(art.full !== undefined ? { admins_own_amount: true, full_request_would_be: art.full } : {}) }, summary: `Drafted a budget owner brief: ask for ${usd(art.requested)} more (budget to ${usd(art.newBudget)})` };
    },
  },
  {
    name: "send_to_owner_preview",
    description: "Preview a hand-off to the owner of a fix outside the admin's permissions (connector owner ticket, or a pre-loaded Claude Code diagnostic session for the setup owner). Nothing is sent.",
    shape: { driver_id: z.enum(["a-connector", "a-cache"]) },
    phase: "Drafted the change",
    run: (ctx, a) => {
      const art = draftHandoff(ctx.demo, "pe", String(a.driver_id));
      ctx.artifacts.push(art);
      return { data: { drafted: "handoff", card_name: "hand-off draft", recipient: art.recipient, channel: art.channel, sent: false }, summary: `Drafted a hand-off to ${art.recipient}` };
    },
  },
];

TOOLS.push({
  name: "get_day",
  description: "What happened, or is forecast, on one day of the month: that day's spend, spend to date, drivers that started, and people who would go over their monthly limit.",
  shape: { day: z.number().int().min(1).max(30), group: GroupArg.optional() },
  phase: "Looked into it",
  run: (ctx, a) => {
    const d = dayInfo(ctx.demo, focus(ctx, a.group), Number(a.day));
    return { data: { day: d.day, already_happened: d.past, spend_that_day: d.spend, spend_to_date: d.cumulative, started_that_day: d.events, people_blocked_that_day: d.blocked }, summary: `Day ${d.day}: ${usd(d.spend)} ${d.past ? "spent" : "forecast"}${d.events.length ? `, ${d.events.length} driver started` : ""}` };
  },
}, {
  name: "get_user",
  description: "One member's spend: team, workstream, new or tenured, spend to date, where they land this month, today's monthly limit, and the day that limit would stop them (null if never). Also what their workstream's work is producing.",
  shape: { user: z.string().describe("Display name (for example 'Vik D.') or member id") },
  phase: "Looked into it",
  run: (ctx, a) => {
    const u = findUser(ctx.demo, String(a.user));
    if (!u) return { data: { error: "No such user" }, summary: "User not found" };
    const growth = driverEffects(ctx.demo, u.groupId).filter((e) => e.driver.kind === "growth" && e.driver.workstreamId === WORKSTREAM_ID(u)).map((e) => ({ driver: nameOf(e.driver), evidence: evidenceOf(e.driver), confidence: confidenceOf(e.driver).level }));
    const pm = pacing(ctx.demo, u.groupId).members.find((m) => m.id === u.id);
    const o = pm ? null : overLimitOf(ctx.demo, u);
    const pacingStatus = pm ? `${Math.round(pm.trim * 100)}% of runs slowed from day ${TODAY + 1} (${Math.round(pm.hardShare * 100)}% held a few hours)`
      : o === "funded" ? "not slowed: the added budget covers their work"
      : o === "on-budget" ? "not slowed: the team is within its budget"
      : o === "protected" ? "not slowed: their work is producing results, so other spend is slowed first"
      : "not slowed";
    return { data: { name: u.name, team: u.team, workstream: u.workstream, new_this_month: u.isNew, spent_to_date: u.spent, lands_at: u.landing, monthly_limit: u.limit, cut_off_day_with_plain_monthly_limit: u.blockDay, with_pacing: pacingStatus, trimmed_share_pct: pm ? Math.round(pm.trim * 100) : 0, note_they_see: userNote(u, pm ?? null), over_limit_by: Math.max(0, u.landing - u.limit), workstream_growth: growth }, summary: `${u.name}: ${usd(u.spent)} so far, forecast ${usd(u.landing)}` };
  },
}, {
  name: "get_workstream",
  description: "One workstream: its forecast against its target, spend to date, how many people would go over their monthly limit, confidence that its spend pays off, and the drivers (waste or growth) inside it.",
  shape: { workstream: z.string().describe("Workstream name, for example 'Payments Refactor'") },
  phase: "Looked into it",
  run: (ctx, a) => {
    const name = String(a.workstream).toLowerCase();
    const w = WORKSTREAMS.find((x) => x.name.toLowerCase() === name);
    if (!w) return { data: { error: "No such workstream" }, summary: "Workstream not found" };
    const p = workstreamPaces(ctx.demo, w.groupId).find((x) => x.ws.id === w.id)!;
    const drivers = driverEffects(ctx.demo, w.groupId).filter((e) => e.driver.workstreamId === w.id).map((e) => ({ driver: nameOf(e.driver), kind: e.driver.kind, ...(isNewEngineers(e.driver) ? { budget_needed_to_fund_them: newWorkFunding(ctx.demo) } : { adds: e.forward }), fixed: e.fixed, confidence: confidenceOf(e.driver).level }));
    return { data: { name: w.name, lands_at: Math.round(p.landing), target: p.target, over_target_by: Math.max(0, Math.round(p.landing - p.target)), spent_to_date: Math.round(p.actualToDate), people_blocked: p.membersBlocked, confidence: levelOfTier(p.tier), drivers, evidence: (() => { const e = evidenceAge(ctx.demo, w.id); return { behind_estimate: e.label, own_data_weight_pct: Math.round(e.ownWeight * 100), team_average_weight_pct: 100 - Math.round(e.ownWeight * 100), new_work: e.isNew, results_still_arriving: e.settles, protected_ramp: e.protectedRamp }; })() }, summary: `${w.name}: forecast ${usd(p.landing)} of ${usd(p.target)}` };
  },
}, {
  name: "get_pacing_health",
  description: "The Health tab: how forecasting and pacing did over the last six full months (forecast range accuracy, forecast miss on day 10, month-end spend vs budget, budget moved between workstreams, funded workstreams cut, merged PRs per $1,000).",
  shape: {},
  phase: "Checked the results",
  run: () => {
    const h = pacingHealth();
    const val = (v: number, f: string) => (f === "pct" ? Math.round(v * 100) : Math.round(v * 10) / 10);
    const measures = h.rows.map((row) => ({
      measure: row.metric.label, good: row.metric.good, unit: row.metric.format === "pct" ? "percent" : row.metric.format === "count" ? "workstreams per month" : "per $1,000",
      six_month_average: val(row.average.pacing, row.metric.format),
    }));
    return {
      data: {
        months: h.months, measures,
        retry_loop_cost: h.wasteSpend.pacing,
        new_work_own_data_weight_pct_by_month: h.newOwnWeight.map((x) => Math.round(x * 100)),
      },
      summary: `Results, ${h.months[0]} to ${h.months[h.months.length - 1]}: ${measures.length} checks`,
    };
  },
}, {
  name: "list_agents",
  description: "Autonomous agent sources for a group (scheduled runs and service accounts, Claude Code subagents, MCP connectors, cache-dependent tools): each one's forecast for this month, what waste adds from today to month end, and whether it is running, fixed, sent to its owner (a fix sent to its owner counts as saved) or funded.",
  shape: { group: GroupArg.optional() },
  phase: "Looked into it",
  run: (ctx, a) => {
    const rows = agentsOf(ctx.demo, focus(ctx, a.group));
    return { data: { agents: rows.map((x) => ({ source: x.label, ...(x.note ? { what_the_figure_is: x.note } : {}), team: x.team, lands_at: x.landing, state: x.state, ...(x.adds !== undefined ? { adds_from_today: x.adds } : {}), ...(x.saves ? { fix_saves: x.saves, why_it_saves_less: whySavesLess(x) } : {}) })) }, summary: `${rows.length} agents` };
  },
}, {
  name: "lookup_faq",
  description: "Look up how the product works or what a term means (forecast, high case, confidence levels, fixable waste, work at risk, workstreams, proposed changes, rebalance, planned spend, budget owner brief, privacy, offline replay). Use for any 'what is' or 'how does' question.",
  shape: { question: z.string().describe("The admin's question, in their words") },
  phase: "Checked the results",
  run: (_ctx, a) => {
    const hit = bestSection(String(a.question), sections("FAQ.md"), 1);
    return hit
      ? { data: { question: hit.q, answer: hit.a }, summary: `Looked up: ${hit.q}` }
      : { data: { answer: null, questions: sections("FAQ.md").map((x) => x.q) }, summary: "No saved answer matched" };
  },
});

// ---------- Answer-shaped tools (the shaped setup, the default; not with ANSWER_ARCH=base) ----------
// Each returns what one kind of question needs, with the figure to quote and how to say it, so the rule lives with the
// data instead of in the prompt. The engine computes every number, as with the other tools.

type Row = ReturnType<typeof breakdown>["rows"][number];
const TEAMS = ["pe", "fpa", "mkt"] as const;

/** A row as a cause: waste gives what its fix saves; new work gives its cost to month end. */
function causeOf(x: Row, demo: DemoState, g: GroupSelection) {
  if (x.driver.kind === "waste") {
    const owner = ownerName(x.driver.id);
    // A fix with its owner: what shipping it does, so the answer never has to guess (it may still leave the team over).
    const shipped = x.state === "sent" ? forecast({ ...demo, appliedFixes: [...demo.appliedFixes, x.driver.id], handedOff: demo.handedOff.filter((id) => id !== x.driver.id) }, g) : null;
    return {
      what: nameOf(x.driver), kind: "waste", fix_saves_by_month_end: r(x.recoverable),
      who_acts: x.state === "sent" ? `${owner ?? "its owner"}: the fix is with them` : x.state === "declined" ? "nobody: you declined this fix" : owner ? `${owner}, once you send them the fix` : "you, on approval",
      ...(shipped ? { lands_at_once_shipped: r(shipped.p50), ...(shipped.p50 > shipped.pool ? { still_over_by_then: r(shipped.p50 - shipped.pool) } : { under_budget_by_then: r(shipped.pool - shipped.p50) }) } : {}),
    };
  }
  return {
    what: nameOf(x.driver), kind: "new work", ...(isNewEngineers(x.driver) ? { budget_needed_to_fund_them: newWorkFunding(demo) } : { costs_to_month_end: r(x.projected) }),
    // Round 36: the card said "ask $8,200" and the answer "Funding them takes $6,100". Give the card's figure and its split.
    ...(isNewEngineers(x.driver) && declinedWaste(demo) > 0 ? { the_ask_on_its_card: budgetAsk(demo), of_the_ask_waste_you_declined_to_fix: declinedWaste(demo) } : {}),
    not_waste: "This is new work, not waste: none of it is recoverable.",
    who_acts: isAdvanced() ? "you: move unused budget to it, or ask the budget owner for more" : "you: ask the budget owner to fund it (the budget owner brief)",
    confidence: confidenceOf(x.driver).level, evidence: evidenceOf(x.driver),
  };
}

/** Who is over their limit, and how that overlaps with who pacing slows (new engineers whose work is producing results
 *  are slowed last, so in scenario C none of them is slowed although 9 are over their limit). */
function overlapOf(demo: DemoState, g: GroupId) {
  const over = unfundedOver(demo, g).still;
  const p = pacing(demo, g);
  const slowed = new Set(p.members.map((m) => m.id));
  const n = { over: over.length, newOver: over.filter((m) => m.cohort === "new").length, overSlowed: over.filter((m) => slowed.has(m.id)).length, slowed: p.members.length, newSlowed: p.members.filter((m) => m.cohort === "new").length };
  const growth = breakdown(demo, g).rows.find((x) => x.driver.kind === "growth");
  return {
    of_them_new_engineers: n.newOver,
    // The Users tab lists these as "Funded": over their limit, and the approved budget covers their work.
    also_over_their_limit_but_funded: memberProjections(demo, g).filter((m) => m.blockDay !== null).length - n.over,
    // The Users tab shows every new engineer as Funded once the budget covers their work, past their limit or not
    // (round 38: "the 9 people past their limit are funded" read against 14 Funded rows).
    ...(growth?.state === "funded" ? { new_engineers_funded: memberProjections(demo, g).filter((m) => m.cohort === "new").length } : {}),
    of_them_new_engineers_already_over_today: over.filter((m) => m.cohort === "new" && m.blockDay! <= TODAY).length,
    // One sentence, so the results stay with the whole group they belong to, not the ones over their limit.
    // Results, caveats and the confidence rating as separate sentences, so a caveat isn't read as the confidence.
    ...(growth && n.newOver ? { about_the_new_engineers: (() => {
      const results = evidenceOf(growth.driver).filter((e) => /\d/.test(e));
      const caveats = evidenceOf(growth.driver).filter((e) => !/\d/.test(e)).map((e) => e[0].toUpperCase() + e.slice(1) + ".");
      return [`${n.newOver} of the ${n.over} over their limit are new engineers.`, `The results so far belong to all ${nameOf(growth.driver)} together, not only those over their limit: ${results.join(", ")}.`, ...caveats, `Confidence that this spend is paying off: ${confidenceOf(growth.driver).level}.`].join(" ");
    })() } : {}),
    under_pacing: {
      people_slowed_or_held: n.slowed, of_them_over_their_limit: n.overSlowed, new_engineers_slowed: n.newSlowed, people_cut_off: p.blocked,
      how_the_groups_overlap: `The ${n.slowed} slowed include ${n.overSlowed} of the ${n.over} over their limit${n.newOver && !n.newSlowed ? `; the ${n.newOver} new engineers over their limit are not slowed, because the workstream they are on is producing results` : ""}.`,
    },
  };
}


/** What each open fix asks of the admin, as a step. */
const STEP_ACTION: Record<string, string> = {
  "a-connector": "stop the Jira link retrying after 3 failures",
  "a-subagents": "move background helper tasks to Sonnet",
  "a-cache": "send the reuse fix to the dev tools team",
};
const listOf = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** The page's one next step (its header button and first chip), named, so a "what now?" answer and the page agree. */
export function nextStepOf(demo: DemoState, sel: GroupSelection): { step: string; saves?: number; asks_for?: number } {
  const na = nextAction(demo, sel);
  const g = sel === "all" ? TEAMS.find((t) => verdictFor(demo, t) === na.verdict) ?? "pe" : sel;
  const team = sel === "all" ? `Start with ${GROUPS[g].name} and ` : "";
  if (na.verdict === "fix") {
    const open = breakdown(demo, g).rows.filter((x) => x.driver.kind === "waste" && x.state === "open");
    const steps = open.map((x) => STEP_ACTION[x.driver.id] ?? `fix ${nameOf(x.driver)}`);
    return { step: `${team ? `${team}fix` : "Fix"} the waste: ${listOf(steps)}.`, saves: r(open.reduce((t, x) => t + x.recoverable, 0)) };
  }
  if (na.verdict === "fund") {
    if (na.cta && na.cta.label !== "Draft the budget owner brief") return { step: `${team}${na.cta.label}.` };
    const b = draftCfoBrief(demo, g);
    const work = listOf(breakdown(demo, g).rows.filter((x) => x.driver.kind === "growth" && x.state === "open").map((x) => nameOf(x.driver)).map((n) => (/^\d/.test(n) ? `the ${n}` : n))) || "the new work";
    const ask = `ask the budget owner for ${usd(r(b.requested))} with the budget owner brief`;
    return { step: (b.declinedWaste ?? 0) > 0 ? `${team ? `${team}${ask}` : cap(ask)}. ${b.covers}` : `${team ? `${team}${ask}` : cap(ask)}, to fund ${work}.`, asks_for: r(b.requested) };
  }
  const rc = recapOf(demo, g);
  if (rc.waiting.length) return { step: `Nothing for you now: ${listOf(rc.waiting.map((x) => `${x.fix} is with ${x.owner}`))}, and you'll see it here when they ship it.` };
  if (rc.sent.length) return { step: `Nothing else needs you this month: ${listOf(rc.sent.map((x) => `${x.fix} is with ${x.owner}`))}.` };
  return { step: "Nothing needs you this month." };
}

const SHAPED_TOOLS: ToolDef[] = [
  {
    name: "explain_overage",
    description: "Why a team is over or under budget, ready to answer from: its forecast against its budget, each cause still open with the figure to quote and who acts on it, and what is already fixed. For all teams, also each team. Use it for why are we over, how much are we over, what is left to do and what to do now.",
    shape: { group: GroupArg.optional() },
    phase: "Looked into it",
    run: (ctx, a) => {
      const g = focus(ctx, a.group);
      const f = forecast(ctx.demo, g);
      const rows = breakdown(ctx.demo, g).rows;
      const open = rows.filter((x) => x.state === "open" || x.state === "sent" || x.state === "declined");
      // The new engineers' own forecast, as the Users tab adds it up (their agent runs are part of it).
      const nw = (() => {
        const xs = usersOf(ctx.demo, g).filter((u) => u.isNew);
        if (!xs.length) return null;
        const runs = agentsOf(ctx.demo, g).find((a) => a.kind === "growth" && /new engineers/.test(a.label))?.landing;
        return { count: xs.length, theirs: r100(xs.reduce((t, u) => t + u.landing, 0)), runs };
      })();
      const data = {
        team: g === "all" ? "All teams" : GROUPS[g].name,
        lands_at: r(f.p50), budget: r(f.pool), ...raise(ctx.demo, g), high_case: r100(f.p90), status: f.status,
        // The step the page's header button and first chip offer for this state (directed chat: the answer agrees with it).
        next_step: nextStepOf(ctx.demo, g),
        ...(f.p50 > f.pool ? { over_by: r(f.p50 - f.pool) } : { under_by: r(f.pool - f.p50) }),
        // Round 41: "Why are we over budget?" named only the new engineers' $6,100 of the $16,900 over. Its parts add up.
        ...(f.p50 > f.pool && g !== "all" ? { why_over: overageOf(ctx.demo, g).text } : {}),
        open_causes: open.map((x) => causeOf(x, ctx.demo, g)),
        open_waste_total: r(open.filter((x) => x.driver.kind === "waste").reduce((t, x) => t + x.recoverable, 0)),
        ...(g !== "all" && f.p50 > f.pool ? { budget_owner_request: (() => {
          const b = draftCfoBrief(ctx.demo, g);
          const after = f.p50 - b.fix - (b.waiting ?? 0);
          return { short_by: r(f.p50 - f.pool), the_brief_asks_for: r(b.requested), new_budget: r(b.newBudget), what_it_covers: b.covers,
            why_this_amount: `What is still over budget once every fix is in: the forecast after every fix (${usd(r(after))}) minus the budget (${usd(r(f.pool))}).`,
            approved_by: "the budget owner, not you",
            // Round 36: "The app doesn't name a person or say how the brief is delivered".
            how_it_reaches_them: "The admin sends it: the brief has a Copy text button. This page doesn't name the budget owner.",
            // Round 35: "The 14 new engineers cost $6,100": the ask is the gap, their own forecast is new_engineers.
            is_not: "what the new engineers cost: that is new_engineers.their_forecast_this_month. Never say they cost this amount." };
        })() } : {}),
        // Round 36: "How much of the $56,900 is the new engineers?" got "The data doesn't split the forecast": it does.
        // Only for questions about them: "Why this amount?" brought in $6,500 next to the $6,100 ask (round 38).
        ...(nw ? { new_engineers: { only_when_asked_about_them: true, count: nw.count, their_forecast_this_month: nw.theirs, everyone_else: r(f.p50 - nw.theirs), where_it_shows: `the Users tab's New rows${nw.runs ? `; their agent runs (${usd(nw.runs)}, in the Agents tab) are part of it` : ""}`,
          ...(() => { if (g === "all") return {}; const after = f.p50 - draftCfoBrief(ctx.demo, g).fix; return f.p50 > f.pool && after - nw.theirs <= f.pool ? { how_the_ask_is_their_work: `Without the new engineers' ${usd(nw.theirs)}, the forecast after every fix would be ${usd(r(after - nw.theirs))}, within the ${usd(r(f.pool))} budget, so what is still over is part of their work.` } : {}; })() } } : {}),
        who_does_what: (() => {
          const part = (xs: Row[], name = (x: Row) => nameOf(x.driver)) => ({ items: xs.map(name), total: r(xs.reduce((t, x) => t + (x.driver.kind === "waste" ? x.recoverable : isNewEngineers(x.driver) ? newWorkFunding(ctx.demo) : x.projected), 0)) });
          return {
            you_apply_on_approval: part(open.filter((x) => x.driver.kind === "waste" && x.state === "open" && !ownerOf(x.driver.id))),
            with_an_owner: part(open.filter((x) => x.driver.kind === "waste" && (x.state === "sent" || (x.state === "open" && !!ownerOf(x.driver.id)))), (x) => `${nameOf(x.driver)} (${x.state === "sent" ? "sent to" : "not sent yet; it goes to"} the ${ownerName(x.driver.id) ?? "owner"})`),
            to_fund: part(open.filter((x) => x.driver.kind === "growth")),
          };
        })(),
        // A fix sent to its owner counts as fixed, but was sent, not applied: the card says "Sent to owner".
        ...(open.length === 0 && g !== "all" && f.p50 <= f.pool ? { what_happens_next: whatNext(recapOf(ctx.demo, g)) } : {}),
        already_fixed: rows.filter((x) => x.state === "applied").map((x) => (ctx.demo.handedOff ?? []).includes(x.driver.id) ? `${nameOf(x.driver)} (sent to the ${ownerName(x.driver.id) ?? "owner"})` : nameOf(x.driver)),
        funded_or_approved: rows.filter((x) => x.state === "funded" || x.state === "overridden").map((x) => nameOf(x.driver)),
        ...(g === "all" ? { by_team: TEAMS.map((t) => { const ft = forecast(ctx.demo, t); return { team: GROUPS[t].name, lands_at: r(ft.p50), budget: r(ft.pool), status: ft.status }; }) } : {}),
        how_to_answer: "When asked what to do, what now, where to start, what is left or where this leaves the admin, give next_step.step (the step the page offers), with its figure, even when you drafted its card. Otherwise lead with lands_at against budget (and over_by), unless the admin asks to block or cut off people: then lead with what that would stop (the new work's evidence). When asked why it is over, follow with why_over as it is worded, every figure in it (its parts add up to over_by), and nothing about who acts. Otherwise name every open cause by what is going wrong (its what, for example background helper tasks on the most expensive model), keeping who it is about (for example the 14 new engineers), with its figure. Say who acts only when the question asks what to do, who does what or what waits on someone; a fix with an owner is one that team makes, never money 'going to' them. Never say how many causes there are (no 'two causes') and don't rank them unless asked. Say who acts by naming the fixes (who_does_what), never by position ('the first and third'). With more than three causes, you may give the waste's figure once as open_waste_total, split by who_does_what's totals (what you apply, what is with an owner), but still name each waste cause briefly; never credit the whole total to one of them. Mention budget_owner_request only when the question asks how much to ask Finance or the budget owner for; then give short_by, the_brief_asks_for and what_it_covers as it is worded (its parts add up to the request). It is never a breakdown of the overage. A waste figure is what its fix saves: say 'the fix saves $4,600', never '$4,600 to fix'. New work is never waste: if the question calls it waste, say it isn't, without 'main' or 'only'. The figures are part of lands_at, not on top of it. For a fix with its owner, say what lands_at_once_shipped and still_over_by_then (or under_budget_by_then) say; never imply shipping it ends the overage when it doesn't. Items in already_fixed are not causes: mention them only as fixed. When approved_increase is there, the budget owner raised the budget by it from budget_before_increase to budget. For what happens next, when what_happens_next is there, say it in your own words: nothing is left for you to do; keep any fix it says is with its owner, and never say no one else has to act. When asked how much of the forecast is the new engineers or what they cost, give new_engineers.their_forecast_this_month and everyone_else, and where_it_shows; if the ask comes up, it is what is still over once every fix is in (how_the_ask_is_their_work), not their cost. Use new_engineers only for questions about the new engineers: never in why the ask is that amount. When a new-work cause has the_ask_on_its_card, give that figure as the ask, split into what funds them and of_the_ask_waste_you_declined_to_fix.",
      };
      return { data, summary: `${data.team} is forecast at ${usd(data.lands_at)} of ${usd(data.budget)}; ${open.length} open ${open.length === 1 ? "cause" : "causes"}` };
    },
  },
  {
    name: "compare_choices",
    description: "What each choice leads to for a team, kept apart: doing nothing (nothing fixed, Claude keeps slowing some runs as it does now), hard monthly limits for everyone instead of slowing, and fixing the waste. Use it for what happens if we do nothing, what if we turn on limits, and what slowing changes.",
    shape: { group: GroupArg.optional() },
    phase: "Checked the result",
    run: (ctx, a) => {
      const g = single(focus(ctx, a.group));
      const f = forecast(ctx.demo, g);
      const k = kpis(ctx.demo, g);
      const t = throttle(ctx.demo, g);
      const p = pacing(ctx.demo, g);
      const openWaste = breakdown(ctx.demo, g).rows.filter((x) => x.driver.kind === "waste" && x.state === "open");
      // Every open fix, the owner's included: a fix sent to its owner counts as saved.
      const allFixes = openWaste.map((x) => x.driver.id);
      const o = overlapOf(ctx.demo, g);
      const data = {
        team: GROUPS[g].name, budget: r(f.pool), lands_at_if_nothing_changes: r(f.p50), status: f.status,
        doing_nothing: {
          means: "Nothing is fixed or funded: the waste keeps running and Claude keeps slowing some runs across the team, as it does now. Nobody is cut off.",
          lands_at: r(f.p50), fixable_waste_still_running: r(k.fixableWaste),
          people_slowed: o.under_pacing.people_slowed_or_held, share_of_runs_slowed_each_day_pct: Math.round(p.teamShare * 100),
          people_over_their_monthly_limit: t.blockedMonth, of_them_new_engineers: t.newHiresCutOff,
          // As the Users tab: "70 slowed, including 9 who go over their limit"; the new engineers over theirs are not slowed.
          who_is_slowed: o.under_pacing.how_the_groups_overlap,
          about_the_new_engineers: o.about_the_new_engineers ?? null,
        },
        hard_limits_for_everyone: {
          means: "Slowing turned off: each person's monthly limit stops them when they reach it.",
          people_cut_off_this_month: t.blockedMonth, of_them_already_today: t.blockedToday, new_engineers_cut_off: t.newHiresCutOff, new_engineers_all_cut_off_by_day: t.newHiresCutOffBy,
          work_at_risk: r100(t.value), work_at_risk_is: "spend on work producing results that the limits stop",
        },
        fixing_the_waste: openWaste.length
          ? { fixable_waste: r(k.fixableWaste), lands_at_after_all_fixes: r(forecast({ ...ctx.demo, appliedFixes: [...ctx.demo.appliedFixes, ...allFixes] }, g).p50),
            open_fixes: openWaste.map((x) => ({ fix: nameOf(x.driver), saves: r(x.recoverable), ...(ownerName(x.driver.id) ? { goes_to: `the ${ownerName(x.driver.id)}` } : {}) })) }
          : { note: "No waste left to fix." },
        how_to_answer: "Answer for the choice asked about, using only that choice's figures. Doing nothing: where spend lands against the budget, the waste that keeps running (fixable_waste_still_running), and who is slowed: people_slowed, then who_is_slowed as it is worded. Never say the people over their limit are the ones slowed, and never say anyone is cut off. Hard limits for everyone: who would be cut off, and that their work is producing results. Say what happens to people as well as to spend.",
      };
      return { data, summary: `Doing nothing: about ${data.doing_nothing.share_of_runs_slowed_each_day_pct}% of runs slowed each day; hard limits for everyone: ${t.blockedMonth} people cut off this month` };
    },
  },
  {
    name: "people_summary",
    description: "How many people on a team are over their monthly limit (this month and already today), how many are new engineers, and how many are slowed instead. Counts only: chat doesn't list or rank people. Use it for who is over their limit, who spends the most, and who is affected.",
    shape: { group: GroupArg.optional() },
    phase: "Looked into it",
    run: (ctx, a) => {
      // All teams: the counts summed over the teams, and each team's, so an all-teams answer has its own figures.
      if (focus(ctx, a.group) === "all") {
        const by_team = TEAMS.map((x) => { const t = throttle(ctx.demo, x); return { team: GROUPS[x].name, over_monthly_limit_this_month: t.blockedMonth, already_over_today: t.blockedToday, people_slowed_or_held: pacing(ctx.demo, x).members.length }; });
        const sum = (k: "over_monthly_limit_this_month" | "already_over_today" | "people_slowed_or_held") => by_team.reduce((n, x) => n + x[k], 0);
        const data = {
          team: "All teams", over_monthly_limit_this_month: sum("over_monthly_limit_this_month"), already_over_today: sum("already_over_today"), people_slowed_or_held: sum("people_slowed_or_held"), by_team,
          names_and_ranking: "Not shown in chat. The Users tab lists each person with what they've spent, their limit, and whether they are slowed.",
          how_to_answer: "Give the counts for all teams in digits ('15 people'), then which teams they are on (by_team). For names, or who spends the most, say chat doesn't rank people and point to the Users tab. Never name or rank anyone.",
        };
        return { data, summary: `All teams: ${data.over_monthly_limit_this_month} over their monthly limit this month, ${data.people_slowed_or_held} slowed` };
      }
      const g = single(focus(ctx, a.group));
      const t = throttle(ctx.demo, g);
      const data = {
        team: GROUPS[g].name,
        over_monthly_limit_this_month: t.blockedMonth, already_over_today: t.blockedToday,
        ...overlapOf(ctx.demo, g),
        names_and_ranking: "Not shown in chat. The Users tab lists each person with what they've spent, their limit, and whether they are slowed.",
        how_to_answer: "Start with the count in digits ('15 people'). Say how many of them are new engineers; if you mention results, use about_the_new_engineers as it is worded. If you mention who is slowed, use how_the_groups_overlap; never call the slowed people 'others'. When also_over_their_limit_but_funded is above 0, say that many are past their limit and funded; with new_engineers_funded, say they are that many of the new_engineers_funded new engineers whose work is funded (the approved budget covers their work); never say nobody is over their limit then. For the new engineers' results, use about_the_new_engineers as it is worded: never attach the results to only the ones over their limit. For names, or who spends the most, say chat doesn't rank people and point to the Users tab, then at most the count over their limit; leave out the new engineers unless asked. Never name or rank anyone.",
      };
      return { data, summary: `${t.blockedMonth} over their monthly limit this month, ${t.blockedToday} already today` };
    },
  },
];
TOOLS.push(...SHAPED_TOOLS);

// Product questions: answer from the saved answer only (shaped only; the base output is unchanged).
const faq = TOOLS.find((t) => t.name === "lookup_faq")!;
const runFaq = faq.run;
faq.run = (ctx, a) => {
  const out = runFaq(ctx, a);
  if (answerArch() !== "shaped" || !(out.data as { answer?: string }).answer) return out;
  return { ...out, data: { ...(out.data as object), how_to_answer: "Answer from this answer only, in your own words; add no claim, example or figure it doesn't give." } };
};

// The person questions' rule, with the person's data (shaped only; the base output is unchanged).
const getUser = TOOLS.find((t) => t.name === "get_user")!;
const runUser = getUser.run;
getUser.run = (ctx, a) => {
  const out = runUser(ctx, a);
  if (answerArch() !== "shaped" || (out.data as { error?: string }).error) return out;
  const d = out.data as { workstream: string; with_pacing: string; workstream_growth: { evidence: string[] }[] };
  const results = d.workstream_growth.flatMap((x) => x.evidence).filter((e) => /\d/.test(e));
  const why = d.with_pacing.endsWith("covers their work") ? "Claude doesn't slow them: the added budget covers their work."
    : d.with_pacing.endsWith("within its budget") ? "Claude doesn't slow them: the team is within its budget, so nobody is slowed."
    : d.with_pacing.startsWith("not slowed")
    ? results.length ? `Claude doesn't slow them because their workstream, ${d.workstream}, is producing results (${results.join(", ")}), and work producing results is slowed last.` : "Claude doesn't slow them: the overrun is spread across the rest of the team."
    : "Claude slows some of their runs, like the rest of the team, so nobody is cut off.";
  return { ...out, data: { ...d, why_slowed_or_not: why, how_to_answer: "Say what they've spent and where they land against their monthly limit, then why_slowed_or_not in your own words, then the day a plain monthly limit would stop them, if any. The results belong to their workstream: say 'their workstream', not 'their work'." } };
};
export const SHAPED_ONLY = SHAPED_TOOLS.map((t) => t.name);

const ALL = TOOLS.map((t) => t.name);
const READ = ["get_forecast", "list_drivers", "get_evidence", "simulate_policy", "get_day", "get_user", "get_workstream", "get_pacing_health", "list_agents"];

/** Tool subset per agent. */
export const AGENT_TOOLS: Record<AgentId, string[]> = {
  connector: [...READ, "draft_policy_diff"],
  cache: [...READ, "draft_policy_diff", "send_to_owner_preview"],
  routing: [...READ, "draft_policy_diff"],
  funding: [...READ, "draft_rebalance_plan", "draft_override", "draft_cfo_brief"],
  chat: ALL,
  guide: [],
};

// Workstreams (their targets, moving budget between them, planned workstream work) only exist in the advanced view.
const ADVANCED_ONLY = ["draft_rebalance_plan", "draft_override", "get_workstream"];
export const toolsFor = (agent: AgentId) =>
  TOOLS.filter((t) => AGENT_TOOLS[agent].includes(t.name) && (isAdvanced() || !ADVANCED_ONLY.includes(t.name)) && (answerArch() === "shaped" || !SHAPED_ONLY.includes(t.name)));

/** Validate input with zod, run, and return JSON text for the model. */
export function callTool(ctx: ToolContext, name: string, input: unknown): { output: ToolOutput; text: string; isError: boolean } {
  const def = TOOLS.find((t) => t.name === name);
  if (!def) return { output: { data: null, summary: `Unknown tool ${name}` }, text: JSON.stringify({ error: `Unknown tool ${name}` }), isError: true };
  const parsed = z.object(def.shape).safeParse(input ?? {});
  if (!parsed.success) return { output: { data: null, summary: "Invalid input" }, text: JSON.stringify({ error: parsed.error.message }), isError: true };
  try {
    const args = parsed.data as Record<string, unknown>;
    const output = ctx.advanced === undefined ? def.run(ctx, args) : inView(ctx.advanced, () => def.run(ctx, args));
    return { output, text: JSON.stringify(output.data), isError: false };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { output: { data: null, summary: msg }, text: JSON.stringify({ error: msg }), isError: true };
  }
}
