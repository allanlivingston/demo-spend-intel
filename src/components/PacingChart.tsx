"use client";
import { useEffect, useRef, useState } from "react";
import { Area, Bar, BarChart, Cell, CartesianGrid, ComposedChart, Line, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, usePlotArea, useXAxisScale, useYAxisScale, XAxis, YAxis, ZIndexLayer } from "recharts";
import { DAYS, dayInfo, driverEffects, forecast, GROUP_IDS, GROUPS, monthStrip, pacing, TODAY, usd100, type DemoState, type GroupId, type GroupSelection } from "@/engine";
import { useStore, type Snapshot } from "@/state/store";
import { useUi } from "@/state/ui";
import { cx, PHONE, Term, usd, usdK, useMedia } from "./ui";
import { markUsed } from "./NewDot";
import { reducedMotion, useJustNow, useRoll } from "./motion";

/** The live chart's last axis top, so a team switch can glide the scale from it (the chart may remount). */
let lastTop: number | null = null;
/** The live chart's last team and what it drew, so a team switch can blend the lines from it. */
let lastTeam: { group: string; line: number[]; band: ([number, number] | undefined)[]; pool: number } | null = null;
const TEAM_MS = 360;

/** Chart readouts round to $100, like the rest of the app. */


/**
 * The month's spend curve. Clicking any day asks Claude what happened (or is forecast) that day.
 * With snap, it draws an earlier copy as it was at that point in the conversation.
 */
/** Every five days: enough to read a date off the line without the labels turning into noise. */
const DAY_TICKS = { ticks: [1, 5, 10, 15, 20, 25, 30], interval: 0 as const };

/** Axis labels at an even step (5k, 10k, 20k, 25k, 50k or 100k), at most six steps, never above the top. */
const tickStep = (top: number) => [5_000, 10_000, 20_000, 25_000, 50_000, 100_000].find((x) => top / x <= 4) ?? Math.ceil(top / 4 / 100_000) * 100_000;
function evenTicks(top: number) {
  const step = tickStep(top);
  return Array.from({ length: Math.floor(top / step) + 1 }, (_, k) => k * step);
}

/** height: the plot's height in px (260 by default; the pinned dashboard passes less once the chat starts).
 *  summary: the "slowed" line under the chart (the pinned dashboard drops it when short of room). */
