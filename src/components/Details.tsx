"use client";
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { evidenceAge, levelOfTier, ownerOf, recoveryOf, overLimitOf, pacing, userNote, SCENARIOS, TODAY, RUNG_LABEL as LEVEL_LABEL, GROUP_IDS, GROUPS, agentsOf, usersOf, workstreamPaces, type GroupId } from "@/engine";
import { useStore } from "@/state/store";
import { Term, TierBadge, cx, usd } from "./ui";
import { YourRules } from "./Rules";

const groupsOf = (g: GroupId | "all"): GroupId[] => (g === "all" ? GROUP_IDS : [g]);

type FollowUp = (question: string, context: string) => void;
// Shown on the row the pointer is on (or keyboard focus is in); always shown where there is no hover, like touch screens.
const FOLLOW = "whitespace-nowrap rounded-md px-2 py-1 text-[13px] text-neutral-600 hover:bg-neutral-100 hover:text-ink disabled:opacity-40 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100";

// ---------- Workstreams ----------

export function Workstreams({ onFollowUp, busy }: { onFollowUp: FollowUp; busy: boolean }) {
  const { demo, group } = useStore();
  return (
    <div className="py-2">
      {groupsOf(group).map((g) => (
        <div key={g}>
          {group === "all" && <div className="px-4 pb-1 pt-2 text-[12px] font-semibold uppercase tracking-wide text-muted">{GROUPS[g].name}</div>}
          {workstreamPaces(demo, g).map((w) => {
            const pm = pacing(demo, g).members.filter((m) => m.workstreamId === w.ws.id);
            const share = pm.length ? pm.reduce((a, m) => a + m.trim, 0) / pm.length : 0;
            const who = pm.length ? `${Math.round(share * 100)}% slowed` : "Not slowed";
            const over = w.landing > w.target;
            const barPct = Math.min(100, (w.landing / Math.max(w.target, w.landing)) * 100);
            return (
              <div key={w.ws.id} className="group grid grid-cols-[250px_1fr_90px_90px_140px_80px] items-center gap-3 px-4 py-2 text-[15px] hover:bg-neutral-50/70">
                <span className="flex min-w-0 items-center gap-2">
                  <TierBadge tier={w.tier} />
                  <span className="min-w-0">
                    <span className="block truncate">{w.ws.name}</span>
                    {(() => {
                      const a = evidenceAge(demo, w.ws.id);
                      return (
                        <span className={cx("block truncate text-[12px]", a.isNew ? "text-sky-700" : "text-muted")}
                          title={`Forecast based ${Math.round(a.ownWeight * 100)}% on this workstream's own history and ${100 - Math.round(a.ownWeight * 100)}% on the team average.${a.settles ? ` ${a.settles.charAt(0).toUpperCase() + a.settles.slice(1)}.` : ""}${a.protectedRamp ? " Budget moved here is not taken back before then." : ""}`}>
                          {a.isNew ? `New · ${a.label}` : a.label}
                        </span>
                      );
                    })()}
                  </span>
                </span>
                <div className="h-1.5 rounded-full bg-neutral-100">
                  <div className={cx("h-1.5 rounded-full", over ? "bg-bad" : w.pace < 0.5 ? "bg-neutral-400" : "bg-ok")} style={{ width: `${barPct}%` }} />
                </div>
                <span className={cx("text-right tabular-nums", over && "text-bad")}>{usd(w.landing)}<span className="block text-[12px] text-muted">forecast</span></span>
                <span className="text-right tabular-nums">{usd(w.target)}<span className="block text-[12px] text-muted">target</span></span>
                <span className={cx("text-right text-[13px]", share >= 0.2 ? "text-bad" : pm.length ? "text-warn-ink" : "text-muted")} title={pm.length ? `${pm.length} people. Cheaper model first, then paused runs, then runs held for a few hours.` : undefined}>{who}</span>
                <button type="button" disabled={busy} className={FOLLOW}
                  onClick={() => onFollowUp(`Follow up on workstream: ${w.ws.name}`, `${w.ws.name} (${GROUPS[g].name}): is forecast at ${usd(w.landing)} against a ${usd(w.target)} target, ${who.toLowerCase()}, ${levelOfTier(w.tier)} confidence; ${(() => { const a = evidenceAge(demo, w.ws.id); return `${a.label}, the estimate leans ${Math.round(a.ownWeight * 100)}% on its own data${a.settles ? `, ${a.settles}` : ""}${a.protectedRamp ? ", in a protected ramp" : ""}`; })()}.`)}>
                  Follow up
                </button>
              </div>
            );
          })}
        </div>
      ))}
      <p className="px-4 pb-1 pt-2 text-[13px] text-muted">Confidence shows how much evidence there is that a workstream&apos;s spend is producing results. New workstreams are forecast from the team average until they have their own history.</p>
    </div>
  );
}

