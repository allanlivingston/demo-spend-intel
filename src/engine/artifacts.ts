// Artifacts are built only from engine values. Claude (later) chooses which to draft; it never writes their numbers.
import { levelOfTier } from "./confidence";
import { z } from "zod";
import { GROUPS } from "./data";
import { breakdown, kpis, usd } from "./insights";
import { askFor, driverEffects, evidenceTier, forecast, MAX_TARGET_CHANGE, poolOf, rebalancePlan, throttle, isDeclined } from "./model";
import { evidenceAge } from "./pacing";
import { ownerOf, policyRow } from "./routing";
import { SIGNAL_COUNTS } from "./evidence";
import type { DemoState, GroupId } from "./types";

const StatusZ = z.enum(["On budget", "Over budget"]);
const Landing = z.object({ p50: z.number(), p90: z.number(), status: StatusZ });

export const PolicyDiffZ = z.object({
  kind: z.literal("policy_diff"),
  id: z.string(),
  groupId: z.enum(["pe", "fpa", "mkt"]),
  driverIds: z.array(z.string()),
  rows: z.array(z.object({ driverId: z.string(), control: z.string(), before: z.string(), after: z.string(), savings: z.number(), method: z.string() })),
  total: z.number(),
  before: Landing,
  after: Landing,
  pool: z.number(),
});
export type PolicyDiff = z.infer<typeof PolicyDiffZ>;

export const RebalanceZ = z.object({
  kind: z.literal("rebalance_plan"),
  id: z.string(),
  groupId: z.enum(["pe", "fpa", "mkt"]),
  rungLabel: z.string(),
  requiredTier: z.number(),
  tier: z.number(),
  allowed: z.boolean(),
  reason: z.string(),
  donors: z.array(z.object({ name: z.string(), pace: z.number(), move: z.number() })),
  recipientName: z.string(),
  moved: z.number(),
  throttledBefore: z.number(),
  throttledAfter: z.number(),
  before: Landing,
  after: Landing,
  /** The stability rules this plan stays inside, in plain words. */
  limits: z.array(z.string()).optional(),
});
export type RebalanceArtifact = z.infer<typeof RebalanceZ>;

export const REASON_CODES = ["Planned SOC 2 audit prep", "Approved product launch", "New team onboarding", "Other"] as const;
export const FUNDING_PATHS = ["Pull from Q4 innovation budget", "Ask the budget owner"] as const;

export const OverrideZ = z.object({
  kind: z.literal("governed_override"),
  id: z.string(),
  groupId: z.enum(["pe", "fpa", "mkt"]),
  driverId: z.string(),
  driverLabel: z.string(),
  amount: z.number(),
  tier: z.number(),
  evidence: z.array(z.string()),
  suggestedReason: z.enum(REASON_CODES),
  suggestedFunding: z.enum(FUNDING_PATHS),
});
export type OverrideArtifact = z.infer<typeof OverrideZ>;

export const CfoBriefZ = z.object({
  kind: z.literal("cfo_brief"),
  id: z.string(),
  groupId: z.enum(["pe", "fpa", "mkt"]),
  groupName: z.string(),
  currentBudget: z.number(),
  requested: z.number(),
  newBudget: z.number(),
  p50: z.number(),
  p90: z.number(),
  statusBefore: StatusZ,
  statusAfter: StatusZ,
  fix: z.number(),
  fund: z.number(),
  waiting: z.number().optional(),
  /** Waste the admin declined to fix: part of the request, not new work. */
  declinedWaste: z.number().optional(),
  /** When the admin named their own amount: what asking for everything left once every fix is in would be. */
  full: z.number().optional(),
  covers: z.string().optional(),
  /** The brief in three lines: the request, why, and what is already done. */
  why: z.string().optional(),
  done: z.string().optional(),
  evidence: z.array(z.object({ tier: z.string(), count: z.number(), detail: z.string() })),
  overrideRate: z.number(),
  throttledAvoided: z.number(),
  recommendation: z.string(),
  /** Team-level return: shipped results (merged PRs, newly passing tests) per $1,000 spent so far. Never per task. */
  outputPer1k: z.number().optional(),
  markdown: z.string(),
});
export type CfoBrief = z.infer<typeof CfoBriefZ>;

export type Artifact = PolicyDiff | RebalanceArtifact | OverrideArtifact | CfoBrief | Handoff;

export const landing = (s: DemoState, g: GroupId) => {
  const f = forecast(s, g);
  return { p50: f.p50, p90: f.p90, status: f.status };
};