export function PacingChart({ onDay, snap, height = 260, summary = true }: { onDay?: (question: string, context: string) => void; snap?: Snapshot; height?: number; summary?: boolean }) {
  const store = useStore();
  const phone = useMedia(PHONE);
  const { advanced } = store;
  const demo = snap?.demo ?? store.demo;
  const group = snap?.group ?? store.group;
  const ghost = snap ? null : store.ghost;
  const f = forecast(demo, group);
  // A change the user just made: the forecast line first draws where it was heading, then moves to where it lands now.
  const justNow = useJustNow();
  // The chart library doesn't blend a line between two data sets reliably, so the blend is done here: 0 is the old line,
  // 1 the new one, over 600ms, easing out.
  // Each change the forecast line shows is one blend: on the chart that mounts with it, and again for a later change while
  // it stays up (Apply, the budget owner's approval). Every line moves with the same blend, so none trails the others.
  const [morph, setMorph] = useState(() => ({ ghost, run: !snap && justNow && ghost ? 1 : 0 }));
  const [mix, setMix] = useState(morph.run ? 0 : 1);
  if (!snap && ghost !== morph.ghost) {
    const moved = !!ghost && !reducedMotion() && ghost.some((p, i) => { const q = f.series[i]; return !!q && Math.abs((p.actual ?? p.p50 ?? 0) - (q.actual ?? q.p50 ?? 0)) > 1; });
    setMorph({ ghost, run: moved ? morph.run + 1 : morph.run });
    setMix(moved ? 0 : 1);
  }
  const morphing = morph.run > 0;
  useEffect(() => {
    if (!morph.run) return;
    let raf = 0;
    let t0 = 0;
    const step = (now: number) => {
      if (!t0) t0 = now;
      const p = Math.min(1, (now - t0) / 600);
      setMix(1 - Math.pow(1 - p, 3));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    // A short pause first, so the eye finds the old line before it moves.
    const wait = setTimeout(() => (raf = requestAnimationFrame(step)), 250);
    return () => { clearTimeout(wait); cancelAnimationFrame(raf); };
  }, [morph.run]);
  // Switching team: every line, the range and the budget blend from the last team's over 360ms, in step with the scale,
  // so nothing snaps. Kept in a module variable because the chart may remount.
  const [teamFrom, setTeamFrom] = useState(() => (!snap && justNow && lastTeam && lastTeam.group !== group ? lastTeam : null));
  const [tmix, setTmix] = useState(teamFrom ? 0 : 1);
  const prevGroup = useRef(group);
  useEffect(() => {
    if (snap || prevGroup.current === group) return;
    prevGroup.current = group;
    if (lastTeam && lastTeam.group !== group && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { setTeamFrom(lastTeam); setTmix(0); }
  }, [snap, group]);
  useEffect(() => {
    if (!teamFrom) return;
    let raf = 0, t0 = 0;
    const step = (now: number) => {
      if (!t0) t0 = now;
      const p = Math.min(1, (now - t0) / TEAM_MS);
      setTmix(p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);
      if (p < 1) raf = requestAnimationFrame(step); else setTeamFrom(null);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [teamFrom]);
  const tb = (was: number | undefined, now: number) => (teamFrom && was !== undefined && tmix < 1 ? was + (now - was) * tmix : now);
  const groups: GroupId[] = group === "all" ? GROUP_IDS : [group];
  const yAt = (day: number) => {
    const p = f.series[day - 1];
    return tb(teamFrom?.line[day - 1], p.actual ?? p.p50 ?? 0);
  };

  const causes = groups.flatMap((g) => driverEffects(demo, g).filter((e) => e.driver.marker && (advanced || e.driver.id !== "b-soc2")).map((e) => e.driver));
  // Cause dots only in the advanced view. In the default view the chart stays clean, and hovering a recommendation
  // card marks the day its cause started (live chart only).
  const markers = advanced ? causes : [];
  const hoverId = useUi((u) => u.hoverDriver);
  const hovered = !advanced && onDay ? causes.find((d) => d.id === hoverId) : undefined;
  // The whole month for everyone who hits a limit: bursty days included, under both policies.
  const ms = monthStrip(demo, group);
  // The day-1 "runs held" dot only explains the advanced comparison lines; the daily bars already show it in the default view.
  const blockDays = advanced ? ms.firstBlocks : {};
  const fixedState = (id: string) => (demo.appliedFixes.includes(id) ? "fixed" : (demo.handedOff ?? []).includes(id) ? "with owner" : null);
  const cum = (i: number) => { const p = f.series[i]; return p.actual ?? p.p50 ?? 0; };
  const thrArr = ms.throttled;
  const blkArr = ms.blocked;
  const anyHeld = ms.people > 0;
  const { days: stripDays, paceGroup, paceTeam } = dailyData(demo, group);
  // Spend with limits on, from day 1: the no-limits line minus what was held back up to each day.
  let heldSoFar = 0;
  // The payoff of a change: the forecast came down from where it was heading. The space between the old line and the
  // new one is what the change saves; it fills as the line glides down.
  // What is saved counts from where the month was heading before any of the admin's fixes, not from the last step
  // (round 36: one fix at a time read "was $52,800 · saved $2,100", then "was $50,700 · saved $4,600"). The line still
  // glides from where it was.
  // It stays once the budget is raised too (round 38: the band and "saved $10,800" went away on approval, though the
  // walkthrough points to it).
  const fixedAny = demo.appliedFixes.length > 0 || (demo.handedOff ?? []).length > 0;
  const start = !advanced && ghost && fixedAny ? forecast({ ...demo, appliedFixes: [], handedOff: [] }, group).series : null;
  const wasEnd = start?.at(-1)?.p50 ?? null;
  const saved = wasEnd !== null ? Math.round((wasEnd - f.p50) / 100) * 100 : 0;
  const showSaved = saved >= 100;
  const pool = tb(teamFrom?.pool, f.pool);
  const data = f.series.map((p, i) => {
    heldSoFar += thrArr[i] + blkArr[i];
    const was = ghost?.[i] ? (ghost[i].actual ?? ghost[i].p50 ?? cum(i)) : cum(i);
    const line = tb(teamFrom?.line[i], mix < 1 ? was + (cum(i) - was) * mix : cum(i));
    const fb = teamFrom?.band[i];
    const band = p.band && fb ? [tb(fb[0], p.band[0]), tb(fb[1], p.band[1])] as [number, number] : teamFrom ? undefined : p.band;
    const lineAt = (j: number) => {
      const wj = ghost?.[j] ? (ghost[j].actual ?? ghost[j].p50 ?? cum(j)) : cum(j);
      return tb(teamFrom?.line[j], mix < 1 ? wj + (cum(j) - wj) * mix : cum(j));
    };
    // The stretch of the forecast above the budget, drawn red; it starts one day early so it joins the line.
    const future = i + 1 >= TODAY;
    const over = !advanced && future && (line > pool || (i + 1 < f.series.length && lineAt(i + 1) > pool)) ? Math.round(line) : undefined;
    const top = start?.[i]?.p50 ?? was;
    const savedBand = showSaved && future && top - line > 1 ? [Math.round(line), Math.round(top)] as [number, number] : undefined;
    return { ...p, band, over, savedBand, actual: p.actual !== undefined ? Math.round(line) : undefined, forecastLine: i + 1 >= TODAY ? Math.round(line) : undefined, noLimits: Math.round(line), limited: anyHeld ? Math.round(cum(i) - heldSoFar) : undefined, ghost: (start ?? ghost)?.[i]?.p50 ?? undefined };
  });
  // Event labels: one per dot (throttle days within 4 days share one). EventLabels places them in pixels so none overlap.
  const throttleLabels = Object.entries(blockDays)
    .filter(([day], i, all) => !(i > 0 && +day - +all[i - 1][0] < 4))
    .map(([day]) => ({ key: `b${day}`, day: +day, value: yAt(+day), text: `${Object.entries(blockDays).filter(([d]) => +d >= +day && +d - +day < 4).reduce((a, [, c]) => a + c, 0)} people: some runs held`, color: "#C4452F" }));
  const labels: EventLabel[] = [
    ...markers.map((d) => ({ key: d.id, day: d.startDay, value: yAt(d.startDay), text: `${d.marker!.replace(/^Day \d+:\s*/, "")}${fixedState(d.id) === "fixed" ? " · fixed" : fixedState(d.id) ? " · sent to dev tools" : ""}`, color: fixedState(d.id) ? "#999" : "#555" })),
    ...throttleLabels,
    ...(hovered ? [{ key: `h-${hovered.id}`, day: hovered.startDay, value: yAt(hovered.startDay), text: `${hovered.marker!.replace(/^Day \d+:\s*/, "")} · day ${hovered.startDay}`, color: hovered.kind === "waste" ? "#9A6512" : "#2F6B43" }] : []),
  ].sort((a, b) => a.day - b.day);
  // Marker labels stay hidden until the pointer is over the chart; a hovered or tapped dot shows its own label, and
  // right after a change the newly fixed causes show theirs for a few seconds.
  const [pinned, setPinned] = useState<string | null>(null);
  const [flash, setFlash] = useState<string[]>(() => (morphing ? markers.filter((d) => fixedState(d.id)).map((d) => d.id) : []));
  useEffect(() => {
    if (!flash.length) return;
    const t = setTimeout(() => setFlash([]), 4000);
    return () => clearTimeout(t);
  }, [flash]);
  const dotTap = useRef(false);
  const shownLabels = new Set([...flash, ...(pinned ? [pinned] : []), ...(hovered ? [`h-${hovered.id}`] : [])]);
  const dots = [...markers.map((d) => ({ day: d.startDay, value: yAt(d.startDay) })), ...(hovered ? [{ day: hovered.startDay, value: yAt(hovered.startDay) }] : []), ...Object.keys(blockDays).map((d) => ({ day: +d, value: yAt(+d) }))];
  const yMax = Math.max(f.pool, ...f.series.map((p) => p.p90 ?? 0), ...(start ?? ghost ?? []).map((p) => p.p90 ?? 0)) * 1.05;
  // The top rounds up to half a tick step, so the budget line never floats above the last labelled tick (a $70,000
  // budget gets an $80k tick) and keeps clear of the Today label at the top.
  const half = tickStep(yMax) / 2;
  const top0 = Math.ceil(yMax / half) * half;
  // The budget line sits at least 24px below the top of the plot, clear of the "Today" label.
  const plotH = Math.max(60, height - 26);
  let top = top0;
  while ((top - f.pool) / top * plotH < 24) top += half;
  // Switching team changes the scale: it glides there instead of snapping (not on page load).
  const shownTop = Math.round(useRoll(top, !snap && justNow ? lastTop : null, 360));
  useEffect(() => { if (!snap) lastTop = top; }, [snap, top]);
  useEffect(() => {
    if (snap) return;
    lastTeam = { group, line: f.series.map((_, i) => cum(i)), band: f.series.map((p) => p.band as [number, number] | undefined), pool: f.pool };
  });

  return (
    <div className="group/chart">
      {/* On a phone the chart has no room for end labels: the same line sits above it. */}
      {!advanced && phone && !teamFrom && mix >= 1 && (
        <div className={cx("px-4 pt-2 text-[13px]", morphing && "settle-in")}>
          {showSaved && <span className="text-muted">Was {usd(wasEnd!)} · <span className="font-semibold text-ok-ink">saved {usd100(saved)}</span> · </span>}
          <span className="font-semibold">{usd(f.p50)}</span>
          <span className={f.status === "Over budget" ? "text-bad" : "text-ok-ink"}> · {f.status === "Over budget" ? `${usd100(f.p50 - f.pool)} over` : "on budget"}</span>
          {f.p90 - f.p50 >= 100 && <span className="block text-[12px] text-muted">high case {usd100(f.p90)}</span>}
        </div>
      )}
      <div id={onDay ? "forecast-chart" : undefined} className="px-1 pt-2" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={data}
            margin={{ top: 10, right: 24, bottom: 0, left: 8 }}
            className="cursor-pointer"
            onClick={(st) => {
              const day = Number(st?.activeLabel);
              // A tap on a dot shows its label; it isn't a question about the day.
              if (dotTap.current) { dotTap.current = false; return; }
              if (!day || !onDay) return;
              markUsed("chart-day");
              const d = dayInfo(demo, group, day);
              const parts = [d.past ? `Day ${day}: ${usd(d.spend)} spent` : `Day ${day}: about ${usd(d.spend)} forecast`, ...d.events.map((e) => `started: ${e}`), d.blocked ? `${d.blocked} people go over their monthly limit` : ""].filter(Boolean);
              onDay(day > TODAY ? `What's expected on day ${day}?` : `What happened on day ${day}?`, parts.join("; "));
            }}
          >
            <CartesianGrid stroke="#eef0f3" vertical={false} />
            <XAxis dataKey="day" tick={{ fontSize: 12 }} tickLine={false} axisLine={{ stroke: "#e2e8f0" }} {...DAY_TICKS} />
            <YAxis domain={[0, shownTop]} allowDataOverflow ticks={evenTicks(top).filter((t) => t <= shownTop + 1)} interval={0} tickFormatter={usdK} tick={{ fontSize: 12 }} tickLine={false} axisLine={false} width={52} />
            {/* No hover box: the axis gives the day and the labels give the events. The cursor line stays to show which day a click asks about. */}
            <Tooltip content={() => null} />
            <Area dataKey="band" name="Likely range" fill={f.p50 > f.pool ? "#D97757" : "#A3A3A3"} fillOpacity={f.p50 > f.pool ? 0.12 : 0.16} stroke="none" isAnimationActive />
            {advanced && <Line dataKey="plan" name="Pacing plan" stroke="#D97757" strokeWidth={1} dot={false} isAnimationActive={false} />}
            {ghost && <Line dataKey="ghost" name="Forecast before your changes" stroke="#94a3b8" strokeOpacity={0.5} strokeDasharray="4 4" dot={false} isAnimationActive={false} />}
            {showSaved && <Area dataKey="savedBand" name="Saved by your changes" fill="#3F8F5A" fillOpacity={0.16 * mix} stroke="none" isAnimationActive={false} />}
            <Line dataKey="actual" name="Actual" stroke="#191919" strokeWidth={2} dot={false} isAnimationActive={false} />
            {advanced && anyHeld && <Line dataKey="limited" name="Spend with pacing and caps" stroke="#D97757" strokeWidth={2} strokeDasharray="2 3" dot={false} isAnimationActive={false} />}
            <Line dataKey={advanced ? "noLimits" : "forecastLine"} name={advanced ? "No limits, from day 1" : "Forecast"} stroke="#191919" strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
            {!advanced && <Line dataKey="over" name="Over budget" stroke="#C4452F" strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} legendType="none" />}
            <ReferenceLine y={tb(teamFrom?.pool, f.pool)} stroke="#191919" strokeDasharray="2 4" label={{ value: `Budget ${usd(f.pool)}`, position: "insideTopLeft", fontSize: 12, fill: "#555" }} />
            <ReferenceLine x={TODAY} stroke="#cbd5e1" label={{ value: "Today", position: "insideTop", fontSize: 11, fill: "#888" }} />
            {markers.map((d) => (
              <ReferenceDot
                key={d.id}
                x={d.startDay}
                y={yAt(d.startDay)}
                r={6}
                fill={fixedState(d.id) ? "#B8B8B8" : d.kind === "waste" ? "#C98A1B" : "#3F8F5A"}
                stroke="#fff"
                strokeWidth={2}
                style={{ cursor: "pointer" }}
              />
            ))}
            {hovered && (
              <ReferenceDot x={hovered.startDay} y={yAt(hovered.startDay)} r={6} fill={hovered.kind === "waste" ? "#C98A1B" : "#3F8F5A"} stroke="#fff" strokeWidth={2} />
            )}
            {Object.entries(blockDays).map(([day]) => (
              <ReferenceDot
                key={`b${day}`}
                x={+day}
                y={yAt(+day)}
                r={5}
                fill="#C4452F"
                stroke="#fff"
                strokeWidth={2}
                style={{ cursor: "pointer" }}
              />
            ))}
            {!advanced && !teamFrom && !phone && <EndLabels was={showSaved ? wasEnd : null} now={f.p50} low={cum(DAYS - 8)} pool={f.pool} saved={saved} show={mix >= 1} fresh={morphing} high={f.p90} />}
            <DotHits labels={labels.filter((l) => !l.key.startsWith("h-"))} onHover={setPinned} onTap={(k) => { dotTap.current = true; setPinned((p) => (p === k ? null : k)); }} />
            <EventLabels
              shown={shownLabels}
              labels={labels}
              dots={dots}
              lines={[data.map((p) => p.noLimits), ...(advanced && anyHeld ? [data.map((p) => p.limited)] : []), ...(advanced ? [data.map((p) => p.plan as number | undefined)] : [])]}
              fixed={[{ text: `Budget ${usd(f.pool)}`, value: f.pool, at: "budget" }, { text: "Today", day: TODAY, at: "top" }]}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="h-3" />
      {anyHeld && summary && <DailySummary data={stripDays} pace={pacing(demo, paceGroup)} team={paceTeam} />}
    </div>
  );
}

/**
 * Labels at the end of the forecast: where it was heading (grey, when a change brought it down), where it lands now
 * and how that compares with the budget, and what the change saved, in the green band. They appear once the line has
 * settled.
 */
function EndLabels({ was, now, low, pool, saved, show, fresh, high }: { was: number | null; now: number; low: number; pool: number; saved: number; show: boolean; fresh: boolean; high?: number }) {
  const xs = useXAxisScale();
  const ys = useYAxisScale();
  if (!xs || !ys || !show) return null;
  const xEnd = xs(DAYS, { position: "middle" });
  const yNow = ys(now);
  if (xEnd === undefined || yNow === undefined) return null;
  const x = xEnd - 12;
  const gap = now - pool;
  // Over budget or on budget, as the status says (whole dollars).
  const over = Math.round(now) > pool;
  const verdict = over ? `${usd100(gap)} over` : "on budget";
  const tone = over ? "#C4452F" : "#2F7A4A";
  const yWas = was !== null ? ys(was) ?? null : null;
  // The landing sits under the end of the line, clear of the "was" label above it.
  // The label spans the last week or so; it sits under the lowest point of the line there, so it never crosses it.
  const nowY = Math.max(yNow + 20, (ys(low) ?? yNow) + 16, yWas !== null ? yWas + 36 : 0);
  return (
    <g className={fresh ? "settle-in" : undefined} style={{ pointerEvents: "none" }}>
      {yWas !== null && <text x={x} y={yWas - 8} textAnchor="end" fontSize={12} fill="#888">was {usd(was!)}<tspan fontWeight={600} fill="#2F7A4A"> · saved {usd100(saved)}</tspan></text>}
      <text x={x} y={nowY} textAnchor="end" fontSize={12} fontWeight={600} fill="#191919">
        {usd(now)}<tspan fontWeight={500} fill={tone}> · {verdict}</tspan>
      </text>
      {/* The forecast is a range until it proves accurate: the top of the shaded band, in figures (Claude's "high case"). */}
      {high !== undefined && high - now >= 100 && <text x={x} y={nowY + 15} textAnchor="end" fontSize={11} fill="#888">high case {usd100(high)}</text>}
    </g>
  );
}

type EventLabel = { key: string; day: number; value: number; text: string; color: string };
type Box = { l: number; t: number; r: number; b: number };

let measureCtx: CanvasRenderingContext2D | null | undefined;
/** Width of an 11px chart label in the page's font. */
function labelWidth(text: string) {
  if (measureCtx === undefined) measureCtx = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (!measureCtx) return text.length * 6;
  measureCtx.font = `11px ${getComputedStyle(document.body).fontFamily}`;
  return measureCtx.measureText(text).width;
}

const hit = (a: Box, b: Box, gap = 2) => a.l < b.r + gap && b.l < a.r + gap && a.t < b.b + gap && b.t < a.b + gap;

/**
 * The chart's event labels, laid out in pixels from the chart's own scales. Each sits on a leader line above its dot,
 * left-aligned; if that spot overlaps another label, a dot, a spend line or the chart's Budget and Today labels, it
 * tries right-aligned, then a row higher, then below the dot, until it finds a free spot.
 */
/** Invisible targets over each marker dot: hovering one shows its label; on a touch screen, tapping does. */
function DotHits({ labels, onHover, onTap }: { labels: EventLabel[]; onHover: (key: string | null) => void; onTap: (key: string) => void }) {
  const xs = useXAxisScale();
  const ys = useYAxisScale();
  if (!xs || !ys) return null;
  return (
    <ZIndexLayer zIndex={2000}>
      <g>
        {labels.map((l) => {
          const cx = xs(l.day, { position: "middle" });
          const cy = ys(l.value);
          if (cx === undefined || cy === undefined) return null;
          return (
            <circle key={l.key} cx={cx} cy={cy} r={11} fill="transparent" style={{ cursor: "pointer" }}
              onPointerEnter={(e) => { if (e.pointerType === "mouse") onHover(l.key); }}
              onPointerLeave={(e) => { if (e.pointerType === "mouse") onHover(null); }}
              onPointerUp={(e) => { if (e.pointerType !== "mouse") onTap(l.key); }} />
          );
        })}
      </g>
    </ZIndexLayer>
  );
}

function EventLabels({ shown, labels, dots, lines, fixed }: {
  shown: Set<string>;
  labels: EventLabel[];
  dots: { day: number; value: number }[];
  lines: (number | undefined)[][];
  fixed: { text: string; value?: number; day?: number; at: "budget" | "top" }[];
}) {
  const xs = useXAxisScale();
  const ys = useYAxisScale();
  const plot = usePlotArea();
  if (!xs || !ys || !plot) return null;
  const X = (day: number) => xs(day, { position: "middle" });
  const Y = (v: number) => ys(v);
  const H = 13; // one 11px line of text
  const obstacles: Box[] = [];
  for (const d of dots) {
    const x = X(d.day), y = Y(d.value);
    if (x !== undefined && y !== undefined) obstacles.push({ l: x - 7, t: y - 7, r: x + 7, b: y + 7 });
  }
  // Spend lines, sampled between days so a label never sits on one.
  for (const line of lines) {
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i], b = line[i + 1];
      const x0 = X(i + 1), x1 = X(i + 2);
      if (a === undefined || b === undefined || x0 === undefined || x1 === undefined) continue;
      for (const t of [0, 0.25, 0.5, 0.75]) {
        const x = x0 + (x1 - x0) * t, y = Y(a + (b - a) * t);
        if (y !== undefined) obstacles.push({ l: x - 2, t: y - 2, r: x + 2, b: y + 2 });
      }
    }
  }
  for (const f of fixed) {
    const w = labelWidth(f.text) + 8;
    if (f.at === "budget" && f.value !== undefined) {
      const y = Y(f.value);
      if (y !== undefined) obstacles.push({ l: plot.x, t: y, r: plot.x + w + 6, b: y + 18 });
    } else if (f.day !== undefined) {
      const x = X(f.day);
      if (x !== undefined) obstacles.push({ l: x - w / 2, t: plot.y, r: x + w / 2, b: plot.y + 16 });
    }
  }
  const right = plot.x + plot.width;
  const placed: { l: EventLabel; box: Box; x: number; y: number; above: boolean }[] = [];
  // Closest spot first: above the dot (left-aligned, then right-aligned), a row higher each time; below only when above is full.
  const spots = [
    ...Array.from({ length: 8 }, (_, k) => [{ above: true, k, end: false, cost: k }, { above: true, k, end: true, cost: k + 0.5 }]).flat(),
    ...Array.from({ length: 5 }, (_, k) => [{ above: false, k, end: false, cost: k + 2.2 }, { above: false, k, end: true, cost: k + 2.7 }]).flat(),
  ].sort((a, b) => a.cost - b.cost);
  // Only labels on screen make room for each other: a hidden label never pushes a shown one away from its dot.
  for (const l of [...labels].sort((a, b) => Number(shown.has(b.key)) - Number(shown.has(a.key)))) {
    const x = X(l.day), y = Y(l.value);
    if (x === undefined || y === undefined) continue;
    const w = labelWidth(l.text) + 4;
    const taken = [...obstacles, ...placed.filter((p) => shown.has(p.l.key)).map((p) => p.box)];
    let chosen: { box: Box; above: boolean } | null = null;
    for (const s of spots) {
      const t = s.above ? y - 20 - s.k * 16 - H : y + 12 + s.k * 16;
      const left = Math.max(plot.x, Math.min(s.end ? x + 3 - w : x - 3, right - w));
      const box = { l: left, t, r: left + w, b: t + H };
      if (box.t < plot.y - 8 || box.b > plot.y + plot.height - 2) continue;
      if (taken.some((o) => hit(box, o))) continue;
      chosen = { box, above: s.above };
      break;
    }
    if (!chosen) {
      const left = Math.max(plot.x, Math.min(x - 3, right - w));
      chosen = { box: { l: left, t: y - 20 - H, r: left + w, b: y - 20 }, above: true };
    }
    placed.push({ l, x, y, ...chosen });
  }
  // Drawn above the chart's own lines (today, the hover line), so nothing cuts through a label.
  return (
    <ZIndexLayer zIndex={1900}>
    <g pointerEvents="none">
      {/* Every leader line first, then every label on top, so a label's white halo covers a line passing behind it. */}
      {placed.map(({ l, box, x, y, above }) => (
        <line key={`${l.key}-line`} className={cx("ev-label", shown.has(l.key) && "ev-on")} x1={x} x2={x} y1={above ? y - 7 : y + 7} y2={above ? box.b - 1 : box.t + 1} stroke={l.color} strokeOpacity={0.35} />
      ))}
      {placed.map(({ l, box }) => (
        <text key={`${l.key}-text`} className={cx("ev-label", shown.has(l.key) && "ev-on")} x={box.l + 2} y={box.t + 10} fontSize={11} fill={l.color} paintOrder="stroke" stroke="#fff" strokeWidth={4}>{l.text}</text>
      ))}
    </g>
    </ZIndexLayer>
  );
}

type StripDay = { day: number; ran: number; rerouted: number; paused: number; hard: number; stopped: number };
type StepKey = Exclude<keyof StripDay, "day">;

const C_RAN_PAST = "#b8b8b8";
const C_RAN_FUTURE = "#e0e0e0";
/** One ladder, lightest response first. */
const STEPS: { key: Exclude<StepKey, "ran">; label: string; color: string; text: string }[] = [
  { key: "rerouted", label: "Cheaper model", color: "#F2CF8A", text: "#9A6A12" },
  { key: "paused", label: "Short wait", color: "#E3A63B", text: "#9A6A12" },
  { key: "hard", label: "Held a few hours", color: "#D9693F", text: "#B04A26" },
  { key: "stopped", label: "Stopped for the month", color: "#9E2A1C", text: "#9E2A1C" },
];

function StripTip({ active, payload, label }: { active?: boolean; payload?: { payload: StripDay }[]; label?: number | string }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="rounded-md border border-neutral-200 bg-white px-2.5 py-1.5 text-[12px] shadow-md">
      <div className="font-medium">Day {label}{Number(label) <= TODAY ? "" : " (forecast)"}</div>
      {/* A day's total to the nearest $100, like every figure on the page; its slowed parts are tens of dollars, so to $10. */}
      <div>{Number(label) <= TODAY ? "Ran" : "Forecast"}: {usd100(d.ran)}</div>
      {STEPS.filter((st) => Math.round(d[st.key] / 10) > 0).map((st) => <div key={st.key} style={{ color: st.text }}>{st.label}: {usd(Math.round(d[st.key] / 10) * 10)}</div>)}
    </div>
  );
}

