"use client";
// Chat-first: one conversation that only moves forward. Claude opens with a briefing (forecast + recommendations).
// Everything after appends below. Views (forecast, recommendations) can be posted again at the bottom; only the
// newest copy of each is live, older copies render from the state they were posted with, so they match their text.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { headline, headlineNote } from "@/engine";
import { dropEarlyRun, keepEarlyRun, runKey, startEarlyRun, startAgentRun } from "@/state/agentClient";
import { chipsFor, stepOpen, type ChipSpec } from "@/state/chipRules";
import { cardsShow, nextAction } from "@/state/nextAction";
import { begunOf, useStore, type ChatMessage } from "@/state/store";
import { useUi } from "@/state/ui";
import { anythingDone, recapOf, recapStale, shouldRecap } from "@/state/recap";
import { AgentRunCard } from "./AgentRunCard";
import { Activity } from "./Details";
import { RuleSuggestion, WhyAsk } from "./Rules";
import { glide, glideTo } from "./glide";
import { FoldAway, SmoothHeight, pendingHeight, useJustNow } from "./motion";
import { ask, busyOf, typed } from "./chatShared";
import { Dashboard } from "./Dashboard";
import { Recs } from "./Recs";
import { Headline, Draft, RecapCard } from "./Drafts";
import { Composer } from "./Composer";

/** Money decisions an auditor or budget owner will ask about open in a full-page review. */

/** How long the page has to sit still before the likely next step starts early. */
const EARLY_RUN_DELAY_MS = 1_000;
/** How far past the newest line a followed answer scrolls, so lines arriving one by one don't each cause a hop. */
const LEAD = 140;


/** The recommendations, as a card in Claude's message. Only the newest copy is live; the figures and chart are in the
 *  dashboard pinned above the conversation. */
function RecsCard() {
  const { demo, group } = useStore();
  const justDeclined = useStore((st) => st.justDeclined);
  // Nothing left to decide: the recap says what the month came to, so a one-line "All done" box would only repeat it.
  // Except while the last decline's Undo line is up: the box stays so Undo works, and the recap waits for it to clear.
  // A month that never had anything to fix or fund keeps its "Nothing to do" card, so a healthy month isn't blank.
  if (!cardsShow(demo, group, justDeclined)) return null;
  return (
    <div className="overflow-hidden rounded-xl border border-black/10 bg-white [&>div]:border-t-0">
      <Recs s={{ demo, group }} live id="actions" />
    </div>
  );
}

/** The cards' place in a message: they grow open when they arrive now (not on reload) and fold away when a newer
 *  message takes them, through SmoothHeight, so a card above the screen folding never moves what is on screen. */
function LiveRecs({ live }: { live: boolean }) {
  const justNow = useJustNow();
  return <SmoothHeight enter={justNow}>{live ? <RecsCard /> : null}</SmoothHeight>;
}

// ---------- Conversation ----------

