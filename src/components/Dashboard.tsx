"use client";
// The month, pinned above the conversation: always the live figures, so every change made in the chat shows its effect
// here at once (the forecast rolls, the line glides). The chart and the Users/Agents tables open below the figures;
// the recommendations and drafts live in the conversation, where the admin acts on them.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { breakdown, forecast, GROUPS, kpis, ownerOf } from "@/engine";
import { begunOf, useStore } from "@/state/store";
import { Activity, Agents, Users, Workstreams } from "./Details";
import { HealthPanel } from "./HealthPanel";
import { DailyView, PacingChart } from "./PacingChart";
import { cx, PHONE, usd, useMedia } from "./ui";
import { markUsed } from "./NewDot";
import { SmoothHeight } from "./motion";
import { ask, busyOf, goToDraft } from "./chatShared";
import { pendingDraft, stepButton } from "@/state/chipRules";
import { startAgentRun } from "@/state/agentClient";
import { LearnMore, TAB_LABEL, TeamSwitch, type ForecastTab, type Learn } from "./ViewParts";

function Figure({ label, short, value, tone, learn }: { label: string; short?: string; value: string; tone?: string; learn?: Learn }) {
  // On a phone a long label would wrap and push its figure below the others, so it shortens.
  const text = short ? <><span className="sm:hidden">{short}</span><span className="max-sm:hidden">{label}</span></> : label;
  return (
    <div className="min-w-0">
      <div className="whitespace-nowrap text-[12px] uppercase tracking-wide text-muted">{learn ? <LearnMore learn={learn}>{text}</LearnMore> : text}</div>
      <div className={cx("text-[20px] font-semibold leading-7 tabular-nums sm:text-[24px] sm:leading-8", tone)}>{value}</div>
    </div>
  );
}