export function draftPolicyDiff(s: DemoState, g: GroupId, driverIds?: string[]): PolicyDiff {
  const open = driverEffects(s, g).filter((e) => e.driver.kind === "waste" && !e.fixed && !isDeclined(s, e.driver.id)).map((e) => e.driver);
  const chosen = driverIds?.length ? open.filter((d) => driverIds.includes(d.id)) : open;
  const rows = chosen.map(policyRow).filter((r): r is NonNullable<typeof r> => r !== null);
  const after: DemoState = { ...s, appliedFixes: [...s.appliedFixes, ...rows.map((r) => r.driverId)] };
  return {
    kind: "policy_diff",
    id: `pd-${rows.map((r) => r.driverId).join("+")}`,
    groupId: g,
    driverIds: rows.map((r) => r.driverId),
    rows,
    total: rows.reduce((a, r) => a + r.savings, 0),
    before: landing(s, g),
    after: landing(after, g),
    pool: poolOf(s, g),
  };
}

export function draftRebalance(s: DemoState, g: GroupId): RebalanceArtifact {
  const p = rebalancePlan(s, g);
  return {
    kind: "rebalance_plan",
    id: `rb-${g}-${s.sharingLevel}`,
    groupId: g,
    rungLabel: p.rungLabel,
    requiredTier: p.requiredTier,
    tier: p.tier,
    allowed: p.allowed,
    reason: p.reason,
    donors: p.donors.map((d) => ({ name: d.name, pace: d.pace, move: d.move })),
    recipientName: p.recipientName,
    moved: p.moved,
    throttledBefore: p.throttledBefore,
    throttledAfter: p.throttledAfter,
    before: landing({ ...s, rebalanceApplied: false }, g),
    after: landing({ ...s, rebalanceApplied: p.allowed }, g),
    limits: p.allowed ? rebalanceLimits(s, p) : [],
  };
}

function rebalanceLimits(s: DemoState, p: ReturnType<typeof rebalancePlan>): string[] {
  const age = evidenceAge(s, p.recipientId);
  return [
    `No workstream's target changes by more than ${Math.round(MAX_TARGET_CHANGE * 100)}% this month. The largest change is ${p.largestChange.name} at ${Math.round(p.largestChange.share * 100)}%.`,
    `Budget only comes from workstreams that have used less than half their target.`,
    ...(age.protectedRamp ? [`${p.recipientName} is new, so this budget is not taken back before ${age.settles ?? "its 30-day check"}.`] : []),
  ];
}

export function draftOverride(s: DemoState, g: GroupId, driverId = "b-soc2"): OverrideArtifact {
  const d = driverEffects(s, g).find((e) => e.driver.id === driverId)?.driver;
  if (!d) throw new Error(`No driver ${driverId} in ${g}`);
  return {
    kind: "governed_override",
    id: `ov-${driverId}`,
    groupId: g,
    driverId,
    driverLabel: d.label,
    amount: d.forward,
    tier: d.tier,
    evidence: d.evidence,
    suggestedReason: driverId === "b-soc2" ? "Planned SOC 2 audit prep" : "New team onboarding",
    suggestedFunding: "Ask the budget owner",
  };
}

/** Override rate: share of this month's growth drivers reclassified by a person. */
export function overrideRate(s: DemoState, g: GroupId): number {
  const growth = driverEffects(s, g).filter((e) => e.driver.kind === "growth");
  if (!growth.length) return 0;
  return growth.filter((e) => s.overrides.includes(e.driver.id)).length / growth.length;
}

/** amount: the admin's own figure ("ask for $2,000"), rounded up to $100. Without it, the brief asks for what is left
 *  once every fix is in. */
