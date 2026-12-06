// Two runs at once on one server, one per view, must never read each other's view.
import { afterAll, describe, expect, it, test } from "vitest";
import { initialState, isAdvanced, setAdvancedView } from "@/engine";
import { inView } from "../viewScope";
import { callTool, toolsFor } from "../tools";
import { runAgent, scoped } from "../runAgent";
import type { AgentRequest } from "../types";

const tick = () => new Promise((r) => setTimeout(r, 5));
afterAll(() => setAdvancedView(true));

describe("view per request", () => {
  it("keeps each request's view across awaits while another request runs", async () => {
    setAdvancedView(true);
    const seen: Record<string, boolean[]> = { a: [], d: [] };
    const run = (key: "a" | "d", adv: boolean) =>
      inView(adv, async () => {
        for (let i = 0; i < 5; i++) { seen[key].push(isAdvanced()); await tick(); }
      });
    await Promise.all([run("a", true), run("d", false)]);
    expect(seen.a.every(Boolean)).toBe(true);
    expect(seen.d.some(Boolean)).toBe(false);
  });

  it("gives each view its own tools and drivers", () => {
    const demo = initialState("C");
    const advTools = inView(true, () => toolsFor("funding").map((t) => t.name));
    const defTools = inView(false, () => toolsFor("funding").map((t) => t.name));
    expect(advTools.length).toBeGreaterThan(defTools.length);
    const ids = (advanced: boolean) => {
      const r = callTool({ demo, group: "pe", artifacts: [], advanced }, "list_drivers", {});
      return JSON.stringify(r.output.data).includes("b-soc2") || JSON.stringify(r.output.data).includes("SOC 2");
    };
    // The tool's own context wins, whatever view the caller is in.
    expect(inView(false, () => ids(true))).toBe(true);
    expect(inView(true, () => ids(false))).toBe(false);
  });

  it("streams two offline runs at once with different views", async () => {
    const base = { agent: "chat", prompt: "Why are we over budget?", demo: initialState("C"), group: "pe", pinned: [], offline: true } as AgentRequest;
    const collect = (advanced: boolean) =>
      inView(advanced, async () => {
        const out: string[] = [];
        for await (const e of runAgent({ ...base, advanced })) if (e.type === "step" || e.type === "text") out.push(JSON.stringify(e));
        return out.join("\n");
      });
    const [adv, def] = await Promise.all([collect(true), collect(false)]);
    const alone = { adv: await collect(true), def: await collect(false) };
    expect(adv).toBe(alone.adv);
    expect(def).toBe(alone.def);
    expect(adv).not.toBe(def);
  });
});

test("in the all-teams view, the one team over budget is named as such", () => {
  const demo = initialState("C");
  expect(scoped({ demo, group: "all" }, "Platform Engineering is now forecast at $48,200.")).toBe("Platform Engineering, the team over budget, is now forecast at $48,200.");
  expect(scoped({ demo, group: "pe" }, "Platform Engineering is forecast at $48,200.")).toBe("Platform Engineering is forecast at $48,200.");
});