/**
 * The daily bars in one line: from today, the share of runs pacing slows (the same figure the brief and Claude give),
 * and the steps it takes. It is spread evenly over the days left, as the bars show, so the line names no particular
 * days (it once said "on people's busiest days", which the bars and Claude's answer contradicted). In the Daily tab it
 * carries the bars' legend too.
 */
function DailySummary({ data, pace, team, legend = false, none = false }: { data: StripDay[]; pace: { teamShare: number }; team: string | null; legend?: boolean; none?: boolean }) {
  const share = pace.teamShare;
  const t = (k: StepKey, from = 1) => data.filter((d) => d.day >= from).reduce((a, d) => a + d[k], 0);
  const steps = STEPS.filter((st) => Math.round(t(st.key) / 100) > 0);
  const r100 = (v: number) => Math.round(v / 100) * 100;
  const ranSoFar = data.filter((d) => d.day <= TODAY).reduce((a, d) => a + d.ran, 0);
  const pct = Math.round(share * 100);
  const share100 = pct ? `about ${pct}%` : "under 1%";
  return (
    <div id="slowed" className={cx("px-4 text-[13px]", legend ? "pb-2 pt-3" : "border-t border-neutral-100 py-2.5")}>
      {none ? <p className="text-ink">Nobody&apos;s runs are slowed this month.</p> : (
        <p className="text-ink">
          From today, Claude{" "}
          <Term def="Slowed runs still finish: they move to a cheaper Claude model, take a short wait, or are held a few hours, so fewer people hit a hard stop. The person sees a note when it happens.">slows</Term>{" "}
          {share100} of {team ? `${team}'s ` : ""}runs (a cheaper model, a short wait or held a few hours).
        </p>
      )}
      {legend && (
        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-muted">
          {/* Ran is the days so far (the darker bars), Forecast the days ahead that aren't slowed (the lighter bars). Forecast
              has no figure: next to Ran it would read as a split of the forecast above, and it isn't one. */}
          <span><span className="mr-1 inline-block h-2.5 w-2.5 align-middle" style={{ background: C_RAN_PAST }} />Ran {usd(r100(ranSoFar))}</span>
          <span><span className="mr-1 inline-block h-2.5 w-2.5 align-middle" style={{ background: C_RAN_FUTURE }} />Forecast</span>
          {steps.length > 0 && <span>Slowed from today:</span>}
          {steps.map((st) => <span key={st.key}><span className="mr-1 inline-block h-2.5 w-2.5 align-middle" style={{ background: st.color }} />{st.label} {usd(r100(t(st.key)))}</span>)}
        </div>
      )}
    </div>
  );
}