export function draftCfoBrief(s: DemoState, g: GroupId, amount?: number): CfoBrief {
  const f = forecast(s, g);
  const pool = poolOf(s, g);
  const b = breakdown(s, g);
  const fix = b.rows.filter((r) => r.side === "fix" && r.state === "open").reduce((a, r) => a + r.recoverable, 0);
  const waiting = kpis(s, g).waitingOnOwner;
  // What is left once every fix is in: the card's figure, whether or not the waste is fixed yet.
  const full = askFor(f.p50 - fix - waiting - pool);
  const custom = amount !== undefined && amount > 0 && askFor(amount) !== full;
  const requested = custom ? askFor(amount) : full;
  const newBudget = pool + requested;
  // New work to fund: what is still over budget once every fix, including the owner's, has shipped.
  const fund = Math.max(0, Math.round((f.p50 - fix - waiting - pool) / 100) * 100);
  // A fix the admin declined stays in the forecast, so the request covers it too: say so, never call it new work.
  const declinedWaste = Math.min(fund, Math.round(b.rows.filter((r) => r.side === "fix" && r.state === "declined" && r.driver.kind === "waste").reduce((a, r) => a + r.recoverable, 0) / 100) * 100);
  const counts = SIGNAL_COUNTS[g];
  const drivers = driverEffects(s, g).map((e) => e.driver);
  const evidence = [
    { tier: "Waste", count: counts[1] ?? 0, detail: fix > 0 ? `${usd(fix)} of fixable waste open` : waiting > 0 ? `${usd(waiting)} waiting on its owner; nothing else open` : "No open waste" },
    { tier: "Shipped work", count: counts[2] ?? 0, detail: drivers.filter((d) => d.tier === 2).flatMap((d) => d.evidence.slice(0, 2)).join(", ") || "None" },
    { tier: "Code still in use", count: s.tier3Arrived ? 27 : 0, detail: s.tier3Arrived ? "27 PRs still in use after 30 days" : "Too early to tell: the code is under 30 days old" },
    { tier: "Team reports", count: counts[4] ?? 0, detail: drivers.filter((d) => d.tier === 4).flatMap((d) => d.evidence).join(", ") || "None" },
  ];
  // Work still at risk today, the same figure the forecast shows; the increase removes it.
  const throttledBase = throttle(s, g).value;
  const rate = overrideRate(s, g);
  const tier = evidenceTier(s, g);
  const recommendation =
    custom
      ? requested < full ? `Approve ${usd(requested)}, part of the ${usd(full)} needed once every fix is in.`
        : full > 0 ? `Approve ${usd(requested)}: the ${usd(full)} needed once every fix is in, and ${usd(requested - full)} more.` : "No increase needed: the budget covers where spend lands."
      : requested === 0
      ? "No increase needed: the budget covers where spend lands."
      : declinedWaste >= fund
        ? `Approve ${usd(requested)}: all of it is waste you declined to fix.`
      : declinedWaste > 0
        ? `Approve ${usd(requested)}: new work with ${levelOfTier(Math.min(tier, 4)).toLowerCase()} confidence that it is producing results, and ${usd(declinedWaste)} of waste you declined to fix.`
        : `Approve ${usd(requested)}. The extra spend is new work with ${levelOfTier(Math.min(tier, 4)).toLowerCase()} confidence that it is producing results, not waste.`;
  const name = GROUPS[g].name;
  // Why: the new work and its two strongest signs that it is paying off.
  const growth = drivers.filter((d) => d.kind === "growth");
  // A request that is all declined waste (the new work already funded) gives that as the reason, never the new work
  // (round 40: "Request +$2,100 ... Why: 14 new engineers starting ..." after they were funded).
  const declinedNames = b.rows.filter((r) => r.side === "fix" && r.state === "declined" && r.driver.kind === "waste").map((r) => r.driver.plain ?? r.driver.label).map((x) => (/^(Jira|Claude|Opus|Sonnet|Haiku)\b/.test(x) ? x : x.charAt(0).toLowerCase() + x.slice(1)));
  const why = requested > 0 && declinedWaste > 0 && fund - declinedWaste <= 0 && declinedNames.length
    ? `Why: waste the team chose not to fix this month (${declinedNames.join(", ")}).`
    : growth.length
    ? `Why: ${growth.map((d) => `${(d.plain ?? d.label).charAt(0).toLowerCase()}${(d.plain ?? d.label).slice(1)} (${(d.plainEvidence ?? d.evidence).join(", ")})`).join("; ")}.`
    : "";
  // A fix sent to its owner counts as saved: it is in "waste fixed" like the ones the admin applies.
  const saved = Math.round(driverEffects(s, g).filter((e) => e.driver.kind === "waste" && e.fixed).reduce((a, e) => a + e.recovered, 0) / 100) * 100;
  const done = [saved > 0 && `Already done: ${usd(saved)} of waste fixed.`, fix > 0 && `Still to fix: ${usd(fix)} of waste.`, !custom && requested > 0 && declinedWaste > 0 && `${usd(declinedWaste)} of the request is waste the team chose not to fix this month.`,
    custom && requested < full && `With this, the team stays ${usd(full - requested)} over budget once every fix is in.`,
    custom && requested > full && (full > 0 ? `It asks for ${usd(requested - full)} more than the ${usd(full)} needed once every fix is in.` : "Nothing more is needed once every fix is in.")].filter(Boolean).join(" ");
  const outputPer1k = Math.round(((counts[2] ?? 0) / (f.actualToDate / 1000)) * 10) / 10;
  // What the request is made of. Waste still to fix is not in it: the request is what is left once every fix is in
  // (round 42: Claude said "the $6,700 of waste still to fix is part of the request", as this line used to).
  const coverParts = [fund > declinedWaste && `${usd(fund - declinedWaste)} of new work`, declinedWaste > 0 && `${usd(declinedWaste)} of waste you declined to fix`].filter((x): x is string => !!x);
  const covers = custom
    ? requested < full ? `It covers ${usd(requested)} of the ${usd(full)} needed once every fix is in.` : full > 0 ? `It covers the ${usd(full)} needed once every fix is in, and ${usd(requested - full)} more.` : "Nothing more is needed once every fix is in."
    : requested > 0 ? `It covers ${coverParts.length < 3 ? coverParts.join(" and ") : `${coverParts.slice(0, -1).join(", ")} and ${coverParts.at(-1)}`}.` : "";
  const statusAfter = forecast({ ...s, budgetRevisions: { ...s.budgetRevisions, [g]: newBudget } }, g).status;
  // The same three lines as the card.
  const markdown = [
    `# Budget owner brief: ${name}`,
    ``,
    `Request +${usd(requested)} for ${name} (${usd(pool)} to ${usd(newBudget)}).`,
    why,
    done,
  ].filter((l, i) => i < 3 || l).join("\n");
  return {
    kind: "cfo_brief", id: custom ? `cfo-${g}-${requested}` : `cfo-${g}`, groupId: g, groupName: name, currentBudget: pool, requested, newBudget,
    p50: f.p50, p90: f.p90, statusBefore: f.status, statusAfter, fix, fund, waiting, declinedWaste, covers, evidence, overrideRate: rate,
    throttledAvoided: throttledBase, recommendation, outputPer1k, markdown, why, done, ...(custom ? { full } : {}),
  };
}

