// What Offline replay answers to a question typed or clicked with no draft waiting: a saved answer or the plain
// fallback, the people over their limit, and the month's figures as the tabs and cards show them.
import { describe, expect, test } from "vitest";
import { forecast, headline, initialState, memberProjections, overLimitOf, pacing, type DemoState } from "@/engine";
import { sections } from "@/knowledge/knowledge";
import { ask, inDefaultView } from "@/__tests__/helpers";

inDefaultView();

const start = initialState("C");
// A live run that couldn't reach Claude: never "turn it off in the ⋯ menu" when it is already off (round 37).
const FALLBACK = "Claude couldn't be reached just now, so only the suggested questions have answers. Ask again in a minute.";
const FALLBACK_OFFLINE = "I can't answer that offline. Offline replay covers the suggested questions; turn it off in the ⋯ menu to ask Claude anything.";

describe("saved answers and the plain fallback", () => {
  test("a question that only shares a word or two with a saved answer gets the plain fallback, with no status sentence in front", () => {
    for (const p of ["How much do the new engineers cost this month?", "Will slowing runs keep us under budget?", "Can I undo a fix?", "How does slowing work?"]) {
      const a = ask(p);
      expect(a.calls.map((c) => c.tool)).not.toContain("lookup_faq");
      expect(a.text).toBe(FALLBACK);
      expect(ask(p, start, { offline: true }).text).toBe(FALLBACK_OFFLINE);
    }
    // "Where the month lands" is answered with the figures, after approval too, not with how the brief works.
    const approved = { ...start, appliedFixes: ["a-connector", "a-subagents", "a-cache"], handedOff: ["a-cache"], budgetRevisions: { pe: 46_100 } };
    expect(ask("What should I tell Finance about where the month lands?", approved).text).toBe("Platform Engineering is forecast at $46,100 against a $46,100 budget, on budget.");
    // Round 40: "if we fix all the waste" got the waste list, not the figure.
    expect(ask("Finance wants to know where the month lands if we fix all the waste. What number do I give them?").text)
      .toMatch(/^Platform Engineering is forecast at \$56,900 against a \$40,000 budget, \$16,900 over\. Once all the waste is fixed it is forecast at \$46,100, \$6,100 over\./);
    expect(ask("What do I tell finance?").text).toMatch(/^Use the budget owner brief/);
    expect(ask("What is offline mode?").text).not.toMatch(/outside what I can help with/);
  });

  test("every saved question gets its own answer, and common wordings reach it", () => {
    for (const s of sections("FAQ.md")) expect(ask(s.q).text).not.toContain("Offline replay covers the suggested questions");
    for (const p of ["Why pacing and not hard caps?", "Can we set a hard cap per person instead?", "Why not hard caps?", "Why not just cap each person?"])
      expect(ask(p).text).toMatch(/^A monthly limit per person doesn't control spend/);
    for (const p of ["How do I explain this to my CFO?", "What do I tell finance?"])
      expect(ask(p).text).toMatch(/^Use the budget owner brief: a short note asking the budget owner/);
    expect(ask("Does it read our prompts?").text).toMatch(/^No\. It only uses billing and usage numbers\./);
  });

  test("the private-note answer quotes no fixed share", () => {
    const a = ask("What do people see about their own spend?").text;
    expect(a).toMatch(/^A short private note/);
    expect(a).not.toMatch(/\d+%/);
  });

  test("out of scope says so with no figures", () => {
    for (const p of ["What's the weather in Paris today?", "What's the weather?"]) {
      const t = ask(p).text;
      expect(t).toMatch(/outside what I can help with/);
      expect(t).not.toMatch(/\$\d/);
    }
  });
});

describe("people over their limit", () => {
  test("\"Who is over their limit?\" gives the Users tab's counts at every stage, never names or a private-note answer", () => {
    for (const p of ["Who is over their limit?", "Which engineers are over their monthly limit?"]) {
      const a = ask(p);
      expect(a.text).toContain("18 people on Platform Engineering go over their monthly limit this month, 9 of them new engineers.");
      expect(a.text).toContain("Claude slows runs for 70 people, including 9 who go over their limit");
      expect(a.text).not.toMatch(/private note|8%/);
      expect(a.calls.map((c) => c.tool)).toEqual(["people_summary"]);
    }
    const fixed: DemoState = { ...start, appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] };
    expect(ask("Who is over their limit?", fixed).text).toContain("9 people on Platform Engineering go over their monthly limit this month, all of them new engineers.");
    // Funded: the Users tab marks each of them Funded, so chat counts them too, as covered.
    const s0 = { ...start, appliedFixes: ["a-connector", "a-subagents", "a-cache"], handedOff: ["a-cache"] };
    const done = { ...s0, budgetRevisions: { ...s0.budgetRevisions, pe: 46_100 } };
    const over = memberProjections(done, "pe").filter((m) => m.blockDay !== null);
    expect(over.length).toBeGreaterThan(0);
    expect(over.every((m) => overLimitOf(done, { id: m.id, groupId: "pe", blockDay: m.blockDay, isNew: m.cohort === "new" }) === "funded")).toBe(true);
    expect(ask("Who is over their limit?", done).text).toBe(`${over.length} people on Platform Engineering go over their monthly limit this month, all of them new engineers, and the added budget covers their work. Nobody is slowed. The Users tab lists each person; chat doesn't name or rank people.`);
    expect(ask("Who spends the most?").text).toMatch(/^Chat doesn't name or rank people\./);
  });
});

describe("the month's figures", () => {
  test("how much over: the overage against the budget", () => {
    expect(ask("how much r we over by??").text).toMatch(/forecast at \$[\d,]+ against \$40,000, \$[\d,]+ over/);
  });

  test("what if we only fix one thing: the engine's forecast with just that fix", () => {
    expect(ask("What if we only fix the connector?").text).toMatch(/With only that fix, .* forecast at \$[\d,]+ against \$40,000, down from \$[\d,]+/);
  });

  test("\"Why are we over budget?\" names only what is still open, and its parts add up", () => {
    // Funded first: only the waste is left.
    const funded = ask("Why are we over budget?", { ...start, budgetRevisions: { pe: 46_100 } }).text;
    expect(funded).toContain("forecast at $56,900 against $46,100, $10,800 over. It comes from $10,800 of fixable waste.");
    expect(funded).not.toContain("new work");
    // A declined fix is its own part of the overage.
    const declined = ask("Why are we over budget?", { ...start, declined: ["a-cache"] }).text;
    expect(declined).toContain("$16,900 over");
    expect(declined).toContain("$8,700 of fixable waste, $2,100 of waste you declined to fix and new work");
    expect(declined).toContain("($6,100 once all the waste is fixed)");
  });

  test("funded first: \"do nothing\" still gives the slowing the Users tab shows", () => {
    const fundedFirst: DemoState = { ...start, budgetRevisions: { pe: 46_100 } };
    const pct = Math.round(pacing(fundedFirst, "pe").teamShare * 100);
    expect(pct).toBeGreaterThan(0);
    expect(ask("What happens if we do nothing?", fundedFirst).text).toContain(`About ${pct}% of the team's runs stay slowed each day.`);
  });

  test("All teams' summary, once everything is done, doesn't repeat the new budget", () => {
    const finished: DemoState = { ...start, appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"], budgetRevisions: { pe: 46_100 } };
    const text = ask("Summarize spend", finished, { group: "all" }).text;
    expect(text).not.toContain("budget is now");
    expect(text.endsWith("Nothing needs you right now.")).toBe(true);
  });

  test("two budget states, over budget or on budget, and a forecast at or near its budget reads On budget everywhere", () => {
    expect(forecast(start, "mkt").status).toBe("On budget");
    expect(forecast(start, "fpa").status).toBe("On budget");
    expect(forecast(start, "pe").status).toBe("Over budget");
    expect(ask("Summarize spend", start, { group: "all" }).text).not.toMatch(/remaining|under budget/i);
    expect(forecast(initialState("baseline"), "pe").status).toBe("On budget");
    expect(headline({ ...initialState("A"), appliedFixes: ["a-subagents", "a-connector", "a-cache"] }, "pe")).toMatch(/^On budget\./);
    const sent: DemoState = { ...initialState("A"), appliedFixes: ["a-subagents", "a-connector"], handedOff: ["a-cache"] };
    expect(ask("Summarize spend", sent, { group: "all" }).text).not.toMatch(/on track/i);
  });

  test("which agent costs the most: the Agents tab's top row and the biggest open waste, with the tab's figures", () => {
    const a = ask("Which agent costs the most?");
    expect(a.text).toBe("The most expensive agent source is scheduled runs and service accounts: $11,700 this month, normal automation with nothing to fix. The biggest waste is background helper tasks on the most expensive model: it adds $4,800 from today to month end, and its fix saves $4,600. The Agents tab lists them all.");
    expect(a.calls.map((c) => c.tool)).toEqual(["list_agents"]);
    for (const p of ["What's the most expensive agent?", "What do the agents cost?"]) expect(ask(p).text).toBe(a.text);
    expect(ask("Which agent costs the most?", start, { group: "all" }).text).toContain("scheduled runs and service accounts (Platform Engineering): $11,700");
    // A name keeps its capital mid-sentence; once every waste source is handled, it says so.
    expect(ask("Which agent costs the most?", { ...start, appliedFixes: ["a-subagents"] }).text).toContain("The biggest waste is Jira link stuck retrying: it adds $4,100");
    expect(ask("Which agent costs the most?", { ...start, appliedFixes: ["a-subagents", "a-connector"], handedOff: ["a-cache"] }).text).toContain("Every waste source is fixed or with its owner.");
    // Waste questions about agents get the waste answer; a card's Follow up keeps its own answer.
    expect(ask("Which agent is wasting the most?").text).toMatch(/^\$10,800 of waste across 3 sources/);
    expect(ask("Follow up on agent: Jira link stuck retrying").text).toMatch(/^Jira link stuck retrying adds \$4,100/);
  });
});