/** The daily bars' data. Each bar is all of the day's spend (people and agents), so the month adds up to the forecast.
 *  Pacing is a plan from today: past days show what ran, later days the share pacing would slow. In All teams, the
 *  slowing line is about the one team being slowed (its share of runs), and names it. */
function dailyData(demo: DemoState, group: GroupSelection) {
  const f = forecast(demo, group);
  const ms = monthStrip(demo, group);
  const cum = (i: number) => { const p = f.series[i]; return p.actual ?? p.p50 ?? 0; };
  const days: StripDay[] = ms.demand.map((_, i) => {
    const later = i >= TODAY;
    const step = later
      ? { rerouted: Math.round(ms.rerouted[i]), paused: Math.round(ms.paused[i]), hard: Math.round(ms.hardThrottled[i]), stopped: Math.round(ms.stopped[i]) }
      : { rerouted: 0, paused: 0, hard: 0, stopped: 0 };
    const held = step.rerouted + step.paused + step.hard + step.stopped;
    const total = cum(i) - (i ? cum(i - 1) : 0);
    return { day: i + 1, ran: Math.round(Math.max(0, total - held)), ...step };
  });
  const slowedTeams = group === "all" ? GROUP_IDS.filter((g) => pacing(demo, g).members.length > 0) : [];
  const paceGroup = slowedTeams.length === 1 ? slowedTeams[0] : group;
  const paceTeam = slowedTeams.length === 1 ? GROUPS[slowedTeams[0]].name : null;
  return { days, paceGroup, paceTeam };
}

