// Orchestrates one agent run: picks a backend, streams tool steps as they happen, checks grounding,
// then emits the text and the drafted artifacts. Falls back to recorded replay on error, timeout or cap.
import { runApi } from "./backends/api";
import { runClaudeCode } from "./backends/claudeCode";
import { findRecording } from "./backends/replay";
import { freshSummary } from "./offline";
import { offlineGuide, offlinePlan } from "./offline";
import type { BackendResult, BackendRun, ToolCallRecord } from "./backends/types";
import { forecast, GROUP_IDS, GROUPS, type DemoState, type GroupSelection } from "@/engine";
import { ground, isTooLong, jargonIn, MAX_SENTENCES, MAX_WORDS, plainWords, polish, trimToLimit } from "./grounding";
import { pickModel } from "./models";
import { systemPrompt, userPrompt } from "./prompts";
import { callTool, TOOLS, type ToolContext } from "./tools";
import type { AgentEvent, AgentRequest, Backend } from "./types";

export const MAX_TOOL_STEPS = 8;
const TIMEOUT_MS: Record<Backend, number> = { "claude-code": 90_000, api: 30_000, replay: 0 };
const REPLAY_STEP_MS = 400;

/** claude-code locally (no API tokens), api in production. AGENT_BACKEND overrides. */
export function defaultBackend(): Backend {
  const env = process.env.AGENT_BACKEND as Backend | undefined;
  if (env === "claude-code" || env === "api" || env === "replay") return env;
  if (process.env.NODE_ENV === "production") return process.env.ANTHROPIC_API_KEY ? "api" : "replay";
  return "claude-code";
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Minimal async queue so tool handlers can push events while the backend runs. */
class Channel<T> {
  private items: T[] = [];
  private wake: (() => void) | null = null;
  private closed = false;
  push(x: T) { this.items.push(x); this.wake?.(); }
  close() { this.closed = true; this.wake?.(); }
  async *drain(): AsyncGenerator<T> {
    while (true) {
      while (this.items.length) yield this.items.shift()!;
      if (this.closed) return;
      await new Promise<void>((r) => (this.wake = r));
      this.wake = null;
    }
  }
}

export interface RunOutcome {
  calls: ToolCallRecord[];
  text: string;
  model: string;
  backend: Backend;
  /** The answer as shown to the user (after plain-word and dash clean-up). */
  shown?: string;
  /** The model the response says served it (evals check it matches). */
  servedModel?: string;
  /** True when the first answer failed a check and the retry's answer was used. */
  retried?: boolean;
}

export async function* runAgent(
  req: AgentRequest,
  opts: { backend?: Backend; onDone?: (o: RunOutcome, e: Extract<AgentEvent, { type: "done" }>) => void; signal?: AbortSignal } = {},
): AsyncGenerator<AgentEvent> {
  const started = Date.now();
  // The default view has no workstreams: funding growth means the budget owner brief, never a budget move or a planned-work approval.
  if (req.agent === "funding" && req.advanced === false && req.driverId) req = { ...req, driverId: undefined, prompt: "Draft the budget owner brief." };
  const backend: Backend = req.offline ? "replay" : opts.backend ?? defaultBackend();
  const model = pickModel(req.agent, req.prompt, req.escalate, req.model);
  const system = systemPrompt(req.agent, req.demo, req.group);
  const user = userPrompt(req.prompt, req.pinned, req.previous);

  if (backend !== "replay") {
    const live = yield* liveRun(req, backend, model, system, user, started, opts.onDone, opts.signal);
    // Nobody is listening any more (the browser dropped an early run): stop rather than replay.
    if (live.ok || opts.signal?.aborted) return;
    // Logged, so a fallback shows why it happened (round 40: two typed questions replayed after ~15 minutes, unlogged).
    console.log(JSON.stringify({ evt: "agent_fallback", agent: req.agent, backend, reason: live.reason, latencyMs: Date.now() - started }));
    yield* replay(req, live.reason, started);
    return;
  }
  yield* replay(req, req.offline ? "Offline demo" : "no Claude connection on the server", started);
}

async function* liveRun(
  req: AgentRequest, backend: Backend, model: string, system: string, user: string, started: number,
  onDone?: (o: RunOutcome, e: Extract<AgentEvent, { type: "done" }>) => void,
  cancel?: AbortSignal,
): AsyncGenerator<AgentEvent, { ok: true } | { ok: false; reason: string }> {
  yield { type: "start", backend, model, agent: req.agent };
  const channel = new Channel<AgentEvent>();
  const calls: ToolCallRecord[] = [];
  let quietSteps = false;
  let retried = false;

  const attempt = async (u: string): Promise<{ result: BackendResult; ctx: ToolContext }> => {
    const ctx: ToolContext = { demo: req.demo, group: req.group, artifacts: [], advanced: req.advanced };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS[backend]);
    const stop = () => controller.abort();
    if (cancel?.aborted) stop();
    cancel?.addEventListener("abort", stop);
    let steps = 0;
    const run: BackendRun = {
      agent: req.agent, model, system, user: u, ctx, signal: controller.signal, maxToolSteps: MAX_TOOL_STEPS,
      invoke: (name, input) => {
        // A run given up on can still call tools while its process winds down: nothing it does reaches the admin.
        if (controller.signal.aborted) return { text: JSON.stringify({ error: "Stopped." }), isError: true };
        if (++steps > MAX_TOOL_STEPS) return { text: JSON.stringify({ error: "Step limit reached. Answer now with what you have." }), isError: true };
        const r = callTool(ctx, name, input);
        calls.push({ tool: name, input, result: r.output.data });
        const def = TOOLS.find((t) => t.name === name);
        if (!quietSteps && def) channel.push({ type: "step", phase: def.phase, tool: name, summary: r.output.summary });
        return { text: r.text, isError: r.isError };
      },
    };
    // The timeout ends the wait itself, not only the backend: the Claude Code process took up to 15 minutes to stop
    // after an abort (rounds 40 and 42: "Timed out" logged at 936s), and the admin waited all that time for the replay.
    const gaveUp = new Promise<never>((_, reject) => {
      const fail = () => reject(Object.assign(new Error("Timed out"), { name: "AbortError" }));
      if (controller.signal.aborted) fail();
      else controller.signal.addEventListener("abort", fail, { once: true });
    });
    const running = backend === "api" ? runApi(run) : runClaudeCode(run);
    running.catch(() => {}); // its own failure after the timeout is no longer anyone's concern
    try {
      const result = await Promise.race([running, gaveUp]);
      return { result, ctx };
    } finally {
      clearTimeout(timer);
      cancel?.removeEventListener("abort", stop);
    }
  };

  // Run the backend while streaming its tool steps.
  let outcome: { result: BackendResult; ctx: ToolContext } | null = null;
  let failure = "";
  const work = attempt(user)
    .then((o) => (outcome = o))
    .catch((e) => (failure = e?.name === "AbortError" || /abort/i.test(String(e)) ? "Timed out" : String(e?.message ?? e)))
    .finally(() => channel.close());
  for await (const ev of channel.drain()) yield ev;
  await work;
  if (!outcome) return { ok: false, reason: `Live run failed (${failure}), showing recorded replay` };

  let { result, ctx } = outcome as { result: BackendResult; ctx: ToolContext };
  // Figures the admin typed or the UI pinned may be quoted back ("$56,900, not $45,000"); the judge and the
  // forbidden checks guard against stating them as fact.
  const asked = [req.prompt, ...req.pinned];
  let g = req.agent === "guide" ? { ok: true as const, unmatched: [] as string[] } : ground(result.text, [...calls.map((c) => c.result), ...asked]);
  if (!g.ok || jargonIn(result.text, req.agent === "guide").length > 0 || (req.agent !== "guide" && isTooLong(result.text))) {
    // One retry with a correction. Steps already shown are not repeated.
    const problems = [
      !g.ok && `it stated figures that no tool returned (${g.unmatched.join(", ")}); state only figures the tools return`,
      jargonIn(result.text, req.agent === "guide").length > 0 && `it used jargon (${jargonIn(result.text, req.agent === "guide").join(", ")}); use plain everyday words`,
      isTooLong(result.text) && `it was too long; answer in at most ${MAX_SENTENCES} short sentences and ${MAX_WORDS} words, outcome first, without repeating the card`,
    ].filter(Boolean);
    quietSteps = true;
    const firstCalls = calls.splice(0);
    const first = { result, ctx, g };
    retried = true;
    try {
      const again = await attempt(`${user}\n\nCorrection: your previous answer had problems: ${problems.join("; ")}. Call the tools again and answer correctly.`);
      result = { ...again.result, costUsd: result.costUsd + again.result.costUsd, inputTokens: result.inputTokens + again.result.inputTokens, outputTokens: result.outputTokens + again.result.outputTokens, cacheReadTokens: result.cacheReadTokens + again.result.cacheReadTokens };
      ctx = again.ctx;
      g = ground(result.text, [...calls.map((c) => c.result), ...asked]);
    } catch {
      /* keep the first answer if it was grounded */
    }
    if (!g.ok && first.g.ok) {
      retried = false;
      // The retry broke grounding; the first answer was only long. Use it, trimmed.
      result = { ...result, text: first.result.text };
      ctx = first.ctx;
      calls.splice(0, calls.length, ...firstCalls);
      g = first.g;
    }
    if (!g.ok) return { ok: false, reason: `Grounding check failed (${g.unmatched.join(", ")}), showing recorded replay` };
    if (isTooLong(result.text)) result = { ...result, text: trimToLimit(result.text) };
  }
  // Name the scope in the all-teams view, then keep the answer within the length limit with the added words.
  result = { ...result, text: scoped(req, result.text) };
  if (req.agent !== "guide" && isTooLong(result.text)) result = { ...result, text: trimToLimit(result.text) };

  const shown = polish(plainWords(result.text.trim(), req.agent === "guide"));
  yield { type: "text", text: shown };
  for (const a of ctx.artifacts) yield { type: "artifact", artifact: a };
  const done = {
    type: "done" as const, costUsd: result.costUsd, inputTokens: result.inputTokens, outputTokens: result.outputTokens,
    cacheReadTokens: result.cacheReadTokens, latencyMs: Date.now() - started, grounded: true, steps: calls.length,
  };
  onDone?.({ calls, text: result.text, shown, model, backend, servedModel: result.servedModel, retried }, done);
  yield done;
  return { ok: true };
}

