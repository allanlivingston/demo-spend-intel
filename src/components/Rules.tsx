"use client";
// Preference rules in the chat and in Activity: Claude asks why after a decline, suggests a rule when the reason
// will hold, and the admin approves it where it is. Saved rules are listed under Activity, where they can be changed.
import { useState } from "react";
import { BookmarkCheck, Trash2 } from "lucide-react";
import { canAllow, DECLINE_REASONS, LEVELS, ruleQuestion, ruleSentence, type PrefRule, type RuleLevel } from "@/engine";
import { useStore, type ChatMessage } from "@/state/store";
import { nextAction } from "@/state/nextAction";
import { startAgentRun } from "@/state/agentClient";
import { cx } from "./ui";
import { useJustNow } from "./motion";

const ORDER: RuleLevel[] = ["allow", "ask", "skip"];

/** Three-way choice of what a rule does. "Apply without asking" is left out where the admin can't act alone. */
export function LevelPicker({ value, topic, onChange, disabled, levels = ORDER }: { value: RuleLevel; topic: PrefRule["topic"]; onChange: (l: RuleLevel) => void; disabled?: boolean; levels?: RuleLevel[] }) {
  return (
    <div role="radiogroup" aria-label="What the rule does" className={cx("inline-flex rounded-lg border border-neutral-200 bg-neutral-50 p-0.5", disabled && "opacity-50")}>
      {levels.filter((l) => l !== "allow" || canAllow(topic)).map((l) => (
        <button key={l} type="button" role="radio" aria-checked={value === l} disabled={disabled} onClick={() => onChange(l)}
          className={cx("rounded-md px-2.5 py-1 text-[13px]", value === l ? "bg-white font-medium text-ink shadow-sm" : "text-muted hover:text-ink", disabled && "cursor-default")}>
          {LEVELS[l].label}
        </button>
      ))}
    </div>
  );
}

function Note({ text, children }: { text?: string; children?: React.ReactNode }) {
  return (
    <div className="flex gap-2">
      <div className="min-w-0 flex-1">
        {text && <><div className="mb-1 text-[13px] font-medium text-neutral-600">Claude</div><p className="font-serif text-[17px] leading-[26px]">{text}</p></>}
        {children}
      </div>
    </div>
  );
}

/** "Why decline it?" with one-tap reasons. `closed`: the month's wrap-up came after it unanswered, so its buttons go
 *  (only the newest message carries live controls, and the wrap-up says nothing else needs the admin). */
export function WhyAsk({ m, closed }: { m: ChatMessage; closed?: boolean }) {
  const answerWhy = useStore((s) => s.answerWhy);
  const answer = m.why?.answer;
  return (
    <Note text={m.text}>
      {answer ? (
        <div className="mt-2 w-fit rounded-xl bg-black/5 px-3 py-1.5 text-[15px]">{answer}</div>
      ) : closed ? (
        <p className="mt-2 border border-transparent py-1.5 text-[14px] text-muted">Not answered.</p>
      ) : (
        <div data-why="" className="mt-2 flex flex-wrap gap-2">
          {DECLINE_REASONS.map((r) => (
            <button key={r.id} type="button" onClick={() => answerWhy(m.id, r.id)}
              className="rounded-full border border-neutral-300 bg-white px-3 py-1.5 text-[14px] text-neutral-700 hover:border-neutral-400 hover:text-ink">
              {r.label}
            </button>
          ))}
        </div>
      )}
    </Note>
  );
}

/**
 * After a rule answer closes a decline, the conversation would stop there. When this is the newest message and there is
 * still something to do, offer it in place so the next step is one click.
 */
function NextStep({ m }: { m: ChatMessage }) {
  const { messages, demo, group } = useStore();
  if (messages[messages.length - 1]?.id !== m.id) return null;
  const cta = nextAction(demo, group).cta;
  if (!cta) return null;
  const label = cta.label === "Fix it" ? (cta.run.driverId ? "Fix the next one" : "Fix the rest of the waste") : cta.label;
  return (
    <div className="mt-3">
      <button type="button" onClick={() => startAgentRun({ ...cta.run, say: label })} className="rounded-md bg-ink px-3 py-1.5 text-[14px] font-medium text-white hover:bg-black">{label}</button>
    </div>
  );
}

/** A suggested rule: shown as a draft, changed or approved in place, then folded to one line. `closed`: the month's
 *  wrap-up came after it unanswered, so its buttons give way to "Not saved." at the same height. */
