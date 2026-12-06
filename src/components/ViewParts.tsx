"use client";
// Parts shared by the dashboard and the drafts in the chat: the card frame, the team switch and the figure breakdowns.
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronDown } from "lucide-react";
import { GROUP_IDS, GROUPS, type GroupSelection } from "@/engine";
import { verdictFor, type Verdict } from "@/state/nextAction";
import { useStore, type Snapshot } from "@/state/store";
import { cx } from "./ui";
import { SmoothHeight } from "./motion";
import { ask } from "./chatShared";

export function Frame({ title, right, children, id }: { title: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; id?: string }) {
  // A draft's height glides when it settles, so the page never jumps.
  return (
    <SmoothHeight>
    <section id={id} className="overflow-hidden rounded-xl border border-black/10 bg-white">
      {/* From tablet width up, the title and the right side share one line, and a long title truncates rather than
          wrapping. Below that the right side gets its own line, so the team tabs never squeeze the title to nothing. */}
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-neutral-100 px-4 py-2.5 md:flex-nowrap">
        <h2 className="min-w-0 whitespace-nowrap text-[15px] font-semibold md:truncate">{title}</h2>
        <div className="ml-auto flex min-w-0 max-w-full shrink-0 items-center gap-2">{right}</div>
      </header>
      <div>{children}</div>
    </section>
    </SmoothHeight>
  );
}

export const DOT: Record<Verdict, string> = { fix: "bg-warn", fund: "bg-bad", waiting: "bg-neutral-400", "on-pace": "bg-ok", funded: "bg-ok" };

/** The team is a quiet menu beside the figures: the figures and the fix button are what the eye should land on.
 *  Each team's dot (fix, fund, on budget) shows in the menu, and on the button for the team in view. */
export function TeamSwitch({ s }: { s: Snapshot }) {
  const setGroup = useStore((st) => st.setGroup);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("mousedown", close); window.removeEventListener("keydown", esc); };
  }, [open]);
  const items: { id: GroupSelection; label: string; dot?: string }[] = [
    { id: "all", label: "All teams" },
    ...GROUP_IDS.map((g) => ({ id: g as GroupSelection, label: GROUPS[g].name, dot: DOT[verdictFor(s.demo, g)] })),
  ];
  const now = items.find((t) => t.id === s.group) ?? items[0];
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu" aria-label={`Team: ${now.label}`}
        className="-mx-1.5 inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[13px] text-muted hover:bg-black/5 hover:text-ink">
        {now.dot && <span className={cx("h-1.5 w-1.5 rounded-full", now.dot)} />}
        {now.label}
        <ChevronDown size={13} className={cx("transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div role="menu" aria-label="Team" className="absolute top-full z-40 mt-1 w-56 max-sm:left-0 sm:right-0 rounded-xl border border-neutral-200 bg-white p-1 shadow-lg">
          {items.map((t) => (
            <button key={t.id} type="button" role="menuitemradio" aria-checked={s.group === t.id}
              onClick={() => { setGroup(t.id); setOpen(false); }}
              className={cx("flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[14px] hover:bg-neutral-50", s.group === t.id && "bg-orange-50 font-medium")}>
              <span className={cx("h-1.5 w-1.5 shrink-0 rounded-full", t.dot ?? "bg-transparent")} />
              {t.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export type Learn = { lines: { label: string; value: string }[]; note: string; q: string };

/** The figure's title opens a small breakdown in place; asking Claude is one click further, inside it. */
export function LearnMore({ learn, children }: { learn: Learn; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const hovered = useRef(false);
  // Hover opens it only when the pointer rests on the title, not when it passes over on the way to the tabs below.
  const rest = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unrest = () => { if (rest.current) clearTimeout(rest.current); rest.current = null; };
  useEffect(() => unrest, []);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("mousedown", close); window.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    // Opens on hover too (the dotted underline promises it); one opened by a click stays until a click elsewhere.
    <div ref={ref} className="relative"
      onMouseLeave={() => { unrest(); if (hovered.current) { hovered.current = false; setOpen(false); } }}>
      <button type="button"
        onMouseEnter={() => { if (window.matchMedia("(hover: hover)").matches && !open) { unrest(); rest.current = setTimeout(() => { rest.current = null; hovered.current = true; setOpen(true); }, 400); } }}
        onMouseLeave={unrest}
        onClick={() => { unrest(); if (hovered.current) { hovered.current = false; return; } setOpen(!open); }} aria-expanded={open} className="inline-flex items-center gap-0.5 uppercase tracking-wide underline decoration-dotted underline-offset-2 hover:text-ink">
        {children}<ChevronDown size={12} className={cx("transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div role="dialog" className="absolute top-6 z-30 max-sm:left-0 sm:right-0 w-[320px] max-w-[calc(100vw-32px)] whitespace-normal normal-case tracking-normal rounded-xl border border-neutral-200 bg-white p-3 text-[13px] shadow-lg">
          {learn.lines.length > 0 && (
            <ul className="mb-2 space-y-1">
              {learn.lines.map((l) => (
                <li key={l.label} className="flex gap-3"><span className="flex-1 text-ink">{l.label}</span><span className="tabular-nums text-ink">{l.value}</span></li>
              ))}
            </ul>
          )}
          <p className="text-muted">{learn.note}</p>
          <button type="button" onClick={() => { setOpen(false); ask(learn.q); }} className="mt-2 inline-flex items-center gap-1 font-medium text-accent-ink hover:underline">
            Ask Claude <ArrowRight size={13} />
          </button>
        </div>
      )}
    </div>
  );
}

export type ForecastTab = "chart" | "daily" | "workstreams" | "users" | "agents" | "health" | "activity";
export const TAB_LABEL: Record<ForecastTab, string> = { chart: "This month", daily: "Daily", workstreams: "Workstreams", users: "Users", agents: "Agents", health: "Health", activity: "Activity" };
