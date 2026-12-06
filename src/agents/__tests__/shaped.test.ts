// The shaped answer architecture (the default; ANSWER_ARCH=base gives the earlier setup): tools that return what each
// question needs, so the figures and the rules come from the tool rather than the prompt.
import { afterEach, describe, expect, test } from "vitest";
import { inDefaultView } from "@/__tests__/helpers";
import { initialState, type DemoState } from "@/engine";
import { callTool, toolsFor } from "@/agents/tools";
import { systemPrompt, userPrompt } from "@/agents/prompts";
import { routeHint } from "@/agents/arch";
import { offlinePlan } from "@/agents/offline";

inDefaultView();
afterEach(() => { delete process.env.ANSWER_ARCH; });
const shaped = () => { process.env.ANSWER_ARCH = "shaped"; };
const base = () => { process.env.ANSWER_ARCH = "base"; };

const afterFixes = (id: "A" | "C"): DemoState => ({ ...initialState(id), appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const run = (demo: DemoState, name: string): any => callTool({ demo, group: "pe", artifacts: [] }, name, {}).output.data;

describe("on by default", () => {
  test("with no flag set, the chat agent gets the answer-shaped tools", () => {
    expect(toolsFor("chat").map((t) => t.name)).toContain("explain_overage");
    expect(userPrompt("Why are we over budget?", [])).toMatch(/start with explain_overage\.$/);
  });
  test("ANSWER_ARCH=base: the chat agent gets neither the tools, the shorter rules nor the hint", () => {
    base();
    const names = toolsFor("chat").map((t) => t.name);
    expect(names).not.toContain("explain_overage");
    expect(systemPrompt("chat", initialState("C"), "pe")).toContain("When you say why a team is over budget");
    expect(userPrompt("Why are we over budget?", [])).toBe("Why are we over budget?");
  });
});

describe("ANSWER_ARCH=shaped", () => {
  test("adds the three tools, swaps the per-question rules and hints the tool to start with", () => {
    shaped();
    expect(toolsFor("chat").map((t) => t.name)).toEqual(expect.arrayContaining(["explain_overage", "compare_choices", "people_summary"]));
    const sys = systemPrompt("chat", initialState("C"), "pe");
    expect(sys).toContain("call explain_overage");
    expect(sys).not.toContain("When you say why a team is over budget");
    // A request to block people leads with what it would stop.
    expect(sys).toContain("If asked to block, cut off or limit people, say plainly that you won't and what it would stop");
    expect(sys).toContain('A change you draft is not approved yet: say what it does once the admin approves it, never "your approved changes"; before approval say "once you apply it" (its button says Apply), or "once you send it" when its button sends it to a team. A budget owner brief is different: the budget owner approves it, never the admin, so never write "once you approve" about the brief or the budget; say what their approval does in its own clause ("if the budget owner approves it, the budget rises to" the new budget).');
    // Fixing only some of the waste: the admin names a change to leave out and Claude redrafts without it.
    expect(sys).toContain("then say the admin can name a change to leave out and you will redraft without it");
    expect(sys).toContain('"slows" not "pacing"');
    // The steps line under an answer gives what a waste fix saves, like the answer and the app.
    const steps = callTool({ demo: initialState("C"), group: "pe", artifacts: [] }, "list_drivers", {}).output.summary;
    expect(steps).toContain("Claude redoing work it used to reuse: fix saves $2,100");
    expect(steps).toContain("14 new engineers starting on the payments refactor: new work");
    expect(steps).not.toContain("$2,300");
    expect(userPrompt("Why are we over budget?", [])).toMatch(/start with explain_overage\.$/);
    // Other agents are unchanged.
    expect(systemPrompt("routing", initialState("C"), "pe")).not.toContain("explain_overage");
  });

  test("routing: chip questions map to the tool that answers them; others get no hint", () => {
    expect(routeHint("What happens if we do nothing?")).toContain("compare_choices");
    expect(routeHint("What if we turned on hard monthly limits for everyone today?")).toContain("compare_choices");
    expect(routeHint("Who is over their monthly limit?")).toContain("people_summary");
    expect(routeHint("Who on the team spends the most?")).toContain("people_summary");
    expect(routeHint("How much are we over, and is the new engineers' spend worth it?")).toContain("explain_overage");
    expect(routeHint("Finance says we'll land at $45,000, so we're fine, right?")).toContain("explain_overage");
    expect(routeHint("What waits on the dev tools team?")).toContain("explain_overage");
    expect(routeHint("Follow up on Vik D.")).toContain("get_user");
    expect(routeHint("Follow up on workstream: Payments Refactor")).toBe("");
    // Typed questions, the Finance ask and a false premise about waste.
    expect(routeHint("how much r we over by??")).toContain("explain_overage");
    expect(routeHint("why r we over budgt??")).toContain("explain_overage");
    expect(routeHint("How much more budget do we need from Finance?")).toContain("explain_overage");
    expect(routeHint("Why are the new engineers wasting so much money?")).toContain("explain_overage");
    // A definition goes to the FAQ alone; a question about our numbers doesn't.
    expect(routeHint("What is fixable waste?")).toBe("Hint from the app: start with lookup_faq.");
    expect(routeHint("What is a budget owner brief?")).toBe("Hint from the app: start with lookup_faq.");
    expect(routeHint("What's left?")).toContain("explain_overage");
    // Once nothing is left, explain_overage carries what happens next, as the Offline answer says it.
    expect(routeHint("What happens next?")).toContain("explain_overage");
    expect(routeHint("this is useless, just give me the number")).toBe("");
  });

  test("explain_overage after the fixes: what is left, with what the fix saves, and the fixed items apart", () => {
    const d = run(afterFixes("C"), "explain_overage");
    // The cache fix sent to its owner counts as saved: only the new work is left.
    expect(d).toMatchObject({ lands_at: 46_100, budget: 40_000, over_by: 6_100 });
    // The new engineers are given by what it takes to fund them, the card's and brief's $6,100, never the $6,200 they add from today.
    expect(d.open_causes.map((c: { fix_saves_by_month_end?: number; budget_needed_to_fund_them?: number }) => c.fix_saves_by_month_end ?? c.budget_needed_to_fund_them)).toEqual([6_100]);
    expect(d.who_does_what.to_fund.total).toBe(6_100);
    expect(JSON.stringify(d)).not.toMatch(/6,?200(?!\d)/);
    for (const demo of [initialState("C"), afterFixes("C")]) expect(JSON.stringify(run(demo, "list_drivers"))).not.toMatch(/6,?200(?!\d)/);
    expect(d.already_fixed).toHaveLength(3);
    expect(JSON.stringify(d)).not.toMatch(/2,?300(?!\d)/);
    expect(d.how_to_answer).toMatch(/Never say how many causes/);
    // The Finance ask is the brief's request, not a cause's figure.
    // "Why is the ask $6,100?": the gap once every fix is in, and who approves it (round 35).
    expect(d.budget_owner_request).toEqual({ short_by: 6_100, the_brief_asks_for: 6_100, new_budget: 46_100, what_it_covers: "It covers $6,100 of new work.",
      why_this_amount: "What is still over budget once every fix is in: the forecast after every fix ($46,100) minus the budget ($40,000).", approved_by: "the budget owner, not you",
      how_it_reaches_them: "The admin sends it: the brief has a Copy text button. This page doesn't name the budget owner.",
      is_not: "what the new engineers cost: that is new_engineers.their_forecast_this_month. Never say they cost this amount." });
    // Round 40: "the fix saves $4,600 because $60 of that is already spent". The gap to the Agents tab row, in two parts.
    const helper = run(initialState("C"), "list_agents").agents.find((x: { source: string }) => /helper tasks/.test(x.source));
    expect(helper.why_it_saves_less).toBe("$100 was spent before today and the fix can't recover $200 from today to month end, so it saves $4,600 of $4,900.");
    // "How much of the $56,900 is the new engineers?": the split the Users tab shows.
    // Round 38: only for questions about them; "Why this amount?" stays with the ask.
    expect(run(initialState("C"), "explain_overage").new_engineers).toEqual({ only_when_asked_about_them: true, count: 14, their_forecast_this_month: 6_500, everyone_else: 50_400,
      where_it_shows: "the Users tab's New rows; their agent runs ($3,300, in the Agents tab) are part of it",
      how_the_ask_is_their_work: "Without the new engineers' $6,500, the forecast after every fix would be $39,600, within the $40,000 budget, so what is still over is part of their work." });
    expect(run(initialState("A"), "explain_overage").new_engineers).toBeUndefined();
    // After declining the reuse fix, the Fund card asks $8,200: the answer gives that figure and its split, as the card's note does.
    const declined = run({ ...initialState("C"), declined: ["a-cache"] }, "explain_overage").open_causes.find((c: { kind: string }) => c.kind === "new work");
    expect(declined).toMatchObject({ budget_needed_to_fund_them: 6_100, the_ask_on_its_card: 8_200, of_the_ask_waste_you_declined_to_fix: 2_100 });
    expect(run(initialState("C"), "explain_overage").budget_owner_request.what_it_covers).toBe("It covers $6,100 of new work."); // the waste still to fix is not in the request (round 42)
    expect(run(initialState("C"), "explain_overage").open_waste_total).toBe(10_800);
    expect(run(initialState("A"), "explain_overage").who_does_what).toEqual({
      // By the names the cards use, never "subagents" or "cache hit rate".
      you_apply_on_approval: { items: expect.arrayContaining(["Background helper tasks on the most expensive model", "Jira link stuck retrying"]), total: 8_700 },
      with_an_owner: { items: ["Claude redoing work it used to reuse (not sent yet; it goes to the dev tools team)"], total: 2_100 }, to_fund: { items: [], total: 0 },
    });
    // Scenario A after the fixes: nothing is left.
    expect(run(afterFixes("A"), "explain_overage").open_causes).toHaveLength(0);
  });

  test("compare_choices: doing nothing keeps slowing on, with who is slowed as the Users tab says it; cut-offs only for hard limits", () => {
    const d = run(initialState("C"), "compare_choices");
    // Doing nothing: 18 go over their limit (9 new engineers, protected), runs stay slowed, nobody cut off.
    expect(d.doing_nothing).toMatchObject({ lands_at: 56_900, fixable_waste_still_running: 10_800, people_over_their_monthly_limit: 18, of_them_new_engineers: 9, share_of_runs_slowed_each_day_pct: 12 });
    // "70 slowed, including 9 who go over their limit": never the 18 over their limit as the ones slowed.
    expect(d.doing_nothing.people_slowed).toBe(70);
    expect(d.doing_nothing.who_is_slowed).toBe("The 70 slowed include 9 of the 18 over their limit; the 9 new engineers over their limit are not slowed, because the workstream they are on is producing results.");
    expect(JSON.stringify(d)).not.toMatch(/\bpacing\b/i);
    expect(JSON.stringify(d.doing_nothing)).not.toMatch(/cut_off_this_month|11,?200/);
    expect(d.hard_limits_for_everyone).toMatchObject({ people_cut_off_this_month: 18, work_at_risk: 3_500 });
    expect(d.fixing_the_waste.lands_at_after_all_fixes).toBe(46_100);
    // Round 35: after the reuse fix was sent and the helper-task fix undone, "the fix to make instead" is the open one.
    const sentReuse = { ...initialState("C"), appliedFixes: ["a-connector", "a-cache"], handedOff: ["a-cache"] };
    expect(run(sentReuse, "compare_choices").fixing_the_waste.open_fixes).toEqual([{ fix: "Background helper tasks on the most expensive model", saves: 4_600 }]);
    // Nothing left to do: what happens next comes from the recap, as Offline.
    const done = run({ ...afterFixes("C"), budgetRevisions: { pe: 46_100 } }, "explain_overage");
    expect(done.what_happens_next).toMatch(/^The reuse fix is with the dev tools team, and nothing else needs you this month\./);
    expect(run(initialState("C"), "explain_overage").what_happens_next).toBeUndefined();
  });

  test("explain_overage: why it is over, its parts adding up to over_by, said as the Offline answer says it", () => {
    // Round 41: "Why are we over budget?" named only the new engineers' $6,100 of the $16,900 over.
    const d = run(initialState("C"), "explain_overage");
    expect(d.over_by).toBe(16_900);
    expect(d.why_over).toBe("It comes from $10,800 of fixable waste and new work that is producing results: 14 new engineers starting on the payments refactor ($6,100 once all the waste is fixed).");
    expect(offlinePlan({ agent: "chat", prompt: "Why are we over budget?", demo: initialState("C"), group: "pe", pinned: [] }).text).toContain(d.why_over);
    expect(d.how_to_answer).toContain("When asked why it is over, follow with why_over as it is worded");
    // A declined fix is its own part: $8,700 + $2,100 + $6,100 = $16,900.
    expect(run({ ...initialState("C"), declined: ["a-cache"] }, "explain_overage").why_over).toMatch(/\$8,700 of fixable waste, \$2,100 of waste you declined to fix and new work.*\(\$6,100 once all the waste is fixed\)/);
    // Not over: nothing to explain.
    expect(run({ ...afterFixes("C"), budgetRevisions: { pe: 46_100 } }, "explain_overage").why_over).toBeUndefined();
  });

  test("get_user carries its answer note only in the shaped architecture", () => {
    const user = () => callTool({ demo: initialState("C"), group: "pe", artifacts: [] }, "get_user", { user: "Vik D." }).output.data as { how_to_answer?: string };
    base();
    expect(user().how_to_answer).toBeUndefined();
    shaped();
    expect(user().how_to_answer).toMatch(/their workstream/);
    expect((user() as { why_slowed_or_not?: string }).why_slowed_or_not).toBe("Claude doesn't slow them because their workstream, Payments Refactor, is producing results (31 pull requests merged, 212 tests newly passing), and work producing results is slowed last.");
  });

  test("people_summary gives counts and points to the Users tab for names", () => {
    const d = run(initialState("C"), "people_summary");
    expect(d.over_monthly_limit_this_month).toBe(18);
    expect(d.names_and_ranking).toMatch(/Users tab/);
    // The 9 new engineers over their limit aren't slowed; the 70 slowed include the other 9.
    expect(d.of_them_new_engineers).toBe(9);
    expect(d.under_pacing).toMatchObject({ people_slowed_or_held: 70, of_them_over_their_limit: 9, new_engineers_slowed: 0 });
    expect(d.of_them_new_engineers_already_over_today).toBe(9);
    expect(d.about_the_new_engineers).toBe("9 of the 18 over their limit are new engineers. The results so far belong to all 14 new engineers starting on the payments refactor together, not only those over their limit: 31 pull requests merged, 212 tests newly passing. Too early to tell if the code lasts. Confidence that this spend is paying off: Medium.");
    expect(d.under_pacing.how_the_groups_overlap).toBe("The 70 slowed include 9 of the 18 over their limit; the 9 new engineers over their limit are not slowed, because the workstream they are on is producing results.");
    expect(JSON.stringify(d)).not.toMatch(/\b[A-Z][a-z]+ [A-Z]\./);
  });
});

describe("next_step: the page's next step, named, so a \"what now?\" answer agrees with the page", () => {
  const step = (demo: DemoState, group: "pe" | "all" = "pe") => callTool({ demo, group, artifacts: [] }, "explain_overage", {}).output.data as { next_step: { step: string; saves?: number; asks_for?: number } };
  test("at the start: fix the waste, every open fix named, with what fixing it saves", () => {
    const n = step(initialState("C")).next_step;
    expect(n.step).toBe("Fix the waste: move background helper tasks to Sonnet, send the reuse fix to the dev tools team and stop the Jira link retrying after 3 failures.");
    expect(n.saves).toBe(10_800);
  });
  test("after the fixes: ask the budget owner, for what the brief asks", () => {
    const n = step(afterFixes("C")).next_step;
    expect(n.step).toBe("Ask the budget owner for $6,100 with the budget owner brief, to fund the 14 new engineers starting on the payments refactor.");
    expect(n.asks_for).toBe(6_100);
  });
  test("once the budget owner approved: nothing else, and the fix with its owner stays named", () => {
    expect(step({ ...afterFixes("C"), budgetRevisions: { pe: 46_100 } }).next_step.step).toBe("Nothing else needs you this month: the reuse fix is with the dev tools team.");
  });
  test("a declined fix is not a step", () => {
    const n = step({ ...initialState("C"), declined: ["a-connector"] }).next_step;
    expect(n.step).not.toMatch(/Jira/);
    expect(n.saves).toBe(6_700);
  });
  test("all teams: starts with the team that has the step", () => {
    expect(step(initialState("C"), "all").next_step.step).toMatch(/^Start with Platform Engineering and fix the waste: /);
  });
  test("\"what now?\" questions start with explain_overage; a term's meaning still goes to the FAQ", () => {
    for (const q of ["What should I do?", "What now?", "Where do I start?", "Where does this leave me?", "Is there anything left for me to do?"]) expect(routeHint(q)).toContain("explain_overage");
    expect(routeHint("What is fixable waste?")).toContain("lookup_faq");
  });
});