export function RuleSuggestion({ m, closed }: { m: ChatMessage; closed?: boolean }) {
  const { saveRules, dismissRules } = useStore();
  const [levels, setLevels] = useState<RuleLevel[]>(() => (m.rules ?? []).map((r) => r.level));
  const rules = m.rules ?? [];
  const justNow = useJustNow();
  if (m.rulesStatus === "saved")
    return (
      <div>
      <div className={cx("flex items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-[15px]", justNow && "settle-in")}>
        <BookmarkCheck size={15} className={cx("shrink-0 text-ok-ink", justNow && "check-draw")} />
        <span className="flex-1">
          {rules.length > 1 ? "Rules saved" : "Rule saved"}: {rules.map((r) => ruleSentence(r)).join(" ")}{" "}
          <span className="text-muted">
            {rules.some((r) => r.level === "allow") ? `${rules.length > 1 ? "They start" : "It starts"} next month: try another situation to see ${rules.length > 1 ? "them" : "it"}. ` : ""}
            Change or remove {rules.length > 1 ? "them" : "it"} under Activity.
          </span>
        </span>
      </div>
      <NextStep m={m} />
      </div>
    );
  if (m.rulesStatus === "dismissed")
    return <Note><p className="text-[14px] text-muted">Not saved. I won&apos;t suggest {rules.length > 1 ? "these rules" : "this rule"} again.</p><NextStep m={m} /></Note>;
  return (
    <Note text={m.text}>
      <div data-rule-suggestion="" className="mt-2 rounded-xl border border-neutral-200 bg-white p-3.5">
        <div className="flex items-center text-[12px] font-semibold uppercase tracking-wide text-accent-ink">
          {rules.length > 1 ? "Suggested rules" : "Suggested rule"}
          <span className="ml-auto text-[12px] font-normal normal-case tracking-normal text-muted">
            {m.rulesWording === "pending" ? `Claude is wording ${rules.length > 1 ? "them" : "it"}…` : null}
          </span>
        </div>
        <p className="mt-1 text-[13px] leading-[18px] text-muted">If the same problem comes back next month, Claude fixes it on its own or asks you first.</p>
        {rules.map((r, i) => {
          const shown = { ...r, level: levels[i] ?? r.level };
          return (
            <div key={r.id} className={cx("mt-1.5", i > 0 && "border-t border-neutral-100 pt-2.5")}>
              <div className="text-[16px] font-medium leading-snug">{ruleQuestion(shown)}</div>
              <div className="mt-0.5 text-[13px] text-muted">{r.basedOn}</div>
              {rules.length > 1 && <div className="mt-2 flex flex-wrap items-center gap-2"><LevelPicker value={shown.level} topic={r.topic} disabled={closed} levels={r.level === "skip" ? ORDER : ORDER.filter((l) => l !== "skip")} onChange={(l) => setLevels(levels.map((x, j) => (j === i ? l : x)))} /></div>}
            </div>
          );
        })}
        <div className="mt-3 flex flex-wrap items-center justify-end gap-1.5">
          {closed ? <span className={cx("py-1.5 text-[13px] text-muted", rules.length === 1 && "border border-transparent")}>Not saved.</span> : <>
          <button type="button" onClick={() => dismissRules(m.id)} data-walk="rules-no" className="rounded-md px-2.5 py-1.5 text-[13px] text-muted hover:bg-neutral-100 hover:text-ink">No thanks</button>
          {rules.length > 1 ? (
            <button type="button" onClick={() => saveRules(m.id, levels)} className="rounded-md bg-ink px-3 py-1.5 text-[13px] font-medium text-white hover:bg-black">Save rules</button>
          ) : (
            // One rule: each choice saves it in one click; the suggested level is the dark button.
            (rules[0].level === "skip" ? ORDER : ORDER.filter((l) => l !== "skip")).filter((l) => l !== "allow" || canAllow(rules[0].topic)).map((l) => (
              <button key={l} type="button" onClick={() => saveRules(m.id, [l])}
                className={cx("rounded-md px-3 py-1.5 text-[13px] font-medium", l === rules[0].level ? "bg-ink text-white hover:bg-black" : "border border-neutral-300 text-ink hover:border-neutral-400")}>
                {LEVELS[l].label}
              </button>
            ))
          )}
          </>}
        </div>
      </div>
    </Note>
  );
}

// One shared empty list: a selector that returns a new [] each time makes React re-render forever.
const NO_RULES: PrefRule[] = [];

/** Saved rules, at the top of Activity. */
export function YourRules() {
  const rules = useStore((s) => s.demo.rules ?? NO_RULES);
  const { setRuleLevel, removeRule } = useStore();
  return (
    <section data-your-rules="" className="border-b border-neutral-100 px-4 py-3">
      <h3 className="text-[13px] font-semibold uppercase tracking-wide text-muted">Your rules</h3>
      {rules.length === 0 ? (
        <p className="mt-1 text-[14px] text-muted">None yet. When you decline something because the team needs it or it&apos;s planned work, or apply a fix you could have made alone, Claude suggests a rule for you to approve.</p>
      ) : (
        <ul className="mt-1 divide-y divide-black/[0.06]">
          {rules.map((r) => (
            <li key={r.id} className="py-2.5">
              <div className="flex items-start gap-2">
                <span className="flex-1 text-[15px] leading-snug">{ruleSentence(r)}</span>
                <button type="button" onClick={() => removeRule(r.id)} aria-label="Remove rule" title="Remove rule" className="rounded p-1 text-muted hover:bg-neutral-100 hover:text-ink">
                  <Trash2 size={14} />
                </button>
              </div>
              <div className="mt-0.5 text-[13px] text-muted">{r.basedOn}</div>
              <div className="mt-1.5"><LevelPicker value={r.level} topic={r.topic} onChange={(l) => setRuleLevel(r.id, l)} /></div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
