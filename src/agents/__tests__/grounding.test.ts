import { describe, expect, test } from "vitest";
import { figuresIn, ground, stripDashes } from "@/agents/grounding";
import { callTool, toolsFor, TOOLS, type ToolContext } from "@/agents/tools";
import { initialState } from "@/engine";
import { inView } from "@/agents/viewScope";

describe("grounding", () => {
  const results = [{ p50: 50_400, recoverable: 4_100, pct: 0.286, evidence: ["9,400 retries since day 14"] }];
  test("accepts figures that tools produced, including display rounding", () => {
    expect(ground("P50 is $50,400, or $50.4k, and 4,100 is recoverable. 28.6% over. 9,400 retries.", results).ok).toBe(true);
  });
  test("rejects figures no tool produced, with or without a $ sign", () => {
    expect(ground("This saves $5,000.", results).unmatched).toEqual(["$5,000"]);
    expect(ground("It recovers 4,700 this month.", results).unmatched).toEqual(["4,700"]);
    expect(ground("About 35% over.", results).ok).toBe(false);
  });
  test("ignores small counts like days", () => {
    expect(figuresIn("since day 14, 3 failures").length).toBe(0);
  });
  test("strips em and en dashes", () => expect(stripDashes("a — b–c")).toBe("a, b, c"));
});

describe("tools", () => {
  const ctx = (): ToolContext => ({ demo: initialState("A"), group: "pe", artifacts: [] });
  test("every tool validates input and returns data from the engine", () => {
    const c = ctx();
    expect(callTool(c, "get_forecast", {}).isError).toBe(false);
    expect(callTool(c, "draft_policy_diff", {}).isError).toBe(false);
    expect(c.artifacts[0].kind).toBe("policy_diff");
    expect(callTool(c, "draft_override", {}).isError).toBe(true); // driver_id required
    expect(callTool(c, "nope", {}).isError).toBe(true);
  });
  test("simulate_policy never mutates state", () => {
    const c = ctx();
    const before = JSON.stringify(c.demo);
    callTool(c, "simulate_policy", { apply_fixes: ["a-connector"] });
    expect(JSON.stringify(c.demo)).toBe(before);
  });
  test("a what-if that doesn't move the forecast says it once; one that does gives before and after", () => inView(false, () => {
    const fixed = { ...initialState("C"), appliedFixes: ["a-connector", "a-subagents", "a-cache"], handedOff: ["a-cache"] };
    const simulate = (demo: typeof fixed, input: object) => callTool({ demo, group: "pe", artifacts: [] }, "simulate_policy", input).output.summary;
    expect(simulate(fixed, { group: "pe", new_budget: 46_100 })).toBe("With a $46,100 budget: forecast $46,100 (on budget)");
    expect(simulate(fixed, { group: "pe" })).toBe("Forecast stays $46,100 (over budget)");
    expect(simulate(initialState("C"), { group: "pe", apply_fixes: ["a-subagents"] })).toMatch(/^If the fix goes in: forecast \$[\d,]+ instead of \$56,900 \(over budget\)$/);
    // Fund first: the what-if says what it tried, so it never reads as done.
    expect(simulate(initialState("C"), { group: "pe", apply_fixes: ["a-connector", "a-subagents", "a-cache"], new_budget: 46_100 })).toBe("If the fixes go in and the budget is $46,100: forecast $46,100 instead of $56,900 (on budget)");
  }));
  test("the evidence step names confidence and the share slowed, no cut-off day or at-risk figure", () => {
    const ev = TOOLS.find((t) => t.name === "get_evidence")!;
    expect(ev.run({ demo: initialState("C"), group: "pe", artifacts: [] }, { group: "pe" }).summary).toMatch(/^(High|Medium|Low) confidence; about \d+% of runs slowed each day$/);
  });
  test("tool outputs never include member IDs", () => {
    const c: ToolContext = { demo: initialState("B"), group: "pe", artifacts: [] };
    for (const t of TOOLS) {
      const args = t.name === "draft_override" ? { driver_id: "b-soc2" } : t.name === "send_to_owner_preview" ? null : {};
      if (args === null) continue;
      expect(callTool(c, t.name, args).text).not.toMatch(/\b(PE|FPA|MKT)-\d{2}\b/);
    }
  });
});

