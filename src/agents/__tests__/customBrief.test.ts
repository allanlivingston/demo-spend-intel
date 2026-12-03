// The admin can name their own amount for the budget owner brief ("ask for $2,000"); without one it asks for the rest.
import { afterAll, beforeAll, expect, test } from "vitest";
import { draftCfoBrief, initialState, setAdvancedView } from "@/engine";
import { callTool } from "../tools";

// The default view: the advanced view adds the planned SOC 2 sprint to the forecast.
beforeAll(() => setAdvancedView(false));
afterAll(() => setAdvancedView(true));

const s = initialState("C");
const fixed = { ...s, appliedFixes: ["a-connector", "a-subagents"], handedOff: ["a-cache"] };

test("a custom amount is the request, and the brief says what it leaves over", () => {
  const b = draftCfoBrief(fixed, "pe", 2_000);
  expect(b.requested).toBe(2_000);
  expect(b.newBudget).toBe(42_000);
  expect(b.full).toBe(6_100);
  expect(b.statusAfter).toBe("Over budget");
  expect(b.done).toContain("the team stays $4,100 over budget once every fix is in");
  expect(b.markdown).toContain("Request +$2,000 for Platform Engineering ($40,000 to $42,000).");
});

test("no amount, or the full amount, is the usual brief", () => {
  expect(draftCfoBrief(fixed, "pe").requested).toBe(6_100);
  expect(draftCfoBrief(fixed, "pe", 6_100)).toEqual(draftCfoBrief(fixed, "pe"));
});

test("the tool takes the amount and gives work at risk with and without it", () => {
  const artifacts: never[] = [];
  const r = callTool({ demo: fixed, group: "pe", artifacts }, "draft_cfo_brief", { amount: 2_000 });
  expect(r.isError).toBe(false);
  const d = r.output.data as Record<string, unknown>;
  expect(d.requested).toBe(2_000);
  expect(d.admins_own_amount).toBe(true);
  expect(d.full_request_would_be).toBe(6_100);
  expect(d.work_at_risk_with_it as number).toBeLessThan(d.work_at_risk_without_it as number);
  expect(artifacts).toHaveLength(1);
});