/** The Daily tab: the slowing line with its legend, then one bar a day. */
export function DailyView() {
  const { demo, group } = useStore();
  const { days, paceGroup, paceTeam } = dailyData(demo, group);
  return (
    <div>
      <DailySummary data={days} pace={pacing(demo, paceGroup)} team={paceTeam} legend none={monthStrip(demo, group).people === 0} />
      <DailyStrip data={days} />
    </div>
  );
}

/** One stacked bar a day along the ladder: ran, then cheaper model, paused, hard throttled, stopped. The summary above is its legend. */
function DailyStrip({ data }: { data: StripDay[] }) {
  const t = (k: StepKey) => data.reduce((a, d) => a + d[k], 0);
  // Hide steps that round to $0 for the month (for example, no cheaper-model runs left once the waste is fixed).
  const steps = STEPS.filter((st) => Math.round(t(st.key) / 100) > 0);
  return (
    <div className="px-4 pb-3">
      <div className="h-[96px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 6, right: 24, bottom: 0, left: 8 }} barCategoryGap="15%">
            <XAxis dataKey="day" tick={{ fontSize: 11 }} tickLine={false} axisLine={{ stroke: "#e2e8f0" }} {...DAY_TICKS} height={16} />
            <YAxis tickFormatter={usdK} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={52} tickCount={3} />
            <Tooltip content={<StripTip />} position={{ y: -90 }} wrapperStyle={{ zIndex: 40, pointerEvents: "none" }} allowEscapeViewBox={{ x: false, y: true }} cursor={{ fill: "rgba(0,0,0,0.04)" }} />
            <ReferenceLine x={TODAY} stroke="#94a3b8" strokeDasharray="3 3" />
            <Bar dataKey="ran" stackId="d" isAnimationActive={false}>{data.map((d) => <Cell key={d.day} fill={d.day <= TODAY ? C_RAN_PAST : C_RAN_FUTURE} />)}</Bar>
            {steps.map((st) => <Bar key={st.key} dataKey={st.key} stackId="d" fill={st.color} isAnimationActive={false} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