// ---------- Users ----------


/** "Monthly limit $600, or $250 for new engineers." For several teams, each limit with the teams that use it. */
function limitsLine(groups: GroupId[], anyNew: boolean): string {
  const by = new Map<number, string[]>();
  for (const g of groups) by.set(GROUPS[g].memberLimit, [...(by.get(GROUPS[g].memberLimit) ?? []), GROUPS[g].name]);
  const main = groups.length === 1 ? `Monthly limit ${usd(GROUPS[groups[0]].memberLimit)}`
    : `Monthly limits: ${[...by].map(([lim, names]) => `${usd(lim)} in ${names.join(" and ")}`).join(", ")}`;
  return `${main}${anyNew ? `, or ${usd(GROUPS.pe.newMemberLimit)} for new engineers` : ""}.`;
}

export function Users({ onFollowUp, busy }: { onFollowUp: FollowUp; busy: boolean }) {
  const { demo, group } = useStore();
  const simple = !useStore((st) => st.advanced);
  const users0 = usersOf(demo, group);
  const pace = new Map(pacing(demo, group).members.map((m) => [m.id, m]));
  // Over their monthly limit first, then others slowed by the team's pacing, then the rest. "over" and "slowed" are
  // what the header counts: someone the approved budget covers, or on a team within its budget, is neither.
  const statusOf = (u: (typeof users0)[number]) => {
    const p = pace.get(u.id);
    const cut = u.blockDay ? ` A plain monthly limit would cut them off on day ${u.blockDay}.` : "";
    if (!p) {
      const o = overLimitOf(demo, u);
      if (o === "funded") return { text: "Funded", tone: "text-ok-ink", rank: 2, kind: "ok", title: `Over their monthly limit, and the added budget covers their work, so nothing is slowed.${cut}` };
      if (o === "on-budget") return { text: "Not slowed", tone: "text-muted", rank: 2, kind: "ok", title: `Over their monthly limit, but the team is within its budget, so nothing is slowed.${cut}` };
      if (o === "protected") return { text: `${u.spent >= u.limit ? "Over limit" : "Goes over"} · protected`, tone: "text-ok-ink", rank: 0, kind: "over", title: `Over their monthly limit, but their work is producing results, so other spend is slowed first.${cut}` };
      if (u.isNew && Object.keys(demo.budgetRevisions ?? {}).length > 0) return { text: "Funded", tone: "text-ok-ink", rank: 2, kind: "ok", title: "The added budget covers their work." };
      return { text: "Not slowed", tone: "text-muted", rank: 2, kind: "ok", title: undefined };
    }
    if (p.step === "blocked") return { text: `Blocked day ${p.blockDay}`, tone: "text-bad", rank: 0, kind: "over", title: `Hard caps would block them on day ${p.capsBlockDay}.` };
    const title = `From day ${TODAY + 1}: ${Math.round(p.trim * 100)}% of runs slowed, ${Math.round(p.hardShare * 100)}% of them held a few hours.${p.capsBlockDay ? ` A plain monthly limit would cut them off on day ${p.capsBlockDay}.` : ""}`;
    return { text: p.capsBlockDay ? `${u.spent >= u.limit ? "Over limit" : "Goes over"} · ${Math.round(p.trim * 100)}% slowed` : `${Math.round(p.trim * 100)}% slowed`, tone: p.capsBlockDay ? "text-bad" : "text-warn-ink", rank: p.capsBlockDay ? 0 : 1, kind: p.capsBlockDay ? "over" : "slowed", title };
  };
  const users = users0.map((u) => ({ ...u, st: statusOf(u), note: userNote(u, pace.get(u.id) ?? null) })).sort((a, b) => a.st.rank - b.st.rank || (a.blockDay ?? 99) - (b.blockDay ?? 99) || b.landing - a.landing);
  // In the default view with one team selected, every row would show the same team, so the column is dropped.
  const showTeam = !simple || group === "all";
  // On a phone the name, forecast and status fit; spend so far and the team column wait for a wider screen.
  const cols = cx("grid-cols-[1fr_56px_128px_76px]", showTeam ? "sm:grid-cols-[1.2fr_1.3fr_80px_80px_150px_80px]" : "sm:grid-cols-[2fr_80px_80px_150px_80px]");
  const blocked = users.filter((u) => u.st.kind === "over").length;
  // Everyone slowed, including those over their limit, as chat counts them ("70 slowed, including 9 who go over their limit"):
  // "61 more slowed" read as 79.
  const slowedNow = (u: (typeof users)[number]) => { const p = pace.get(u.id); return !!p && p.step !== "blocked"; };
  const slowed = users.filter(slowedNow).length;
  const overSlowed = users.filter((u) => u.st.kind === "over" && slowedNow(u)).length;
  // The first rows, then the rest on request: no scroll box inside the scrolling page. Five rows keeps the tab about the
  // height of Agents, so switching tabs doesn't resize the dashboard much.
  const [all, setAll] = useState(false);
  const FIRST = 5;
  const shown = all ? users : users.slice(0, FIRST);
  return (
    <div className="pb-2">
      <div className="flex flex-wrap items-center px-4 pb-1 pt-3 text-[13px] text-muted">
        {users.length} people{blocked ? <span className="text-bad">&nbsp;· {blocked} go over their monthly limit</span> : null}{slowed ? <span className="text-warn-ink">&nbsp;· {slowed} slowed{overSlowed ? `, including ${overSlowed} who go over their limit` : ""}</span> : null}
        {blocked > 0 && <span className="ml-auto max-sm:hidden">Over limit first</span>}
        {/* The limit each status is measured against, so "over their monthly limit" can be checked against the rows. */}
        <span className="flex basis-full flex-wrap items-center gap-x-3">
          <span className="flex-1">{limitsLine(group === "all" ? GROUP_IDS : [group], users.some((u) => u.isNew))}</span>
          {/* In the header, not under the rows: once the chat starts the pinned panel is short and the rows' end is out of view. */}
          {users.length > FIRST && (
            <button type="button" onClick={() => setAll(!all)} className="font-medium text-accent-ink hover:underline">
              {all ? "Show fewer" : `Show all ${users.length} people`}
            </button>
          )}
        </span>
      </div>
      <div>
        <div className={cx("grid gap-2", cols, " bg-white px-4 py-1.5 text-[12px] uppercase tracking-wide text-muted")}>
          <span>Name</span>{showTeam && <span className="max-sm:hidden">{simple ? "Team" : "Workstream"}</span>}<span className="text-right max-sm:hidden">So far</span><span className="text-right">Forecast</span><span className="pl-3">Status</span><span />
        </div>
        {shown.map((u) => {
          const status = u.st.text;
          return (
            <div key={u.id} className={cx("group grid items-center gap-2", cols, " border-t border-neutral-50 px-4 py-1.5 text-[15px] hover:bg-neutral-50/70")}>
              <span className="truncate">
                {u.name}
                {/* On a phone the status says what matters about new engineers; the tag needs room the name hasn't got. */}
                {u.isNew && <span className="ml-1.5 rounded bg-sky-50 px-1 text-[11px] text-sky-700 max-sm:hidden">New</span>}
              </span>
              {showTeam && <span className="truncate text-[13px] text-muted max-sm:hidden">{simple ? u.team : `${group === "all" ? `${u.team} · ` : ""}${u.workstream}`}</span>}
              <span className="text-right tabular-nums max-sm:hidden">{usd(u.spent)}</span>
              <span className="text-right tabular-nums">{usd(u.landing)}</span>
              <span className={cx("truncate pl-3 text-[13px]", u.st.tone)} title={`${u.st.title ? `${u.st.title}\n\n` : ""}${u.note ? `What they see: "${u.note}"` : "No note shown to them yet."}`}>
                {/* On a phone "Over limit · protected" doesn't fit; the header already says "over their monthly limit". */}
                {status.startsWith("Over limit · ") ? <><span className="sm:hidden">{withTerm(status.replace("Over limit · ", "Over · "))}</span><span className="max-sm:hidden">{withTerm(status)}</span></> : status}
              </span>
              <button type="button" disabled={busy} className={FOLLOW}
                onClick={() => onFollowUp(`Follow up on ${u.name}`, `${u.name}, ${u.team}${simple ? "" : `, ${u.workstream}`}${u.isNew ? ", joined this month" : ""}: ${usd(u.spent)} so far, is forecast at ${usd(u.landing)}, limit ${usd(u.limit)}, ${status.toLowerCase()}${u.st.title ? ` (${u.st.title})` : ""}.${u.note ? ` They see: "${u.note}"` : ""}`)}>
                Follow up
              </button>
            </div>
          );
        })}
        {/* After the whole list, a way back without scrolling up to the header. */}
        {all && (
          <button type="button" onClick={() => setAll(false)} className="w-full border-t border-neutral-100 px-4 py-2 text-left text-[13px] font-medium text-accent-ink hover:bg-neutral-50">
            Show fewer
          </button>
        )}
      </div>
    </div>
  );
}