async function* replay(req: AgentRequest, reason: string, started: number): AsyncGenerator<AgentEvent> {
  // Questions never replay a recording meant for another question: answer from the engine, the FAQ or the guide.
  if (req.agent === "chat" || req.agent === "guide") {
    yield { type: "start", backend: "replay", model: "offline", agent: req.agent, replayReason: reason };
    const ctx: ToolContext = { demo: req.demo, group: req.group, artifacts: [], advanced: req.advanced };
    const planned = req.agent === "guide" ? { calls: [], text: offlineGuide(req.prompt) } : offlinePlan(req);
    for (const c of planned.calls) {
      await sleep(REPLAY_STEP_MS / 2);
      const r = callTool(ctx, c.tool, c.input);
      const def = TOOLS.find((t) => t.name === c.tool);
      if (def) yield { type: "step", phase: def.phase, tool: c.tool, summary: r.output.summary };
    }
    yield { type: "text", text: scoped(req, polish(planned.text)) };
    for (const a of ctx.artifacts) yield { type: "artifact", artifact: a };
    yield { type: "done", costUsd: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, latencyMs: Date.now() - started, grounded: true, steps: planned.calls.length };
    return;
  }
  const rec = await findRecording(req.agent, req.demo.scenarioId, req.driverId);
  yield { type: "start", backend: "replay", model: rec?.model ?? "recorded", agent: req.agent, replayReason: reason };
  if (!rec) {
    yield { type: "error", message: "No recording for this agent and scenario yet. Run npm run record, or turn Offline demo off." };
    return;
  }
  const ctx: ToolContext = { demo: req.demo, group: req.group, artifacts: [], advanced: req.advanced };
  const results: unknown[] = [];
  for (const c of rec.calls) {
    await sleep(REPLAY_STEP_MS);
    const r = callTool(ctx, c.tool, stillOpen(req.demo, c));
    results.push(r.output.data);
    const def = TOOLS.find((t) => t.name === c.tool);
    if (def) yield { type: "step", phase: def.phase, tool: c.tool, summary: r.output.summary };
  }
  await sleep(REPLAY_STEP_MS);
  // Recorded prose is shown only while its figures still match the current engine state.
  const grounded = ground(rec.text, results).ok;
  // The draft is what the admin acts on; a message preview to its owner rides along with it.
  const art = ctx.artifacts.filter((a) => (a as { kind?: string }).kind !== "handoff").at(-1) as { kind: string } | undefined;
  const fresh = art ? freshSummary(req.demo, art.kind, art) : "State has changed since this run was recorded, so only the engine's fresh results are shown above.";
  yield { type: "text", text: scoped(req, polish(grounded ? rec.text : fresh)) };
  for (const a of ctx.artifacts) yield { type: "artifact", artifact: a };
  yield { type: "done", costUsd: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, latencyMs: Date.now() - started, grounded, steps: rec.calls.length };
}

/** A recorded what-if names the fixes that were open when it was recorded. Leave out any the admin has since declined,
 *  so the "Checked the result" step shows the same forecast as the draft. */
export function stillOpen(s: DemoState, c: { tool: string; input: unknown }): unknown {
  const input = c.input as { apply_fixes?: string[] } | undefined;
  const declined = s.declined ?? [];
  if (c.tool !== "simulate_policy" || !input?.apply_fixes || !declined.length) return c.input;
  return { ...input, apply_fixes: input.apply_fixes.filter((id) => !declined.includes(id)) };
}

/**
 * In the all-teams view, a figure for one team can be read as the total. When only one team is over budget, the first
 * time an answer names it, say so: "Platform Engineering, the team over budget, is forecast at …".
 */
export function scoped(req: { demo: DemoState; group: GroupSelection }, text: string): string {
  if (req.group !== "all") return text;
  const over = GROUP_IDS.filter((g) => { const f = forecast(req.demo, g); return f.p50 > f.pool; });
  if (over.length !== 1) return text;
  const name = GROUPS[over[0]].name;
  return text.replace(new RegExp(`\\b${name.replace(/[&]/g, "\\$&")} is (now )?forecast`), `${name}, the team over budget, is $1forecast`);
}