// Re-exported for convenience in UI.
export { kpis };

// ---------- Hand-off preview (agents act only within the admin's permissions) ----------

export const HandoffZ = z.object({
  kind: z.literal("handoff"),
  id: z.string(),
  driverId: z.string(),
  recipient: z.string(),
  channel: z.string(),
  title: z.string(),
  body: z.string(),
});
export type Handoff = z.infer<typeof HandoffZ>;

/** Who a hand-off goes to, in a sentence ("sent the ticket to the Jira connector's owner"). */
export const handoffTo = (h: Handoff) => (h.driverId === "a-connector" ? "the Jira connector's owner" : ownerOf(h.driverId)?.short ?? h.recipient);
/** What is sent, in a sentence ("a ticket", "a pre-loaded Claude Code diagnostic session"). */
export const handoffWhat = (h: Handoff) => (h.channel === "Ticket draft" ? "a ticket" : `a ${h.channel.charAt(0).toLowerCase()}${h.channel.slice(1)}`);

export function draftHandoff(s: DemoState, g: GroupId, driverId: string): Handoff {
  const d = driverEffects(s, g).find((e) => e.driver.id === driverId)?.driver;
  if (!d) throw new Error(`No driver ${driverId} in ${g}`);
  if (driverId === "a-cache")
    return {
      kind: "handoff", id: `ho-${driverId}`, driverId, recipient: "Dev tools team, shared Claude Code setup",
      channel: "Pre-loaded Claude Code diagnostic session",
      title: "Shared session start breaks the prompt cache since day 12",
      body: `Since day 12 a shared hook adds the date at the top of every Claude Code session, so the start of each session changes and the cache hit rate fell from 78% to 31%, costing ${usd(d.forward)} to month end. The session opens on the shared hook with the cache usage attached; moving the date below the stable part fixes it. Detected from cache telemetry only: no prompt text was read. The fix is yours to apply.`,
    };
  return {
    kind: "handoff", id: `ho-${driverId}`, driverId, recipient: "Connector owner, Jira MCP",
    channel: "Ticket draft",
    title: "Jira MCP create_issue failing with 401",
    body: `9,400 retries since day 14 with 0 successful writes; every create_issue call returns 401. Projected cost if left running: ${usd(d.forward)} to month end. Auto-retry is paused pending admin approval. Likely cause: an expired service token.`,
  };
}