/** The window's height, for sizing the dashboard once the conversation starts. */
function useWindowHeight(): number {
  const [h, setH] = useState(() => (typeof window === "undefined" ? 900 : window.innerHeight));
  useEffect(() => {
    const on = () => setH(window.innerHeight);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return h;
}
/** Under this window height there's no room for the chart beside the conversation or the cards. */
const NO_CHART_BELOW = 700;
/** On arrival, the window height the chart doesn't get: the headline, figures and tabs above it (382px), the first
 *  card down to its buttons (257px) and the message box (104px). What's left is the chart's, 120 to 340px, so the
 *  first card's Decline, Ask and Fix it sit above the message box from about 865px tall. */
const FIRST_VIEW_OTHER = 743;

/** The chart's height: on arrival what the first card leaves (120 to 340px); once the chat starts the smaller of that
 *  and about a sixth of the window (120 to 300px), so it never grows; 170 on a phone. Laptop-height windows (up to
 *  about 1000px) get 260px at most on arrival; taller windows get a taller chart. */
export function chartHeight(winH: number, started: boolean, phone: boolean): number {
  const first = Math.max(120, Math.min(340, winH - FIRST_VIEW_OTHER));
  const later = Math.min(first, Math.max(120, Math.min(300, Math.round(winH * 0.17))));
  return phone ? 170 : started ? later : first;
}
/** From this height up, the line about slowed spend fits under the chart too. */
const SUMMARY_FROM = 1150;

export function Dashboard() {
  const { demo, group } = useStore();
  const [tab0, setTab] = useState<ForecastTab>("chart");
  // Reset demo and a new situation start on the chart, with every table folded again.
  const epoch = useStore((st) => st.epoch);
  useEffect(() => setTab("chart"), [epoch]);
  // The chart can be hidden; the figures can't. On arrival it takes what the first card leaves; once the
  // conversation starts, what the conversation leaves. A short screen hides it, a mid one shortens it, a tall one
  // keeps it. The reader's own show/hide choice wins and is remembered.
  const chartPref = useStore((st) => st.chartHidden);
  const setChartHidden = useStore((st) => st.setChartHidden);
  const started = useStore(begunOf);
  // After the first view the whole dashboard stays near a quarter of the window: the chart is about a sixth of it
  // (120 to 220px), and gone on a short window.
  const winH = useWindowHeight();
  // On a phone the chart starts folded, so the recommendations are on screen; tapping Chart opens it.
  const phone = useMedia(PHONE);
  const chartHidden = chartPref ?? (phone || winH < NO_CHART_BELOW);
  const summary = !started || winH >= SUMMARY_FROM;
  const chartH = chartHeight(winH, started, phone);
  const advanced = useStore((st) => st.advanced);
  const tabs = (Object.keys(TAB_LABEL) as ForecastTab[]).filter((t) => t === "daily" || advanced || t === "chart" || t === "users" || t === "agents");
  const tab = tabs.includes(tab0) ? tab0 : "chart";
  // A tab other than the chart is opened on purpose, so it shows; the chart follows the show/hide choice.
  const open = tab !== "chart" || !chartHidden;
  // A capped panel that scrolls (a long Users list) fades at its bottom edge while more rows are below, so a row cut
  // by the edge reads as "more below" and stays apart from the conversation under it.
  const panelRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  // A table less than a row taller than the cap shows whole: a last row cut by the edge looks broken, not "more below".
  const [whole, setWhole] = useState(false);
  useLayoutEffect(() => {
    const el = panelRef.current;
    if (!el) { setMore(false); setWhole(false); return; }
    const cap = (window.innerHeight * (tab === "chart" ? 75 : phone ? 26 : started ? 20 : 42)) / 100;
    const check = () => {
      const fits = !phone && el.scrollHeight > cap && el.scrollHeight - cap <= 56;
      setWhole(fits);
      setMore(!fits && el.scrollHeight - el.scrollTop - el.clientHeight > 2);
    };
    check();
    el.addEventListener("scroll", check, { passive: true });
    const ro = new ResizeObserver(check);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => { el.removeEventListener("scroll", check); ro.disconnect(); };
  }, [open, tab, epoch, phone, started, winH]);
  const auditCount = useStore((st) => st.audit.length);
  const messages = useStore((st) => st.messages);
  const busy = busyOf(messages);
  const f = forecast(demo, group);
  const k = kpis(demo, group);
  const step = stepButton(demo, group);
  const waiting = pendingDraft(messages)?.artifact?.id ?? null;
  const rows = breakdown(demo, group).rows;
  const fixLines = (state: string) => rows.filter((r) => r.side === "fix" && r.state === state).sort((a, b) => b.recoverable - a.recoverable).map((r) => ({ label: r.driver.plain ?? r.driver.label, value: usd(r.recoverable) }));
  const sentTo = rows.filter((r) => r.state === "sent").map((r) => ownerOf(r.driver.id)).find(Boolean);
  const third: { label: string; short?: string; value: string; tone: string; learn: Learn } =
    k.fixableWaste > 0 ? { label: group === "all" ? "Fixable waste, all teams" : "Fixable waste", short: "Fixable waste", value: usd(k.fixableWaste), tone: "text-warn-ink", learn: { lines: fixLines("open"), note: "Spend you can cut without losing work: retries that keep failing, an expensive model where a cheaper one does as well, lost reuse. The figure is what the fixes save by month end.", q: "Where does the fixable waste come from?" } }
    : k.waitingOnOwner > 0 ? { label: `Waiting on ${sentTo?.name.toLowerCase() ?? "owner"}`, short: "Waiting on fix", value: usd(k.waitingOnOwner), tone: "text-neutral-600", learn: { lines: fixLines("sent"), note: `Sent to ${sentTo?.short ?? "its owner"}. The forecast drops once they ship it.`, q: "What waits on the dev tools team?" } }
    : f.status === "Over budget" ? { label: "Over budget", value: usd(f.p50 - f.pool), tone: "text-bad", learn: { lines: [], note: `Forecast ${usd(f.p50)} against a ${usd(f.pool)} budget.`, q: "Why are we over budget?" } }
    : { label: "Versus budget", value: "On budget", tone: "text-ok-ink", learn: { lines: [], note: `Forecast ${usd(f.p50)} against a ${usd(f.pool)} budget.`, q: "Summarize spend" } };
  const pick = (t: ForecastTab) => {
    if (t === "chart" && tab === "chart") { setChartHidden(!chartHidden); return; }
    setTab(t);
    // Each tab opens at its top: a table scrolled down left the next one's header under the figures.
    panelRef.current?.scrollTo({ top: 0 });
    if (t === "chart" && chartHidden) setChartHidden(false);
    if (t === "daily") markUsed("daily-bars");
    if (t === "users") markUsed("tab-users");
    if (t === "agents") markUsed("tab-agents");
  };
  return (
    <section id="forecast" aria-label={`${group === "all" ? "All teams" : GROUPS[group].name} this month`}
      className="relative z-10 shrink-0 border-b border-black/[0.08] bg-canvas">
      <div className="mx-auto w-full max-w-[816px] px-4 sm:px-6 2xl:max-w-[1008px] 3xl:max-w-[1248px]">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 pt-3 sm:pt-4">
          <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-2 sm:gap-x-10">
            {/* Changes at once, with the figures beside it: a count-up showed a forecast that didn't match them. */}
            <Figure label="Forecast" value={usd(f.p50)} tone={f.p50 > f.pool ? "text-bad" : undefined} />
            <Figure label="Budget" value={usd(f.pool)} />
            {/* The next step on the way to on budget sits beside the figure it acts on: Fix all the waste (then what is
                left of it), then Ask for $6,100. While its draft waits it says so, as the cards do. */}
            <div id={step ? "next-step" : undefined} className="flex min-w-0 items-end gap-3">
              <Figure label={third.label} short={third.short} value={third.value} tone={third.tone} learn={third.learn} />
              {step && (waiting
                ? <button type="button" onClick={() => goToDraft(waiting)} className="mb-0.5 whitespace-nowrap rounded-md border border-accent px-2.5 py-1 text-[13px] font-medium text-accent-ink hover:bg-accent/5">Draft waiting</button>
                : <button type="button" data-walk="start" disabled={busy} onClick={() => startAgentRun(step.run)}
                    className="mb-0.5 whitespace-nowrap rounded-lg bg-ink px-3 py-1.5 text-[14px] font-medium text-white hover:bg-neutral-800 disabled:opacity-40">
                    {step.text}
                  </button>)}
            </div>
          </div>
          {/* Level with the figure labels: it names whose figures these are. */}
          <div className="self-start"><TeamSwitch s={{ demo, group }} /></div>
        </div>
        <div role="tablist" aria-label="Forecast views" className="mt-2 flex gap-4 overflow-x-auto text-[14px] [scrollbar-width:none]">
          {tabs.map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t && open} onClick={() => pick(t)}
              className={cx("-mb-px inline-flex items-center gap-1 whitespace-nowrap border-b-2 py-1.5", tab === t && open ? "border-accent font-medium" : "border-transparent text-muted hover:text-ink")}>
              {t === "chart" ? "Chart" : TAB_LABEL[t]}{t === "activity" && auditCount > 0 ? ` (${auditCount})` : ""}
            </button>
          ))}
          {open && (
            <button type="button" onClick={() => { setTab("chart"); setChartHidden(true); }} aria-label="Close"
              className="ml-auto inline-flex shrink-0 items-center gap-1 whitespace-nowrap py-1.5 text-[13px] text-muted hover:text-ink">
              Hide<ChevronDown size={14} className="rotate-180" />
            </button>
          )}
          {!open && (
            <button type="button" onClick={() => pick("chart")}
              className="ml-auto inline-flex shrink-0 items-center gap-1 whitespace-nowrap py-1.5 text-[13px] text-muted hover:text-ink">
              Show chart<ChevronDown size={14} />
            </button>
          )}
        </div>
      </div>
      {/* What's open sits under the figures, capped so the conversation keeps most of the screen; a long table scrolls.
          Once the chat starts a table keeps to about a fifth of the window, near the chart's height, so the cards in
          Claude's reply stay in view. (At 30% the figures and a table took 40% and hid them.)
          On a phone there isn't room to push the conversation down, so it opens over it instead. */}
      {open && (
        <div key={epoch} ref={panelRef} style={whole ? { maxHeight: "none" } : undefined} className={cx("mx-auto w-full max-w-[816px] overflow-y-auto border-t border-neutral-100 px-2 [scrollbar-gutter:stable] max-sm:border-b sm:px-4 2xl:max-w-[1008px] 3xl:max-w-[1248px]", tab === "chart" ? "max-h-[75vh]" : cx("max-sm:max-h-[26vh]", started ? "max-h-[20vh]" : "max-h-[42vh]"))}>
          {/* When the chat starts the chart shortens: the height glides, so the conversation below moves smoothly. */}
          {/* Keyed by tab: a new tab takes its own height at once, so a click aimed below it lands; changes within a
              tab (the chart shortening as the chat starts, Show all) glide. */}
          <SmoothHeight key={tab}>
          {tab === "chart" && <PacingChart onDay={(q, c) => ask(q, [c])} height={chartH} summary={summary} />}
          {tab === "daily" && <DailyView />}
          {tab === "workstreams" && <Workstreams onFollowUp={(q, c) => ask(q, [c])} busy={busy} />}
          {tab === "users" && <Users onFollowUp={(q, c) => ask(q, [c])} busy={busy} />}
          {tab === "agents" && <Agents onFollowUp={(q, c) => ask(q, [c])} busy={busy} />}
          {tab === "health" && <HealthPanel onAsk={(q, c) => ask(q, [c])} busy={busy} />}
          {tab === "activity" && <Activity />}
          </SmoothHeight>
          {more && <div aria-hidden className="pointer-events-none sticky bottom-0 -mt-10 h-10 bg-gradient-to-t from-canvas to-transparent" />}
        </div>
      )}
    </section>
  );
}