/** A draft grows open when it arrives now (not on reload) and folds smoothly when approved. */
function DraftBox({ x, all }: { x: ChatMessage; all: ChatMessage[] }) {
  const justNow = useJustNow();
  return <SmoothHeight enter={justNow}><FoldAway k={x.artifactStatus ?? ""}><Draft x={x} all={all} /></FoldAway></SmoothHeight>;
}
/** A recap folds to one line once a newer one is posted or the month moves on from it (a fix undone), gliding shut. */
function RecapMessage({ m, all }: { m: ChatMessage; all: ChatMessage[] }) {
  const demo = useStore((s) => s.demo);
  const r = m.recap!;
  const earlier = all.slice(all.indexOf(m) + 1).some((x) => x.recap?.team === r.team) || recapStale(r, demo);
  return <SmoothHeight><FoldAway k={String(earlier)}><RecapCard r={r} earlier={earlier} /></FoldAway></SmoothHeight>;
}
function Message({ m, all, liveIds }: { m: ChatMessage; all: ChatMessage[]; liveIds: Set<string> }) {
  if (m.role === "user")
    return <div className="ml-auto w-fit max-w-[75%] rounded-xl bg-black/5 px-4 py-3 text-[16px] leading-[23px]">{m.text}</div>;
  if (m.view) {
    // The new figures are in the dashboard above; the message says what changed, and the newest one carries the
    // recommendations so the next step is where the eye is. Earlier copies keep only their text.
    const live = liveIds.has(m.id);
    return (
      <div className="space-y-3">
        {m.text && (
          <div>
            <div className="mb-1 text-[13px] font-medium text-neutral-600">Claude</div>
            <p className="font-serif text-[17px] leading-[26px]">{m.text}</p>
          </div>
        )}
        <LiveRecs live={live} />
      </div>
    );
  }
  if (m.recap) return <RecapMessage m={m} all={all} />;
  // A question left unanswered when the wrap-up came loses its buttons: the wrap-up says nothing else needs you.
  const closed = all.slice(all.indexOf(m) + 1).some((x) => x.recap);
  if (m.why) return <WhyAsk m={m} closed={closed} />;
  if (m.rules) return <RuleSuggestion m={m} closed={closed} />;
  if (!m.run) {
    // A plain note from Claude (for example after a decline).
    if (!m.text || m.artifact) return null;
    return (
      <div>
        <div className="mb-1 text-[13px] font-medium text-neutral-600">Claude</div>
        <p className="font-serif text-[17px] leading-[26px]">{m.text}</p>
      </div>
    );
  }
  // A hand-off drafted with a fix shows on that fix's card (one Apply sends it), not as a second card with its own button.
  const diffIds = new Set(all.filter((x) => x.runOf === m.id && x.artifact?.kind === "policy_diff").flatMap((x) => (x.artifact as { driverIds: string[] }).driverIds));
  const artifacts = all.filter((x) => x.runOf === m.id && x.artifact && !(x.artifact.kind === "handoff" && diffIds.has(x.artifact.driverId)));
  return (
    <div className="space-y-3">
      <AgentRunCard m={m} />
      {/* A draft folds to one line when approved: its height glides instead of snapping, so the page doesn't jerk. */}
      {artifacts.map((x) => <DraftBox key={x.id} x={x} all={all} />)}
    </div>
  );
}

// ---------- Composer ----------

function ActivitySheet({ onClose }: { onClose: () => void }) {
  const auditLen = useStore((s) => s.audit.length);
  const markAuditSeen = useStore((s) => s.markAuditSeen);
  useEffect(() => markAuditSeen(), [auditLen, markAuditSeen]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-30 flex justify-end bg-black/20" onClick={onClose}>
      <aside className="h-full w-[520px] overflow-y-auto bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center border-b border-neutral-100 px-4 py-3">
          <h2 className="text-[15px] font-semibold">Activity</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="ml-auto text-muted hover:text-ink"><X size={16} /></button>
        </header>
        <Activity />
      </aside>
    </div>
  );
}

// ---------- Page ----------