// ---------- Agents ----------

/** What each agent source is doing, in words that say whether to act. */
function agentStatus(a: { id: string; state: "running" | "fixed" | "sent" | "waiting" | "funded"; kind: "base" | "waste" | "growth"; saves?: number }) {
  // The team by name: "owner" alone read as the budget owner.
  const team = ownerOf(a.id)?.short.replace(/^the /, "") ?? "its owner";
  if (a.state === "fixed") return { text: "Fixed", tone: "text-ok-ink" };
  if (a.state === "funded") return { text: "Funded", tone: "text-ok-ink" };
  if (a.state === "sent") return { text: `Sent to ${team}`, tone: "text-ok-ink" };
  if (a.state === "waiting") return { text: `With ${team}`, tone: "text-warn-ink" };
  if (a.kind === "waste") return { text: a.saves ? `saves ${usd(a.saves)}` : "Waste: fix it", tone: "text-warn-ink" };
  if (a.kind === "growth") return { text: "New work", tone: "text-ok-ink" };
  return { text: "Running", tone: "text-muted" };
}

export function Agents({ onFollowUp, busy }: { onFollowUp: FollowUp; busy: boolean }) {
  const { demo, group } = useStore();
  // Most expensive first, as the caption says.
  const agents = agentsOf(demo, group).slice().sort((a, b) => b.landing - a.landing);
  // One team selected: every row would show the same team, so the column is dropped.
  const showTeam = group === "all";
  // On a phone the team column waits for a wider screen, as in Users, and the status sits under the name, so the name
  // has room (beside a status column it wrapped onto four lines).
  const cols = cx("grid-cols-[1fr_72px_76px]", showTeam ? "sm:grid-cols-[2fr_1fr_100px_110px_80px]" : "sm:grid-cols-[3fr_100px_110px_80px]");
  return (
    <div className="pb-2">
      <div className={cx("grid gap-2 px-4 pb-1.5 pt-3 text-[12px] uppercase tracking-wide text-muted", cols)}>
        <span>Agent source</span>{showTeam && <span className="max-sm:hidden">Team</span>}<span className="text-right">Forecast</span><span className="pl-3 max-sm:hidden">Status</span><span />
      </div>
      {agents.map((a) => {
        const st = agentStatus(a);
        return (
        <div key={a.id} className={cx("group grid items-center gap-2 border-t border-neutral-50 px-4 py-1.5 text-[15px] hover:bg-neutral-50/70", cols)}>
          <span className="leading-snug" title={a.label}>{a.label}{a.note && <span className="text-muted">: {a.note}</span>}<span className={cx("block text-[13px] sm:hidden", st.tone)}>{st.text}</span></span>
          {showTeam && <span className="truncate text-[13px] text-muted max-sm:hidden">{a.team}</span>}
          <span className="text-right tabular-nums">{usd(a.landing)}</span>
          <span className={cx("pl-3 text-[13px] max-sm:hidden", st.tone)}>{st.text}</span>
          <button type="button" disabled={busy} className={FOLLOW}
            onClick={() => onFollowUp(`Follow up on agent: ${a.label}`, `${a.label} (${a.team}): ${a.note ? `the ${a.note} ` : ""}is forecast at ${usd(a.landing)} this month, ${st.text.toLowerCase()}.`)}>
            Follow up
          </button>
        </div>
        );
      })}
    </div>
  );
}

