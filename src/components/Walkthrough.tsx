"use client";
// Demo walkthrough: plays the demo script on the real page. Each step rings an element and says what it is; a step that
// clicks moves a pointer to the real button, clicks it and waits for the app to finish. It runs in the default view and
// puts the view back when it closes; it leaves Offline replay as the reader set it, so it plays live when live.
// Scrolling, clicking or typing on the page pauses it; Esc stops it. However it closes, the demo goes back to its start, so the reader's own first try is
// still theirs. On the first visit it opens on a welcome card that waits for Watch the demo. The script and its captions
// are in src/state/walkthrough.ts.
import { useCallback, useEffect, useRef, useState } from "react";
import { MousePointer2, Pause, Play, SkipForward, X } from "lucide-react";
import { useStore } from "@/state/store";
import { useUi } from "@/state/ui";
import { atStart, covered, dwell, phoneSide, WALK, walkAmount, walkText, type WalkId, type WalkText } from "@/state/walkthrough";
import { glide } from "./glide";
import { cx } from "./ui";

type Phase = "start" | "read" | "click" | "wait" | "end" | "lost";

/** Set once the welcome card has been seen, so it opens on the first visit only. */
export const WELCOME_KEY = "csi-tour-done";
export const welcomeSeen = () => {
  try {
    return localStorage.getItem(WELCOME_KEY) === "1";
  } catch {
    return false;
  }
};
const markSeen = () => {
  try {
    localStorage.setItem(WELCOME_KEY, "1");
  } catch {}
};
const WELCOME = {
  title: "Stay on budget",
  body: "Spending limits per person stop your busiest engineers, while an AI agent stuck in a loop keeps spending. This app finds that waste and helps you fund the work that's paying off.",
  note: "Watch the demo plays the main steps on this page, then puts the page back to the start.",
};

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const shown = (el: HTMLElement) => el.isConnected && el.getClientRects().length > 0;
/** The newest element matching a selector: only the newest message carries live controls. */
const newest = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].filter(shown).at(-1) ?? null;
const firstOf = (sels: string[]) => sels.map(newest).find(Boolean) ?? null;
const reduced = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const running = () => useStore.getState().messages.some((m) => m.run?.status === "running");
const waiting = (kind: string) => useStore.getState().messages.some((m) => m.artifact?.kind === kind && m.artifactStatus === "proposed");
/** What the app shows once a step's click has done its work. */
const DONE: Partial<Record<WalkId, () => boolean>> = {
  fix: () => !running() && waiting("policy_diff"),
  changes: () => useStore.getState().demo.appliedFixes.length > 0,
  rules: () => !document.querySelector("[data-rule-suggestion]"),
  fund: () => !running() && waiting("cfo_brief"),
  // The brief redrafted for the typed amount.
  amount: () => !running() && useStore.getState().messages.some((m) => m.artifact?.kind === "cfo_brief" && m.artifactStatus === "proposed"
    && m.artifact.requested === walkAmount(useStore.getState().demo)),
  brief: () => !!useStore.getState().demo.budgetRevisions.pe,
};

/** The nearest scrolling container above an element. */
function scrollerOf(el: HTMLElement): HTMLElement | null {
  let p = el.parentElement;
  while (p && !(p.scrollHeight > p.clientHeight && /auto|scroll/.test(getComputedStyle(p).overflowY))) p = p.parentElement;
  return p;
}

/** A phone: no sidebar column, so the card is compact and sits at the bottom of the window (see place). */
const phone = () => window.innerWidth < 640;

/** The part of a scrolling container the reader can see: above the message box. With `clear`, on a phone, also above
 *  the card when it sits at the bottom, so what a step describes is brought into view clear of it. */
function viewOf(box: HTMLElement, clear = false) {
  const b = box.getBoundingClientRect();
  let bottom = Math.min(b.bottom, (document.getElementById("composer")?.getBoundingClientRect().top ?? b.bottom) - 8);
  const c = clear && phone() ? document.getElementById("walk-card") : null;
  if (c?.dataset.side === "bottom") bottom = Math.min(bottom, c.getBoundingClientRect().top - 8);
  return { top: b.top, bottom };
}