export function ChatApp({ activityOpen, setActivityOpen }: { activityOpen: boolean; setActivityOpen: (v: boolean) => void }) {
  const { messages, demo, group, audit, postView, epoch, currentChatId } = useStore();
  // A message or a decline folds the first view away (a decline posts nothing to the chat).
  const begun = useStore(begunOf);
  const shown = messages.filter((m) => !m.runOf && !m.dismissed); // A retried run's failed card goes away.
  const scroller = useRef<HTMLDivElement>(null);

  // The newest copy of each view is the live one; the briefing's copies are live until a newer one is posted.
  // Only the newest forecast copy is live; the briefing's copy is live until another is posted.
  const lastView = [...messages].reverse().find((m) => m.view)?.id;
  const liveIds = new Set(lastView ? [lastView] : []);
  const briefingLive = !lastView;

  // Reset demo starts at the top, with the headline and the recommendations in full view. Opening the page with a chat
  // under way (a reload) starts at its newest message instead, like claude.ai.
  // (The epoch it opened on, not a flag: in development React runs the effect twice on opening.)
  const openedAt = useRef<number | null>(null);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const reload = (openedAt.current === null || openedAt.current === epoch) && useStore.getState().messages.length > 0;
    openedAt.current = epoch;
    if (!reload) return void el.scrollTo({ top: 0 });
    // Charts and cards get their heights over the first frames: stay at the end until the page stops growing (6 equal
    // frames, at most about a second), unless the reader scrolls first.
    let h = -1, same = 0, frames = 0, stop = false;
    const mine = () => { stop = true; };
    const events = ["wheel", "touchstart", "keydown", "mousedown"] as const;
    events.forEach((e) => el.addEventListener(e, mine, { passive: true }));
    const stay = () => {
      if (stop) return;
      el.scrollTop = el.scrollHeight;
      same = el.scrollHeight === h ? same + 1 : 0;
      h = el.scrollHeight;
      if (same < 6 && frames++ < 60) requestAnimationFrame(stay);
    };
    requestAnimationFrame(stay);
    return () => { stop = true; events.forEach((e) => el.removeEventListener(e, mine)); };
  }, [epoch]);

  const chips = chipsFor({ demo, group, messages, auditCount: audit.length, forecastVisible: true });

  // Start the likely next step early, while the admin reads (see agentClient): only when it is a draft, the welcome
  // card is closed, nothing else is running and nothing has changed for a moment. Anything else stops it.
  const welcomeOpen = useUi((u) => u.welcome);
  const primary = chips.find((c) => c.primary);
  const nextRun = primary?.action.type === "run" ? primary.action.run : null;
  const nextKey = nextRun ? runKey(nextRun) : "";
  const runningNow = busyOf(messages);
  const nextRunRef = useRef(nextRun);
  nextRunRef.current = nextRun;
  useEffect(() => {
    const run = nextKey ? nextRunRef.current : null;
    keepEarlyRun(run);
    if (!run || welcomeOpen || runningNow) return;
    const t = setTimeout(() => { if (document.visibilityState === "visible") startEarlyRun(run); }, EARLY_RUN_DELAY_MS);
    return () => clearTimeout(t);
  }, [nextKey, welcomeOpen, runningNow]);
  useEffect(() => () => dropEarlyRun(), []);

  // When the last open step for the team on screen closes, say what the month came to (see recap.ts).
  const stepNow = nextAction(demo, group);
  const doneKey = `${epoch}|${currentChatId}|${demo.scenarioId}|${group}`;
  const justDeclined = useStore((s) => s.justDeclined);
  const hasStep = stepOpen(demo, group, messages, justDeclined);
  const prevDone = useRef<{ key: string; hasStep: boolean; verdict: typeof stepNow.verdict } | null>(null);
  useEffect(() => {
    const now = { key: doneKey, hasStep, verdict: stepNow.verdict };
    const prev = prevDone.current;
    prevDone.current = now;
    const st = useStore.getState();
    if (shouldRecap(prev, now, anythingDone(st.demo))) st.say({ role: "assistant", recap: recapOf(st.demo, st.group) });
  }, [doneKey, hasStep, stepNow.verdict]);
  const onChip = (c: ChipSpec) => {
    const a = c.action;
    if (a.type === "run") startAgentRun(a.run);
    else if (a.type === "ask") ask(a.q, a.context);
    else if (a.type === "view") postView(a.kind);
    else if (a.type === "review") glideTo(document.getElementById(`draft-${a.artifactId}`));
    else if (a.type === "decline") useStore.getState().declineDraft(a.artifactId);
    else if (a.type === "shipped") useStore.getState().ownerShipped(a.driverId);
    else if (a.type === "approve") {
      const st = useStore.getState();
      const art = st.messages.find((m) => m.artifact?.id === a.artifactId)?.artifact;
      if (art?.kind === "policy_diff") st.applyPolicy(art.driverIds, art.id);
      else if (art?.kind === "rebalance_plan") st.applyRebalance(art.id);
      else if (art?.kind === "cfo_brief") st.approveRevision(art.groupId, art.newBudget, art.id);
    }
    else if (a.type === "group") useStore.getState().setGroup(a.group);
    else if (a.type === "situations") useUi.getState().set({ situations: true });
    else setActivityOpen(true);
  };

  // Like claude.ai: a new question moves to the top of the screen and the reply streams in below it. Streaming text
  // and new steps never scroll the page, so the start of a long reply stays put; a button jumps to the end.
  const follow = useRef<string | null>(null);
  /** When the reader last took the scroll (or the walkthrough steered it): the page's own later re-aims give way. */
  const tookAt = useRef(0);
  /** When the page last followed a clicked question's answer down (below). */
  const followedAt = useRef(0);
  const seen = useRef(messages.length);
  const [viewH, setViewH] = useState(0);
  const [below, setBelow] = useState(false);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setViewH(el.clientHeight);
    const onScroll = () => setBelow(el.scrollHeight - el.scrollTop - el.clientHeight > 240);
    measure();
    const ro = new ResizeObserver(() => { measure(); onScroll(); });
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => { ro.disconnect(); el.removeEventListener("scroll", onScroll); };
  }, []);
  // A layout effect, so the reply can be placed before the first paint (see below).
  useLayoutEffect(() => {
    const el = scroller.current;
    const before = seen.current;
    seen.current = messages.length;
    if (!el || messages.length === before) return;
    if (!messages.length) return void glide(el, () => 0);
    if (messages.length < before) return;
    const added = messages.slice(before);
    const user = [...added].reverse().find((m) => m.role === "user");
    // A new question goes to the top, like claude.ai, and its answer streams in below it. New replies ("Applied your
    // changes…", "Why decline it?") arrive whole: scroll down as far as possible to show them, but never so far that
    // the first new line leaves the top. A run starting or its drafts don't move the page.
    const target = user ?? added.find((m) => m.role === "assistant" && !m.runOf && !m.run && (m.text || m.view));
    if (!target) return;
    // The aim is re-read every frame, so a chart that gets its height mid-scroll doesn't make it land short. Earlier
    // forecast copies fold when a new one arrives, so this can mean scrolling up a little.
    const msg = document.getElementById(`msg-${target.id}`);
    if (!msg) return;
    // A draft folding to one line, or an earlier forecast copy folding, can leave the new reply above the screen. Then
    // the page would jump and scroll back. Instead, put it mid-screen before the first paint, where the reader was
    // looking, and let it glide up from there.
    // (No jump first: the floor below keeps the page from shrinking under the reader while the draft folds, so the
    // reply moves up into view on its own, and one glide after the fold settles finishes the move.)
    // A typed question moves to the top, like claude.ai. A question from a click (a card's Ask, a chip) scrolls only
    // as far as needed to show it and the start of its answer, so the cards it came from stay in view when they fit.
    const wasTyped = target === user && Date.now() - typed.at < 2_000;
    follow.current = target === user && !wasTyped ? user.id : null;
    // Once the reader scrolls, or the walkthrough aims at a card in this reply, the re-aims below are dropped: they
    // pulled the page back to the question while the walkthrough brought the card up (a bounce in Live mode, where a
    // run started early lands the question, reply and card at once).
    const began = performance.now();
    const taken = () => tookAt.current > began;
    // Following the answer down may take the one-line question off the top on purpose. Once it has moved, these aims
    // leave the page to it: aiming back at the question bounced, and a new aim here replaced the follow's own motion
    // and stopped the page partway, with the draft's button under the message box.
    const followed = () => followedAt.current > began;
    const ANSWER_ROOM = 220;
    // Aimed at where things will be once folds still running have finished (pendingHeight), so a reply that arrives as
    // its draft folds is scrolled to in the same motion as the fold, not in a second one after it.
    const aim = () => {
      const firstLine = el.scrollTop + msg.getBoundingClientRect().top - el.getBoundingClientRect().top - 24 - pendingHeight(el, msg);
      if (target !== user) return Math.min(firstLine, Math.max(el.scrollHeight - pendingHeight(el), el.scrollTop + el.clientHeight) - el.clientHeight);
      if (wasTyped) return firstLine;
      const needed = el.scrollTop + msg.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom + ANSWER_ROOM;
      return Math.min(firstLine, Math.max(el.scrollTop, needed));
    };
    // Wait for folds above (an approved draft shrinking) to finish first: gliding while they run chases a target that
    // keeps moving up, so the page glides down and then back up (a bounce). Up to about 1 second.
    // "Still" means the same height for 6 frames in a row (about 0.1 seconds): a fold can start a few frames after the
    // click, so one equal pair of frames is not enough.
    // While the draft folds, the reply slides up with it: stop it at its resting line instead of letting it pass and
    // glide back down. Checked when the layout changes, before the screen draws, so it never shows past the line.
    const hold = new ResizeObserver(() => {
      const over = 24 - (msg.getBoundingClientRect().top - el.getBoundingClientRect().top);
      if (target !== user && over > 0) el.scrollTop -= over;
    });
    if (floorRef.current) [...floorRef.current.children].forEach((c) => hold.observe(c));
    let h = -1, same = 0, frames = 0;
    const whenStill = () => {
      same = el.scrollHeight === h ? same + 1 : 0;
      h = el.scrollHeight;
      if (same >= 6 || frames++ > 60) { hold.disconnect(); if (!taken() && !followed()) glide(el, aim); return; }
      requestAnimationFrame(whenStill);
    };
    requestAnimationFrame(whenStill);
    // A reply arriving as its draft folds: one motion with the fold. (Only for a fold: the page's floor keeps it from
    // shrinking, so a fold can't make the aim overshoot, but something growing could.)
    if (target !== user && pendingHeight(el) > 1) glide(el, aim);
    // A card folding on screen (an approved draft) can finish after the scroll has landed and leave the reply's first
    // line above the screen. Once folds have settled, bring it back into view.
    const settle = setTimeout(() => {
      if (!taken() && !followed() && msg.isConnected && msg.getBoundingClientRect().top < el.getBoundingClientRect().top) glide(el, aim);
    }, 900);
    return () => clearTimeout(settle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length]);
  // After a clicked question, follow its answer as it streams in: scroll only when new text would be cut off at the
  // bottom, and never so far that the answer's first line leaves the top (the one-line question above it may, so a
  // draft's button can clear the message box on a laptop screen). A typed question is already at the top.
  // Once the reader scrolls themselves, stop following, as glide does: re-checking after they scrolled up to the cards
  // pulled the page back down to the question.
  useEffect(() => {
    const sc = scroller.current;
    if (!sc) return;
    const mine = () => { follow.current = null; tookAt.current = performance.now(); };
    // "steer": the walkthrough moving the page itself counts as the reader scrolling.
    const events = ["wheel", "touchstart", "keydown", "mousedown", "steer"] as const;
    events.forEach((e) => sc.addEventListener(e, mine, { passive: true }));
    return () => events.forEach((e) => sc.removeEventListener(e, mine));
  }, []);
  // Rebuilt only when the list changes, not on every render: a new watcher checks once as it starts.
  const lastShownId = shown.at(-1)?.id;
  useEffect(() => {
    const sc = scroller.current, list = floorRef.current;
    if (!sc || !list) return;
    let stop: (() => void) | null = null;
    const ro = new ResizeObserver(() => {
      const qid = follow.current;
      const lastId = lastShownId;
      const q = qid ? document.getElementById(`msg-${qid}`) : null;
      const last = lastId ? document.getElementById(`msg-${lastId}`) : null;
      if (!q || !last) return;
      const box = sc.getBoundingClientRect();
      const cut = last.getBoundingClientRect().bottom + 16 - box.bottom + 120; // 120: clear of the message box
      if (cut <= 0) return;
      const ceiling = sc.scrollTop + (last !== q ? last : q).getBoundingClientRect().top - box.top - 24;
      // Following only ever moves down. Once the reader is past the question's first line (they scrolled on to a
      // draft's button), leave the page where it is: aiming back at the question pulled it up again (a bounce).
      if (sc.scrollTop >= ceiling - 1) return;
      // Re-aim without stopping first: glide carries the current speed into the new aim, so a card growing open is
      // followed in one smooth move. (Stopping first reset the speed to zero every frame: a 2px-a-frame crawl.) The aim
      // leads by LEAD, so short lines arriving one by one are followed in a few moves, not a hop per line.
      followedAt.current = performance.now();
      stop = glide(sc, () => Math.min(ceiling, sc.scrollTop + Math.max(0, last.getBoundingClientRect().bottom + 16 - box.bottom + 120 + LEAD)));
    });
    [...list.children].forEach((c) => ro.observe(c));
    return () => { ro.disconnect(); stop?.(); };
  }, [shown.length, lastShownId]);
  // A floor under the conversation: the page never gets shorter than the bottom of what is on screen. Otherwise, when
  // something folds (an approved draft), the browser pulls the scroll back and the content above slides down.
  const floorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const sc = scroller.current, el = floorRef.current;
    if (!sc || !el) return;
    // offsetTop counts from the column, which also holds the dashboard above the scroller: measure from the scroller.
    const set = () => { el.style.minHeight = `${sc.scrollTop + sc.clientHeight - (el.offsetTop - sc.offsetTop)}px`; };
    set();
    sc.addEventListener("scroll", set, { passive: true });
    // The scroller's height changes too (the dashboard above opens or folds its chart).
    const ro = new ResizeObserver(set);
    ro.observe(sc);
    return () => { sc.removeEventListener("scroll", set); ro.disconnect(); };
  }, []);
  // Room under the newest question so it can sit at the top while the reply is still short: whatever the question and
  // its reply don't fill of (screen - 240px).
  const lastUser = shown.map((m) => m.role).lastIndexOf("user");
  const lastUserId = lastUser >= 0 ? shown[lastUser].id : null;
  const roomRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const room = roomRef.current, list = floorRef.current;
    if (!room || !list) return;
    const fit = () => {
      const q = lastUserId ? document.getElementById(`msg-${lastUserId}`) : null;
      if (!q) { room.style.height = "0px"; return; }
      const used = room.getBoundingClientRect().top - q.getBoundingClientRect().top;
      room.style.height = `${Math.max(0, viewH - 240 - used)}px`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    [...list.children].forEach((c) => ro.observe(c));
    return () => ro.disconnect();
  }, [lastUserId, viewH, shown.length]);

  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      {/* First view: what needs doing, and the button that does it, at the very top. After the first action this folds
          away (its height glides); from then on the dashboard and Claude's cards carry the same information. */}
      <SmoothHeight className="shrink-0">
        {!begun && (
          <div className="mx-auto w-full max-w-[816px] px-4 pb-1 pt-6 sm:px-6 sm:pt-8 2xl:max-w-[1008px] 3xl:max-w-[1248px]">
            {/* Switching teams changes the headline's length: the height glides instead
                of jumping, and the new headline fades in. */}
            <SmoothHeight>
              {/* The next step's button sits beside the figures (Fix all the waste, then Ask for $6,100), so the
                  headline only says what needs doing. */}
              <div id="start-here">
              <Headline key={group} text={headline(demo, group)} />
              {headlineNote(demo, group) && <p className="mt-1.5 text-balance text-[15px] leading-[22px] text-muted">{headlineNote(demo, group)}</p>}
              </div>
            </SmoothHeight>
          </div>
        )}
      </SmoothHeight>
      <Dashboard />
      {/* The browser's scroll anchoring is off: it locks onto a message below a folding card and pushes everything above
          down. Folds glide (SmoothHeight) and scrolls glide (glide.ts), so nothing needs it. */}
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto [overflow-anchor:none]">
        {/* Room under the newest message so it can scroll up to the top. Before the chat starts, just enough for the cards'
            buttons to clear the message box, which sits over the bottom of this list. */}
        <div ref={floorRef} className={`mx-auto w-full max-w-[816px] 2xl:max-w-[1008px] 3xl:max-w-[1248px] space-y-7 px-4 pt-6 sm:px-6 sm:pt-8 ${begun ? "pb-56" : "pb-32"}`}>
          {/* Claude's opening recommendations, until a newer message carries them. The headline isn't repeated here: it
              folds away after the first action, and the cards and the dashboard say the same. */}
          <LiveRecs key={epoch} live={briefingLive} />
          {/* One flat list: a message never changes parent, so posting a question doesn't rebuild the messages above it
              (that made the browser re-anchor the scroll and jump). */}
          {shown.map((m) => (
            <div key={m.id} id={`msg-${m.id}`} data-live-view={liveIds.has(m.id) ? "" : undefined} data-view={m.view}>
              <Message m={m} all={messages} liveIds={liveIds} />
            </div>
          ))}
          {/* Room under the newest question, so it can sit at the top while the reply is still short. */}
          <div ref={roomRef} aria-hidden className="!mt-0" />
        </div>
      </div>
      <Composer chips={chips} onChip={onChip}
        onJump={below && messages.length > 0 ? () => { const el = scroller.current; if (el) glide(el, () => el.scrollHeight); } : undefined} />
      {activityOpen && <ActivitySheet onClose={() => setActivityOpen(false)} />}
    </div>
  );
}