// Live answers can only state what the tools return, so the tools give what the page shows: the cards' names and
// figures, nothing from the advanced view in the default one.
describe("tools give what the page shows", () => {
  const c0 = initialState("C");
  const funded = { ...c0, budgetRevisions: { ...c0.budgetRevisions, pe: 46_100 } };
  const approved = { ...funded, appliedFixes: ["a-connector", "a-subagents", "a-cache"], handedOff: ["a-cache"] };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = (demo: typeof c0, name: string, input: object = {}, group: "pe" | "all" = "pe"): any => inView(false, () => callTool({ demo, group, artifacts: [], advanced: false }, name, input).output.data);

  test("funded and fixed: the new engineers past their limit are counted as funded, never as nobody over", () => {
    // Round 34: "0 people are over their limit" while the Users tab shows them past $250, "Funded".
    const d = data(approved, "people_summary");
    expect(d.also_over_their_limit_but_funded).toBeGreaterThan(0);
    expect(d.how_to_answer).toMatch(/never say nobody is over their limit/);
  });

  test("the drafted changes give the card's forecast: a fix sent to its owner counts as saved", () => {
    // Funded first, then Fix all: the card says $56,900 to $46,100, On budget, and so does the tool.
    const d = data(funded, "draft_policy_diff");
    expect(d).toMatchObject({ p50_before: 56_900, p50_after: 46_100, status_after: "On budget" });
    expect(d.note).toMatch(/dev tools team gets the code fix/);
    expect(JSON.stringify(d)).not.toMatch(/admin_changes|48,?200/);
  });

  test("causes go by their cards' names and evidence, never the internal ones", () => {
    // Ids ("a-subagents") are what Claude drafts with; they never reach the page.
    const text = JSON.stringify([data(c0, "list_drivers"), data(c0, "explain_overage"), data(c0, "people_summary"), data(c0, "get_user", { user: "Vik D." })]).replace(/"id":"[^"]*"/g, "");
    expect(text).toContain("Jira link stuck retrying");
    expect(text).toContain("the Jira login is being refused");
    expect(text).not.toMatch(/create_issue|401|subagent|ramping|cache hit rate|MCP/i);
  });

  test("no workstream targets or work-at-risk figure where the page doesn't show them", () => {
    expect(inView(false, () => toolsFor("chat").map((t) => t.name))).not.toContain("get_workstream");
    expect(inView(true, () => toolsFor("chat").map((t) => t.name))).toContain("get_workstream");
    expect(JSON.stringify(data(approved, "draft_cfo_brief", {}))).not.toMatch(/risk/);
    expect(inView(false, () => toolsFor("connector").map((t) => t.name))).not.toContain("send_to_owner_preview");
  });

  test("after approval, the budget before the raise and the raise come from the tools", () => {
    const f = data(approved, "get_forecast");
    expect(f).toMatchObject({ pool: 46_100, budget_before_increase: 40_000, approved_increase: 6_100 });
    expect(data(approved, "explain_overage")).toMatchObject({ budget: 46_100, budget_before_increase: 40_000, approved_increase: 6_100 });
    expect(ground("The budget owner approved $6,100, so the budget went from $40,000 to $46,100.", [f]).ok).toBe(true);
    expect(data(c0, "get_forecast").approved_increase).toBeUndefined();
  });

  test("a fix sent to its owner is named as sent, as its card says, not as applied", () => {
    expect(data(approved, "explain_overage").already_fixed).toEqual(expect.arrayContaining(["Claude redoing work it used to reuse (sent to the dev tools team)", "Jira link stuck retrying"]));
    expect(data(approved, "list_drivers").drivers.find((x: { id: string }) => x.id === "a-cache").sent_to).toBe("dev tools team");
  });

  test("spent so far is the month's figure less what is left, as the Agents tab has it, so tools don't disagree", () => {
    // Round 42: list_drivers said $140 so far while list_agents said $100 ($4,200 less $4,100); Claude called its own answer wrong.
    const jira = data(c0, "list_drivers").drivers.find((x: { id: string }) => x.id === "a-connector");
    expect([jira.sunk_so_far, jira.projected_to_month_end, jira.cost_this_month]).toEqual([100, 4_100, 4_200]);
  });

  test("all teams: counts of their own, under the name the picker uses", () => {
    const d = data(c0, "people_summary", {}, "all");
    expect(d.team).toBe("All teams");
    expect(d.by_team.map((x: { team: string }) => x.team)).toEqual(["Platform Engineering", "FP&A", "Marketing"]);
    expect(d.people_slowed_or_held).toBe(d.by_team.reduce((n: number, x: { people_slowed_or_held: number }) => n + x.people_slowed_or_held, 0));
    expect(data(approved, "people_summary", {}, "all").people_slowed_or_held).toBe(0);
    expect(JSON.stringify([data(c0, "get_forecast", {}, "all"), data(c0, "explain_overage", {}, "all")])).not.toContain("All Enterprise");
  });
});

describe("plain words", () => {
  test("answers say slows, never pacing; the demo guide may name the design", async () => {
    const { jargonIn, plainWords } = await import("@/agents/grounding");
    expect(jargonIn("Pacing keeps slowing runs.")).toEqual(["pacing"]);
    expect(jargonIn("Why borrow pacing from advertising?", true)).toEqual([]);
    expect(plainWords("with pacing still on")).toBe("with slowing still on");
  });
});

describe("polish", () => {
  test("adds thousands separators to dollar amounts", async () => {
    const { polish } = await import("@/agents/grounding");
    expect(polish("from $50400 to $39600, $538")).toBe("from $50,400 to $39,600, $538");
  });
});

describe("answer length", () => {
  test("flags more than 3 sentences and trims to 3", async () => {
    const { isTooLong, trimToLimit } = await import("@/agents/grounding");
    const long = "One. Two is here. Three, with $4,100. Four.";
    expect(isTooLong(long)).toBe(true);
    expect(trimToLimit(long)).toBe("One. Two is here. Three, with $4,100.");
    expect(isTooLong("Spend lands at $39,600. Review the proposed changes below.")).toBe(false);
  });
});

test("a word starting with m or k after an amount is not a suffix", () => {
  expect(figuresIn("under the $1,500 monthly limit, $200 more, $4.1k total").map((f) => f.value)).toEqual([1500, 200, 4100]);
});

test("the model selector pins one model; Auto routes by task", async () => {
  const { pickModel } = await import("@/agents/models");
  expect(pickModel("chat", "why are we over?", false, "auto")).toBe("claude-haiku-5-5");
  expect(pickModel("routing", "fix it", false, "auto")).toBe("claude-sonnet-5-5");
  expect(pickModel("chat", "why are we over?", false, "opus")).toBe("claude-opus-5-5");
  expect(pickModel("routing", "fix it", false, "haiku")).toBe("claude-haiku-5-5");
});