/** The walkthrough's scroll, with the app's own calm motion. It takes over from the page's own re-aims (as a reader's
 *  scroll does), so the two never pull the page in turn. */
function steer(box: HTMLElement, target: () => number) {
  box.dispatchEvent(new Event("steer"));
  glide(box, target);
}

/** Bring an element on screen with the app's own calm scroll, centred when it fits. Leaves it alone when it's in view. */
function bring(el: HTMLElement) {
  const box = scrollerOf(el);
  if (!box) return;
  const r = el.getBoundingClientRect();
  const v = viewOf(box, true);
  if (r.top >= v.top + 8 && r.bottom <= v.bottom - 8) return;
  // Taller than the view and already filling most of it: leave it, so the page doesn't move to its top and back.
  const room0 = v.bottom - v.top;
  if (r.height > room0 && Math.min(r.bottom, v.bottom) - Math.max(r.top, v.top) >= room0 * 0.6) return;
  steer(box, () => {
    const rr = el.getBoundingClientRect();
    const vv = viewOf(box, true);
    const room = vv.bottom - vv.top;
    return box.scrollTop + rr.top - vv.top - (rr.height < room - 48 ? (room - rr.height) / 2 : 24);
  });
}

/** Taller than the part of its scrolling area the reader can see. */
function tallCard(el: HTMLElement) {
  const box = scrollerOf(el);
  if (!box) return false;
  const v = viewOf(box, true);
  return el.getBoundingClientRect().height > v.bottom - v.top - 16;
}

/** A card taller than the view: its top just under the pinned figures (the top of the scrolling area), in one move. */
function showTop(el: HTMLElement) {
  const box = scrollerOf(el);
  if (!box) return;
  const at = () => el.getBoundingClientRect().top - (viewOf(box).top + 8);
  if (Math.abs(at()) < 2) return;
  steer(box, () => box.scrollTop + at());
}

/** A card taller than the view, read from its top: move on to its end, so the button the step clicks is on screen
 *  (just above the message box) before the pointer goes to it. */
function showEnd(el: HTMLElement, btn: HTMLElement | null) {
  const box = scrollerOf(el);
  if (!box) return;
  const end = btn && el.contains(btn) ? btn : el;
  const v = viewOf(box, true);
  if (end.getBoundingClientRect().bottom <= v.bottom - 8) return;
  steer(box, () => box.scrollTop + end.getBoundingClientRect().bottom - (viewOf(box, true).bottom - 16));
}

/** Wait until an element stops moving (a reply growing, the app's own scroll), up to 2.5 seconds. `each` runs on
 *  every check while it waits. */
async function settled(el: HTMLElement, alive: () => boolean, each?: () => void) {
  let last = el.getBoundingClientRect().top;
  let still = 0;
  for (let t = 0; t < 2500 && alive() && still < 300; t += 100) {
    await sleep(100);
    each?.();
    const top = el.getBoundingClientRect().top;
    still = Math.abs(top - last) < 1 ? still + 100 : 0;
    last = top;
  }
}

/** Where the card goes: at the bottom of the open sidebar's column on a wide window, reaching into the empty margin
 *  beside the conversation, so it never covers the page; otherwise above the message box, or at the top when that
 *  would cover what it describes. */