// ---------- Activity ----------

/** Audit rows store ids; show names. */
/** "protected" in a status, with what it means on hover or tap. */
const withTerm = (st: string) => st.endsWith("protected") ? <>{st.slice(0, -"protected".length)}<Term def="Their work is producing results, so their runs aren't slowed.">protected</Term></> : st;

const NAMES: Record<string, string> = {
  ...Object.fromEntries(Object.values(SCENARIOS).flatMap((sc) => sc.drivers.map((d) => [d.id, `${d.plain ?? d.label}${d.kind === "waste" && recoveryOf(d) > 0 ? ` (saves ${usd(recoveryOf(d))})` : ""}`]))),
  ...Object.fromEntries(GROUP_IDS.map((g) => [g, GROUPS[g].name])),
  ...LEVEL_LABEL,
};
const readable = (s: string) => s.startsWith("Sharing level ") ? `Within ${(NAMES[s.slice(14)] ?? s.slice(14)).toLowerCase()} sharing` : readable0(s);
const readable0 = (s: string) => s.replace(/[a-z0-9]+(?:-[a-z0-9]+)*/gi, (w) => NAMES[w] ?? w);

/** Plain past-tense titles for audit actions, with a dot color by kind. */
function activityTitle(action: string): { title: string; tone: string } {
  if (action === "Apply policy") return { title: "Applied fix", tone: "bg-ok" };
  if (action === "Revert policy") return { title: "Undid fix", tone: "bg-neutral-400" };
  if (action === "Apply rebalance") return { title: "Moved unused budget", tone: "bg-ok" };
  if (action === "Shipped fix") return { title: "Owner shipped fix", tone: "bg-ok" };
  // "Sent fix to Dev tools team" -> "Sent fix to the dev tools team".
  if (action.startsWith("Sent")) return { title: action.replace(/ to (.+)$/, (_, n: string) => ` to the ${n.charAt(0).toLowerCase()}${n.slice(1)}`), tone: "bg-accent" };
  if (action.startsWith("Declined")) return { title: action, tone: "bg-neutral-400" };
  if (action.endsWith("by your rule")) return { title: action, tone: "bg-ok" };
  if (action === "Removed rule" || action === "Gave a reason") return { title: action, tone: "bg-neutral-400" };
  return { title: action, tone: "bg-accent" };
}

