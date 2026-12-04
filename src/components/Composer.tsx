"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, ChevronLeft, ChevronRight } from "lucide-react";
import { stepButton, type ChipSpec } from "@/state/chipRules";
import { startAgentRun } from "@/state/agentClient";
import { useStore } from "@/state/store";
import { cx, PHONE, useMedia } from "./ui";
import { ask, busyOf, declineByText, typed } from "./chatShared";

export const MODEL_OPTIONS: { id: "auto" | "haiku" | "sonnet" | "opus"; name: string; hint: string }[] = [
  { id: "auto", name: "Auto", hint: "Haiku for quick answers, Sonnet for agents" },
  { id: "haiku", name: "Haiku 5.5", hint: "Fastest and cheapest" },
  { id: "sonnet", name: "Sonnet 5.5", hint: "Finds the cause and drafts the fix" },
  { id: "opus", name: "Opus 5.5", hint: "Most capable, highest cost" },
];

/** Claude-style model selector under the message box. */
export function ModelSelect() {
  const { model, setModel } = useStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);
  const current = MODEL_OPTIONS.find((o) => o.id === model) ?? MODEL_OPTIONS[0];
  const [more, setMore] = useState(false);
  // Like Claude.ai: plain text under the box ("Haiku + Sonnet  Auto"); the menu shows the current model first, the rest
  // under More models, and a one-line note.
  return (
    <div ref={ref} className="relative shrink-0">
      <button type="button" title="Which Claude model answers here" onClick={() => { setOpen(!open); setMore(false); }} aria-haspopup="listbox" aria-expanded={open}
        className={cx("flex h-7 items-center gap-1.5 rounded-md px-2 text-[14px] leading-[19px] text-ink hover:bg-black/5", open && "bg-black/5")}>
        {model === "auto" ? <>Haiku + Sonnet<span className="text-muted">Auto</span></> : current.name}
      </button>
      {open && (
        <div role="listbox" className="absolute bottom-9 right-0 z-30 w-[300px] max-w-[calc(100vw-32px)] overflow-hidden rounded-2xl bg-white shadow-[0_4px_20px_rgba(0,0,0,0.12),0_0_0_1px_rgba(0,0,0,0.08)]">
          {!more ? (
            <>
              <div className="flex items-start gap-2 px-4 py-3">
                <span className="flex-1">
                  <span className="block text-[15px] text-ink">{current.name}</span>
                  <span className="block text-[13px] text-muted">{current.hint}</span>
                </span>
                <Check size={16} className="mt-0.5 text-accent-ink" />
              </div>
              <button type="button" onClick={() => setMore(true)} className="flex w-full items-center border-t border-neutral-100 px-4 py-3 text-left text-[15px] text-ink hover:bg-black/[0.03]">
                <span className="flex-1">More models</span><ChevronRight size={16} className="text-muted" />
              </button>
              <p className="border-t border-neutral-100 px-4 py-3 text-[13px] leading-[18px] text-muted">Pick one model under More models to compare how they answer.</p>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setMore(false)} className="flex w-full items-center gap-1 px-3 py-2.5 text-left text-[13px] text-muted hover:text-ink">
                <ChevronLeft size={15} />Models
              </button>
              {MODEL_OPTIONS.map((o) => (
                <button key={o.id} type="button" role="option" aria-selected={o.id === model}
                  onClick={() => { setModel(o.id); setOpen(false); }}
                  className="flex w-full items-start gap-2 border-t border-neutral-100 px-4 py-2.5 text-left hover:bg-black/[0.03]">
                  <span className="flex-1">
                    <span className="block text-[15px] text-ink">{o.name}</span>
                    <span className="block text-[13px] text-muted">{o.hint}</span>
                  </span>
                  {o.id === model && <Check size={16} className="mt-0.5 text-accent-ink" />}
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** How many chips fit on the first line of a wrapping row. The rest wrap to a second line that is clipped and made
 *  invisible, so the footer never grows a row for one leftover chip; chips come in order of importance, so the last go. */
function useFirstLine(chips: ChipSpec[]) {
  const ref = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(Infinity);
  const key = chips.map((c) => c.text).join("|");
  useEffect(() => {
    const row = ref.current;
    if (!row) return;
    const measure = () => {
      const kids = [...row.children] as HTMLElement[];
      const n = kids.findIndex((k) => k.offsetTop > kids[0].offsetTop);
      setFit(n === -1 ? Infinity : n);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(row);
    return () => ro.disconnect();
  }, [key]);
  return { ref, fit };
}

/** A used chip holds the row still: the chips don't slide under the pointer, so a quick second click can't hit another
 *  chip. The row stays as it was until the answer finishes (at least HOLD_MS, for actions with no answer to wait for). */
const HOLD_MS = 600;

export function Composer({ chips, onChip, onJump }: { chips: ChipSpec[]; onChip: (c: ChipSpec) => void; onJump?: () => void }) {
  const busy = busyOf(useStore((s) => s.messages));
  const phone = useMedia(PHONE);
  const [held, setHeld] = useState<{ chips: ChipSpec[]; used: string; at: number } | null>(null);
  useEffect(() => {
    if (!held || busy) return;
    const t = setTimeout(() => setHeld(null), Math.max(0, held.at + HOLD_MS - Date.now()));
    return () => clearTimeout(t);
  }, [held, busy]);
  const shown = held?.chips ?? chips;
  // The chips are disabled while held or busy, so only a live chip (or its words typed) gets here.
  const pick = (c: ChipSpec) => {
    setHeld({ chips, used: c.text, at: Date.now() });
    onChip(c);
  };
  const line = useFirstLine(shown);
  const [text, setText] = useState("");
  const send = () => {
    const q = text.trim();
    if (!q || busy) return;
    setText("");
    typed.at = Date.now();
    // On a phone, close the keyboard so the answer has the screen. Elsewhere the box keeps focus for a follow-up.
    if (phone) (document.activeElement as HTMLElement | null)?.blur();
    // Typing a chip's words, or the button's beside the figures ("Fix all the waste"), does what that chip or button does.
    const said = q.toLowerCase().replace(/[.!\s]+$/, "");
    const chip = chips.find((c) => c.text.toLowerCase() === said);
    const { demo, group } = useStore.getState();
    const step = stepButton(demo, group);
    if (chip) pick(chip);
    else if (step && step.text.toLowerCase() === said) startAgentRun(step.run);
    else if (!declineByText(q)) ask(q);
  };
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-canvas via-canvas to-transparent pb-4 pt-10">
      <div id="composer" className="pointer-events-auto mx-auto w-full max-w-[816px] px-4 sm:px-6 2xl:max-w-[1008px] 3xl:max-w-[1248px]">
        <div className="rounded-[14px] bg-white py-2 pl-3.5 pr-2 shadow-[0_4px_20px_rgba(0,0,0,0.075),0_0_0_1px_rgba(0,0,0,0.12)] focus-within:shadow-[0_4px_20px_rgba(0,0,0,0.075),0_0_0_1px_rgba(0,0,0,0.2)]">
          <div className="flex items-center gap-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && send()}
              placeholder={busy ? "Claude is working…" : phone ? "Ask about spend or fixes" : "Ask about spend, or tell Claude what to fix"}
              className="h-7 min-w-0 flex-1 bg-transparent text-[16px] leading-[23px] text-ink outline-none placeholder:text-faint"
            />
            {/* In the box, not in the chip row, so it never covers a card's buttons or pushes a chip onto a second line. */}
            {onJump && (
              <button type="button" aria-label="Scroll to the newest message" title="Scroll to the newest message" onClick={onJump}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-neutral-100 hover:text-ink">
                <ArrowDown size={16} />
              </button>
            )}
            <button type="button" onClick={send} disabled={busy || !text.trim()} aria-label="Send" className="rounded-lg bg-accent p-1.5 text-white disabled:opacity-30">
              <ArrowUp size={16} />
            </button>
          </div>
        </div>
        <div className="mt-2 flex items-start gap-2 max-sm:flex-col max-sm:items-end max-sm:gap-1">
        {/* A phone scrolls the chips sideways; a wider screen shows those that fit on one line (see useFirstLine). */}
        <div ref={line.ref} className="flex min-w-0 flex-1 gap-1.5 max-sm:w-full overflow-x-auto [scrollbar-width:none] sm:h-7 sm:flex-wrap sm:overflow-x-visible sm:overflow-y-clip">
            {shown.map((c, i) => (
              <button
                key={c.text}
                type="button"
                onClick={() => pick(c)}
                disabled={!!held || busy}
                aria-hidden={i >= line.fit || undefined}
                className={cx(
                  "h-7 shrink-0 whitespace-nowrap rounded-lg border px-2.5 text-[14px] leading-[19px] disabled:cursor-default",
                  i >= line.fit && "invisible",
                  held?.used === c.text && "opacity-40",
                  c.primary ? "border-accent/40 bg-orange-50 font-[450] text-accent-ink enabled:hover:bg-orange-100" : "border-black/10 bg-white text-ink enabled:hover:bg-black/[0.03]",
                )}
              >
                {c.text}
              </button>
            ))}
        </div>
        <ModelSelect />
        </div>
      </div>
    </div>
  );
}