function place(card: HTMLElement, r: DOMRect | null, typing: boolean) {
  const M = 12;
  const box = card.firstElementChild as HTMLElement | null;
  if (phone()) {
    // A phone: compact and full width, at the bottom of the window over the message box (above it while a step types
    // into it), or at the top when the bottom would cover more of what the step describes. Anchored by its bottom
    // edge there, so a longer caption grows upward. As small as each step needs: no kept height.
    if (box?.dataset.minh) {
      delete box.dataset.minh;
      box.style.minHeight = "";
    }
    const m = 8;
    const vh = window.innerHeight;
    const h = card.offsetHeight;
    const gap = typing ? vh - (document.getElementById("composer")?.getBoundingClientRect().top ?? vh) + m : m;
    const topBar = document.getElementById("sidebar")?.getBoundingClientRect();
    const top = (topBar && topBar.width > topBar.height ? topBar.bottom : 0) + m;
    const side = phoneSide(card.dataset.side === "top" ? "top" : "bottom", covered(r, vh - gap - h, h), covered(r, top, h));
    card.dataset.side = side;
    Object.assign(card.style, { left: `${m}px`, width: `${window.innerWidth - 2 * m}px`, top: side === "top" ? `${top}px` : "auto", bottom: side === "top" ? "auto" : `${gap}px` });
    return;
  }
  delete card.dataset.side;
  card.style.bottom = "auto";
  // The card keeps the height of its tallest step so far: a shorter caption leaves room above the buttons instead of
  // moving the card's edges every step.
  if (box && box.offsetHeight > Number(box.dataset.minh ?? 0)) {
    box.dataset.minh = String(box.offsetHeight);
    box.style.minHeight = `${box.offsetHeight}px`;
  }
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const h = card.offsetHeight;
  const put = (left: number, top: number, width: number) => {
    card.style.left = `${left}px`;
    card.style.top = `${Math.max(M, top)}px`;
    card.style.width = `${width}px`;
  };
  const sb = document.getElementById("sidebar")?.getBoundingClientRect();
  if (sb && sb.height > sb.width && sb.width >= 240) {
    const content = document.getElementById("composer")?.getBoundingClientRect().left ?? sb.right;
    return put(sb.left + M, vh - h - 64, Math.max(sb.width - 2 * M, Math.min(440, content - sb.left - 2 * M)));
  }
  const w = Math.min(400, vw - 2 * M);
  const left = vw - w - M;
  const low = (document.getElementById("composer")?.getBoundingClientRect().top ?? vh) - M - h;
  const high = (sb && sb.width > sb.height ? sb.bottom : 0) + M;
  const covers = (top: number) => !!r && r.bottom > top && r.top < top + h && r.right > left && r.left < left + w;
  put(left, !covers(low) ? low : !covers(high) ? high : low, w);
}