export function Activity() {
  const audit = useStore((s) => s.audit);
  const [copied, setCopied] = useState(false);
  const rows = [...audit].reverse();
  const csv = () => {
    const head = "seq,time,actor,action,detail,confidence,reason,funding_path";
    const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const body = audit.map((e) => [e.seq, e.at, e.actor, e.action, e.detail, e.evidenceTier ? levelOfTier(e.evidenceTier) : "", e.reasonCode, e.fundingPath].map(q).join(","));
    navigator.clipboard?.writeText([head, ...body].join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="pb-2">
      <YourRules />
      {!rows.length && <p className="px-4 py-6 text-[15px] text-muted">No policy changes yet. Everything you apply, send or approve in the chat is recorded here.</p>}
      {rows.length > 0 && <div className="flex justify-end px-4 pt-2">
        <button type="button" onClick={csv} className="flex items-center gap-1 text-[13px] text-muted hover:text-ink">
          {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? "Copied" : "Copy as CSV"}
        </button>
      </div>}
      <div className="divide-y divide-black/[0.06]">
        {rows.map((e) => {
          const what = activityTitle(e.action);
          return (
            <div key={e.seq} className="flex items-start gap-3 px-4 py-2.5">
              <span className={cx("mt-[7px] h-2 w-2 shrink-0 rounded-full", what.tone)} />
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-[450] text-ink">{what.title}</div>
                <div className="text-[14px] text-muted">{/rule/i.test(e.action) && !e.action.endsWith("by your rule") ? e.detail : readable(e.detail)}</div>
                {(e.reasonCode || e.fundingPath) && <div className="text-[13px] text-muted">{[e.reasonCode, e.fundingPath].filter(Boolean).join(" · ")}</div>}
              </div>
              <div className="shrink-0 text-right text-[13px] leading-5 text-muted">
                <div className="tabular-nums">{new Date(e.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</div>
                <div className="max-w-[180px] truncate" title={e.actor}>{e.actor}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
