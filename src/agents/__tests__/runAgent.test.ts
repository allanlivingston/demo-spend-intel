// The live run's timeout: when Claude doesn't answer in time, the admin gets the replay at the timeout, not whenever
// the Claude Code process finally stops (rounds 40 and 42: "Timed out" logged after 936 seconds).
import { afterEach, expect, test, vi } from "vitest";
import { inDefaultView } from "@/__tests__/helpers";
import { initialState } from "@/engine";
import type { AgentEvent } from "@/agents/types";

// A Claude Code run that ignores its abort and never ends.
vi.mock("@/agents/backends/claudeCode", () => ({ runClaudeCode: () => new Promise(() => {}) }));
const { runAgent } = await import("@/agents/runAgent");

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

test("a live run that never answers falls back to the replay at 90 seconds", async () => {
  inDefaultView();
  vi.useFakeTimers();
  vi.spyOn(console, "log").mockImplementation(() => {});
  const events: AgentEvent[] = [];
  let finished = false;
  const run = (async () => {
    for await (const e of runAgent({ agent: "chat", prompt: "Why are we over budget?", demo: initialState("C"), group: "pe", pinned: [] }, { backend: "claude-code" })) events.push(e);
    finished = true;
  })();
  await vi.advanceTimersByTimeAsync(89_000);
  expect(events.some((e) => e.type === "text")).toBe(false);
  await vi.advanceTimersByTimeAsync(1_000 + 10_000);
  await run;
  expect(finished).toBe(true);
  const replayStart = events.find((e) => e.type === "start" && e.backend === "replay");
  expect(replayStart && "replayReason" in replayStart && replayStart.replayReason).toMatch(/Timed out/);
  expect(events.at(-1)?.type).toBe("done");
});