export function Walkthrough({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(0);
  const [phase, setPhase] = useState<Phase>("start");
  const [text, setText] = useState<WalkText | null>(null);
  const [paused, setPausedState] = useState(false);
  const [round, setRound] = useState(0);
  const busy = useStore((s) => s.messages.some((m) => m.run?.status === "running"));
  const offline = useStore((s) => s.offline);
  const welcome = useUi((u) => u.welcome);
  /** The script has run, so closing puts the demo back to its start. */
  const played = useRef(false);
  /** Closed: the script stops at once, before the reset it leaves behind could be clicked on. */
  const stopped = useRef(false);
  /** Opened on the welcome card, whose height the cards after it shouldn't keep. */
  const fromWelcome = useRef(welcome);
  const ctl = useRef({ paused: false, skip: false });
  const target = useRef<HTMLElement | null>(null);
  const clip = useRef<HTMLElement | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const pointer = useRef<HTMLDivElement>(null);
  const press = useRef<HTMLDivElement>(null);
  /** The person's own settings, put back when it closes. */
  const settings = useRef<{ advanced: boolean } | null>(null);
  /** This step types into the message box, so on a phone the card sits above it rather than over it. */
  const typing = useRef(false);
  typing.current = !welcome && phase !== "end" && !!WALK[i]?.type;

  const setPaused = (v: boolean) => {
    ctl.current.paused = v;
    setPausedState(v);
  };
  const finish = useCallback(() => {
    stopped.current = true;
    markSeen();
    // Every way out (Done, Close, the ✕, Esc) resets the demo, as Reset demo does; the chat goes back to the top.
    if (played.current) {
      if (useStore.getState().demo.scenarioId !== "C") useStore.getState().setScenario("C");
      useStore.getState().reset();
      if (useStore.getState().group !== "pe") useStore.getState().setGroup("pe");
    }
    const s = settings.current;
    const st = useStore.getState();
    if (s && st.advanced !== s.advanced) st.setAdvanced(s.advanced);
    onClose();
  }, [onClose]);

  // The script, one step after another. A new round (Watch again) starts over from the opening.
  useEffect(() => {
    // The welcome card waits for Watch the demo.
    if (welcome) return;
    const token = { dead: false };
    const alive = () => !token.dead && !stopped.current;
    played.current = true;
    markSeen();
    // The steps keep the height of the tallest card so far, but not the welcome card's.
    const box = card.current?.firstElementChild as HTMLElement | null;
    if (fromWelcome.current && box) {
      fromWelcome.current = false;
      delete box.dataset.minh;
      box.style.minHeight = "";
    }
    const st0 = useStore.getState();
    settings.current ??= { advanced: st0.advanced };
    ctl.current = { paused: false, skip: false };
    setPausedState(false);
    let at: { x: number; y: number } | null = null;
    /** What the ring is on, and the scrolling container it is clipped to. */
    const aim = (el: HTMLElement | null, now = false) => {
      target.current = el;
      clip.current = el ? scrollerOf(el) : null;
      // The ring on a button being clicked goes at once: the page changes under it, and a fading ring would sit on the
      // spot where the button was. The next ring fades in as usual.
      const g = ring.current;
      if (g) g.style.transition = now ? "none" : "";
      if (g && now) g.style.opacity = "0";
    };

    /** `ms` of unpaused time, filling the progress line; Next ends it early. */
    const read = async (ms: number) => {
      let done = 0;
      while (alive() && done < ms && !ctl.current.skip) {
        await sleep(50);
        if (!ctl.current.paused) done += 50;
        if (bar.current) bar.current.style.width = `${Math.min(100, (done / ms) * 100)}%`;
      }
      ctl.current.skip = false;
    };
    const until = async <T,>(fn: () => T | null | false | undefined, ms: number): Promise<T | null> => {
      for (let t = 0; t < ms && alive(); t += 150) {
        const v = fn();
        if (v) return v;
        await sleep(150);
      }
      return null;
    };
    /** Until the click's result shows. Claude's run can take a while (the first one on a cold server), so it gives up
     *  only when nothing is running and the result still hasn't shown 10 seconds later. */
    const finished = async (fn: () => boolean) => {
      for (let idle = 0, t = 0; alive() && t < 180_000; t += 150) {
        if (fn()) return true;
        idle = running() ? 0 : idle + 150;
        if (idle > 10_000) return false;
        await sleep(150);
      }
      return false;
    };
    const unpaused = async () => {
      while (alive() && ctl.current.paused) await sleep(100);
    };
    const point = async (el: HTMLElement) => {
      const p = pointer.current;
      if (!p) return;
      const r = el.getBoundingClientRect();
      const to = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      if (!at) {
        const c = card.current?.getBoundingClientRect();
        at = c ? { x: c.left + 48, y: c.top + 24 } : { x: to.x - 160, y: to.y + 120 };
        p.style.transition = "none";
        p.style.transform = `translate(${at.x}px, ${at.y}px)`;
        void p.offsetWidth;
      }
      p.style.opacity = "1";
      p.style.transition = reduced() ? "none" : "transform 700ms cubic-bezier(0.4, 0, 0.2, 1)";
      p.style.transform = `translate(${to.x}px, ${to.y}px)`;
      at = to;
      await sleep(reduced() ? 300 : 850);
      if (press.current) {
        press.current.style.transform = "scale(0.8)";
        await sleep(140);
        press.current.style.transform = "";
      }
    };
    const unpoint = () => {
      if (pointer.current) pointer.current.style.opacity = "0";
      at = null;
    };

    (async () => {
      setI(0);
      setText(null);
      setPhase("start");
      aim(null);
      useUi.getState().set({ situations: false });
      const st = useStore.getState();
      if (st.advanced) st.setAdvanced(false);
      const s = useStore.getState();
      if (!atStart(s.demo, s.group, s.messages.length)) {
        if (s.demo.scenarioId !== "C") s.setScenario("C");
        useStore.getState().reset();
        if (useStore.getState().group !== "pe") useStore.getState().setGroup("pe");
        await sleep(800);
      }
      for (let k = 0; k < WALK.length && alive(); k++) {
        const step = WALK[k];
        const el = await until(() => firstOf(step.show), step.optional ? 3000 : 15000);
        if (!alive()) return;
        if (!el) {
          if (step.optional) continue;
          aim(null);
          return setPhase("lost");
        }
        // The caption changes as soon as its element is on the page, so the last one doesn't stay over what came next.
        // After a step that only pointed (no click) the page hasn't changed, so the ring moves with the caption and
        // never sits on the last step's element under the new words; after a click it waits until the element stops
        // moving.
        const t = walkText(step.id, useStore.getState().demo);
        setI(k);
        setText(t);
        if (bar.current) bar.current.style.width = "0%";
        if (!WALK[k - 1]?.click) aim(el);
        // A card taller than the view is read from its top, just under the pinned figures, with no move while it is
        // read; its button comes into view when the pointer goes to it. The page's own scroll to the reply re-aims as
        // the reply grows, so the card's top is re-aimed at until it settles: one motion, not a second one after it.
        const tall = !!step.click && tallCard(el);
        await settled(el, alive, tall ? () => showTop(el) : undefined);
        if (tall) showTop(el);
        else bring(el);
        aim(el);
        if (k === WALK.length - 1) return setPhase("end");
        setPhase("read");
        await read(dwell(t, step.readCard ? el.innerText.split(/\s+/).filter(Boolean).length : 0));
        await unpaused();
        if (!alive() || !step.click) continue;
        if (step.type) {
          // Types into the message box the way a person would, so the change reads as asked for, not made for them.
          const box = document.querySelector<HTMLInputElement>("#composer input");
          if (!box) return setPhase("lost");
          aim(box);
          setPhase("click");
          await point(box);
          const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
          const words = step.type(useStore.getState().demo);
          for (let c = 1; c <= words.length && alive(); c++) {
            set.call(box, words.slice(0, c));
            box.dispatchEvent(new Event("input", { bubbles: true }));
            await sleep(reduced() ? 0 : 60);
          }
          await sleep(400);
          if (!alive()) return;
        }
        const btn = await until(() => { const b = newest(step.click!) as HTMLButtonElement | null; return b && !b.disabled ? b : null; }, 15000);
        if (!alive()) return;
        if (!btn) return setPhase("lost");
        // At a tall card's end, only as far as it takes to clear the message box, so as little of the card as possible
        // goes under the pinned figures.
        if (tall && el.contains(btn)) showEnd(el, btn);
        else bring(btn);
        await settled(btn, alive);
        // A tall card's end (its total and its button) stays on screen a moment before the pointer goes to the button,
        // so what is about to be applied is seen, not only the click.
        if (tall && el.contains(btn)) {
          for (let t = 0; t < 1800 && alive() && !ctl.current.skip; t += 50) {
            await sleep(50);
            if (ctl.current.paused) t -= 50;
          }
          ctl.current.skip = false;
        }
        aim(btn);
        setPhase("click");
        await point(btn);
        await unpaused();
        if (!alive()) return;
        // The ring goes with the click: the button folds away or scrolls off as the reply arrives.
        aim(null, true);
        btn.click();
        setPhase("wait");
        const done = DONE[step.id];
        const ok = done ? await finished(done) : true;
        if (!alive()) return;
        unpoint();
        if (!ok) return setPhase("lost");
        // The page has moved on, so the caption does too: the next step's words show while the change plays out, and its
        // ring follows once its element is found. Not for a step that may not come (the rules question).
        const nx = WALK[k + 1];
        if (nx && !nx.optional) {
          setI(k + 1);
          setText(walkText(nx.id, useStore.getState().demo));
          if (bar.current) bar.current.style.width = "0%";
        }
        // Let the change play out (the forecast line glides, a draft grows open) before the next ring. A tall card the
        // next step reads is aimed at meanwhile, so its move joins the page's own scroll to it instead of following it.
        for (let t = 0; t < (step.id === "changes" ? 1600 : 900) && alive(); t += 100) {
          await sleep(100);
          const next = nx?.click ? firstOf(nx.show) : null;
          if (next && tallCard(next)) showTop(next);
        }
      }
    })();
    return () => {
      token.dead = true;
    };
  }, [round, welcome]);

  // The ring follows its element as the page scrolls and grows; the card keeps clear of it.
  useEffect(() => {
    let f = 0;
    const tick = () => {
      const el = target.current;
      let r = el && shown(el) ? el.getBoundingClientRect() : null;
      // The pinned figures span the window; the ring keeps to their centred column, as the page's content does.
      const col = el?.id === "forecast" ? (el.firstElementChild as HTMLElement | null)?.getBoundingClientRect() : null;
      if (r && col) r = new DOMRect(col.left, r.top, col.width, r.height);
      // Only the part on screen in its scrolling container, so the ring never draws over the pinned forecast.
      if (r && clip.current) {
        const v = viewOf(clip.current);
        const top = Math.max(r.top, v.top + 8);
        // 14px clear of the message box, so the ring visibly ends above it rather than seeming to run under it.
        const bottom = Math.min(r.bottom, v.bottom - 12);
        r = bottom - top > 8 ? new DOMRect(r.left, top, r.width, bottom - top) : null;
      }
      const g = ring.current;
      if (g) {
        g.style.opacity = r ? "1" : "0";
        // Drawn 6px outside its element (1px around a button, like a focus ring, so it stays clear of the button beside it), but always
        // inside the window: the pinned forecast starts at the very top.
        if (r) {
          const o = r.height < 48 ? 1 : 6;
          const L = Math.max(2, r.left - o), T = Math.max(2, r.top - o);
          const R = Math.min(window.innerWidth - 2, r.right + o), B = Math.min(window.innerHeight - 2, r.bottom + o);
          Object.assign(g.style, { left: `${L}px`, top: `${T}px`, width: `${R - L}px`, height: `${B - T}px` });
        }
      }
      if (card.current) place(card.current, r, typing.current);
      f = requestAnimationFrame(tick);
    };
    f = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(f);
  }, []);

  // Scrolling, clicking or typing on the page pauses it, so it never fights the person; Esc stops it.
  useEffect(() => {
    const inCard = (e: Event) => !!card.current?.contains(e.target as Node);
    const user = (e: Event) => {
      if (!e.isTrusted || inCard(e)) return;
      // On the welcome card, using the page means the reader went their own way: the card closes.
      if (useUi.getState().welcome) return void (e.type === "pointerdown" && finish());
      setPaused(true);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") return finish();
      if (useUi.getState().welcome) return;
      if (!inCard(e) && !["Shift", "Control", "Alt", "Meta", "Tab"].includes(e.key)) setPaused(true);
    };
    window.addEventListener("wheel", user, { passive: true });
    window.addEventListener("touchstart", user, { passive: true });
    window.addEventListener("pointerdown", user, true);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("wheel", user);
      window.removeEventListener("touchstart", user);
      window.removeEventListener("pointerdown", user, true);
      window.removeEventListener("keydown", key);
    };
  }, [finish]);

  const end = phase === "end";
  const lost = phase === "lost";
  const title = welcome ? WELCOME.title : lost ? "The walkthrough stopped" : text?.title ?? "Demo walkthrough";
  const body = welcome ? WELCOME.body : lost ? "The page changed, so it can't pick up from here." : text?.body ?? "Getting the demo ready.";
  // Smaller on a phone, where the card shares a short screen with what it describes.
  const pill = "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[15px] text-accent-ink hover:bg-accent/10 max-sm:px-2 max-sm:py-1 max-sm:text-[14px]";
  const main = "inline-flex shrink-0 items-center gap-1.5 rounded-full bg-accent px-5 py-2 text-[15px] font-medium text-white shadow-sm hover:brightness-95 disabled:opacity-50 max-sm:px-3.5 max-sm:py-1.5 max-sm:text-[14px]";
  return (
    <>
      <div ref={ring} aria-hidden className="pointer-events-none fixed z-40 rounded-xl ring-2 ring-accent transition-opacity duration-200" style={{ opacity: 0 }} />
      <div ref={pointer} aria-hidden className="pointer-events-none fixed left-0 top-0 z-50 transition-opacity" style={{ opacity: 0 }}>
        <div ref={press} className="transition-transform duration-100">
          <MousePointer2 size={22} className="fill-ink text-white drop-shadow" />
        </div>
      </div>
      <div ref={card} id="walk-card" role="dialog" aria-label="Demo walkthrough" className="fixed z-50" style={{ left: -9999, top: 0, width: 400 }}>
        <div className="flex flex-col rounded-2xl border-t-4 border-accent bg-[#FBF7F4] p-3 shadow-2xl sm:p-5">
          {/* One line at the narrowest card (264px, docked in the sidebar): the step count sits at the right, by the close button.
              On a phone the step's title takes the label's place, so the card is a line shorter. */}
          <div className="flex items-center gap-2 whitespace-nowrap text-[13px] font-medium uppercase text-accent-ink">
            <span className={cx(!welcome && "max-sm:hidden")}>{welcome ? "Welcome" : "Demo walkthrough"}</span>
            {!welcome && <span className="min-w-0 truncate font-serif text-[17px] font-normal normal-case leading-snug text-ink sm:hidden">{title}</span>}
            {phase !== "start" && !lost && <span className="ml-auto tabular-nums">{i + 1} of {WALK.length}</span>}
            <button type="button" onClick={finish} aria-label={welcome ? "Close" : "Stop the walkthrough"} title={welcome ? "Close (Esc)" : "Stop (Esc)"} className={cx("rounded p-0.5 text-muted hover:text-ink", (phase === "start" || lost) && "ml-auto")}>
              <X size={17} />
            </button>
          </div>
          <h2 className={cx("mt-1.5 font-serif text-[21px] leading-snug sm:text-[24px]", !welcome && "max-sm:hidden")}>{title}</h2>
          <p aria-live="polite" className="mt-1 text-[15px] leading-snug text-neutral-800 sm:mt-2 sm:text-[17px] sm:leading-relaxed">{body}</p>
          {phase === "wait" && busy && <p className="mt-1 text-[13px] text-muted sm:mt-2 sm:text-[14px]">Waiting for Claude&apos;s reply.</p>}
          {welcome && <p className="mt-2 text-[13px] text-muted">{WELCOME.note}</p>}
          {(end || lost) && <p className="mt-1 text-[12px] text-muted sm:mt-2 sm:text-[13px]">Closing this puts the month back to the start, so you can try it yourself.</p>}
          {!welcome && i === 0 && !lost && !end && <p className="mt-2 text-[13px] text-muted max-sm:hidden">{offline ? "Uses recorded Claude runs." : "Runs live on Claude."} Scrolling or clicking the page pauses it; Esc stops it.</p>}
          <div aria-hidden className="grow" />
          {/* The progress bar sits on its own line above the buttons; on a phone, between them, to save a line. */}
          <div className="mt-2 flex items-center gap-x-2 gap-y-4 sm:mt-4 sm:flex-wrap">
            {welcome ? (
              <>
                <button type="button" onClick={finish} className={pill}>Skip</button>
                <button type="button" onClick={() => useUi.getState().set({ welcome: false })} className={`ml-auto ${main}`}>
                  <Play size={16} /> Watch the demo
                </button>
              </>
            ) : end || lost ? (
              <>
                <button type="button" onClick={() => setRound(round + 1)} className={pill}>{lost ? "Start over" : "Watch again"}</button>
                <button type="button" onClick={finish} className={`ml-auto ${main}`}>{lost ? "Close" : "Done"}</button>
              </>
            ) : (
              <>
                <button type="button" onClick={() => setPaused(!paused)} className={pill}>
                  {paused ? <Play size={16} /> : <Pause size={16} />}
                  {paused ? "Resume" : "Pause"}
                </button>
                <div className="h-1 flex-1 overflow-hidden rounded bg-accent/15 sm:order-first sm:basis-full">
                  <div ref={bar} className="h-full bg-accent" style={{ width: "0%" }} />
                </div>
                <button type="button" disabled={phase !== "read"} onClick={() => { ctl.current.skip = true; setPaused(false); }} className={`ml-auto ${main}`}>
                  Next <SkipForward size={16} />
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
