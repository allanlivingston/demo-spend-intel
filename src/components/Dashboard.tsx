"use client";
// The month, pinned above the conversation: always the live figures, so every change made in the chat shows its effect
// here at once (the forecast rolls, the line glides). The chart and the Users/Agents tables open below the figures;
// the recommendations and drafts live in the conversation, where the admin acts on them.
import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { breakdown, forecast, GROUPS, kpis, monthStrip, ownerOf } from "@/engine";
import { begunOf, useStore } from "@/state/store";
import { Activity, Agents, Users, Workstreams } from "./Details";
import { HealthPanel } from "./HealthPanel";
import { PacingChart } from "./PacingChart";
import { cx, PHONE, usd, useMedia } from "./ui";
import { markUsed } from "./NewDot";
import { SmoothHeight, useJustNow, useRoll } from "./motion";
import { ask, busyOf } from "./chatShared";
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

/** The forecast, rolling from where it was heading when a change the user made moves it. Keyed by team where it is
 *  used, so switching team shows the new team's figure at once instead of rolling from the last team's. */
function ForecastFigure({ p50, pool, from }: { p50: number; pool: number; from: number | null }) {
  const lands = useRoll(p50, from, 600, 250);
  return <Figure label="Forecast" value={usd(lands === p50 ? p50 : Math.round(lands / 100) * 100)} tone={lands > pool ? "text-bad" : undefined} />;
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
 *  card down to its buttons (257px) and the message box (104px). What's left is the chart's, 120 to 260px, so the
 *  first card's Decline, Ask and Fix it sit above the message box from about 865px tall. */
const FIRST_VIEW_OTHER = 743;

/** The chart's height: on arrival what the first card leaves (120 to 260px); once the chat starts the smaller of that
 *  and about a sixth of the window (120 to 220px), so it never grows; 120 with the daily bars open; 170 on a phone. */
export function chartHeight(winH: number, started: boolean, barsOpen: boolean, phone: boolean): number {
  const first = Math.max(120, Math.min(260, winH - FIRST_VIEW_OTHER));
  const later = Math.min(first, Math.max(120, Math.min(220, Math.round(winH * 0.17))));
  return Math.min(phone ? 170 : started ? later : first, barsOpen ? 120 : Infinity);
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
  // Once the chat starts on a shorter window the slowed line folds away, and the daily bars open and close from the tab
  // row instead (bringing the line back with them while open).
  const dailyOpen = useStore((st) => !!st.dailyOpen);
  const setDailyOpen = useStore((st) => st.setDailyOpen);
  const roomy = !started || winH >= SUMMARY_FROM;
  const summary = roomy || dailyOpen;
  // With the daily bars open the chart drops to its shortest (120, as once the chat starts), so the chart and the bars
  // together take about the room the chart alone did and the cards below keep theirs.
  const barsOpen = dailyOpen;
  const chartH = chartHeight(winH, started, barsOpen, phone);
  const advanced = useStore((st) => st.advanced);
  const tabs = (Object.keys(TAB_LABEL) as ForecastTab[]).filter((t) => advanced || t === "chart" || t === "users" || t === "agents");
  const tab = tabs.includes(tab0) ? tab0 : "chart";
  // A tab other than the chart is opened on purpose, so it shows; the chart follows the show/hide choice.
  const open = tab !== "chart" || !chartHidden;
  const barsLink = tab === "chart" && open && !roomy && monthStrip(demo, group).people > 0;
  // A capped panel that scrolls (a long Users list) fades at its bottom edge while more rows are below, so a row cut
  // by the edge reads as "more below" and stays apart from the conversation under it.
  const panelRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = panelRef.current;
    if (!el) { setMore(false); return; }
    const check = () => setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 2);
    check();
    el.addEventListener("scroll", check, { passive: true });
    const ro = new ResizeObserver(check);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => { el.removeEventListener("scroll", check); ro.disconnect(); };
  }, [open, tab, epoch]);
  const auditCount = useStore((st) => st.audit.length);
  const busy = busyOf(useStore((st) => st.messages));
  const f = forecast(demo, group);
  // A change the user just made: the forecast rolls from where it was heading, in step with the chart's line.
  const ghost = useStore((st) => st.ghost);
  const justNow = useJustNow();
  const k = kpis(demo, group);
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
    if (t === "chart" && chartHidden) setChartHidden(false);
    if (t === "users") markUsed("tab-users");
    if (t === "agents") markUsed("tab-agents");
  };
  return (
    <section id="forecast" aria-label={`${group === "all" ? "All teams" : GROUPS[group].name} this month`}
      className="relative z-10 shrink-0 border-b border-black/[0.08] bg-canvas">
      <div className="mx-auto w-full max-w-[816px] px-4 sm:px-6 2xl:max-w-[1008px]">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 pt-3 sm:pt-4">
          <div className="flex min-w-0 gap-x-4 sm:gap-x-10">
            <ForecastFigure key={group} p50={f.p50} pool={f.pool} from={justNow && ghost ? ghost.at(-1)?.p50 ?? null : null} />
            <Figure label="Budget" value={usd(f.pool)} />
            <Figure label={third.label} short={third.short} value={third.value} tone={third.tone} learn={third.learn} />
          </div>
          <TeamSwitch s={{ demo, group }} />
        </div>
        <div role="tablist" aria-label="Forecast views" className="mt-2 flex gap-4 overflow-x-auto text-[14px] [scrollbar-width:none]">
          {tabs.map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t && open} onClick={() => pick(t)}
              className={cx("-mb-px inline-flex items-center gap-1 whitespace-nowrap border-b-2 py-1.5", tab === t && open ? "border-accent font-medium" : "border-transparent text-muted hover:text-ink")}>
              {t === "chart" ? "Chart" : TAB_LABEL[t]}{t === "activity" && auditCount > 0 ? ` (${auditCount})` : ""}
            </button>
          ))}
          {/* With the slowed line folded away, the daily bars open and close from here. */}
          {barsLink && (
            <button type="button" onClick={() => { setDailyOpen(!dailyOpen); markUsed("daily-bars"); }} aria-expanded={dailyOpen}
              className="ml-auto inline-flex shrink-0 items-center gap-1 whitespace-nowrap py-1.5 text-[13px] text-muted hover:text-ink">
              {dailyOpen ? "Hide daily bars" : "Show daily bars"}<ChevronDown size={14} className={dailyOpen ? "rotate-180" : undefined} />
            </button>
          )}
          {open && (
            <button type="button" onClick={() => (tab === "chart" ? setChartHidden(true) : setTab("chart"))} aria-label="Close"
              className={cx(!barsLink && "ml-auto", "inline-flex shrink-0 items-center gap-1 whitespace-nowrap py-1.5 text-[13px] text-muted hover:text-ink")}>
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
          On a phone there isn't room to push the conversation down, so it opens over it instead. */}
      {open && (
        <div key={epoch} ref={panelRef} className={cx("mx-auto w-full max-w-[816px] overflow-y-auto border-t border-neutral-100 px-2 max-sm:border-b sm:px-4 2xl:max-w-[1008px]", tab === "chart" ? "max-h-[75vh]" : cx("max-sm:max-h-[26vh]", started ? "max-h-[30vh]" : "max-h-[42vh]"))}>
          {/* When the chat starts the chart shortens: the height glides, so the conversation below moves smoothly. */}
          <SmoothHeight>
          {tab === "chart" && <PacingChart onDay={(q, c) => ask(q, [c])} height={chartH} summary={summary} barsLink={!barsLink} />}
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
