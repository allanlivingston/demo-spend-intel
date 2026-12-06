// Shared by the tests (not a test file itself): the default view, asking Offline replay a question, what a waiting
// draft passes along with it, the chips for a state, and a fresh store.
import { afterAll, beforeAll } from "vitest";
import { initialState, setAdvancedView, type DemoState, type GroupSelection } from "@/engine";
import { offlinePlan } from "@/agents/offline";
import { chipsFor, type ChipInput } from "@/state/chipRules";
import { useStore, type ChatMessage } from "@/state/store";

/** Runs the file's tests in the default view, as reviewers see it (the engine starts in the advanced view). */
export function inDefaultView() {
  beforeAll(() => setAdvancedView(false));
  afterAll(() => setAdvancedView(true));
}

/** Offline replay's answer to a question, on Platform Engineering unless a group is given. */
export const ask = (prompt: string, demo: DemoState = initialState("C"), o: { group?: GroupSelection; pinned?: string[]; previous?: string; offline?: boolean } = {}) =>
  offlinePlan({ agent: "chat", prompt, demo, group: o.group ?? "pe", pinned: o.pinned ?? [], previous: o.previous !== undefined ? { q: o.previous, a: "" } : undefined, ...(o.offline ? { offline: true } : {}) });

/** What the chat passes along with a question while a draft waits: its kind, then the draft itself. */
export const waiting = (art: { kind: string }) => [`Draft waiting: ${art.kind}`, JSON.stringify(art).slice(0, 1_000)];

/** The chips under the message box, on Platform Engineering with the forecast on screen unless told otherwise. */
export const chips = (demo: DemoState, messages: ChatMessage[] = [], more: Partial<ChipInput> = {}) =>
  chipsFor({ demo, group: "pe", messages, auditCount: 0, forecastVisible: true, ...more });

export const st = () => useStore.getState();
/** The store on a fresh "Waste and new work" month. */
export const fresh = () => {
  st().setScenario("C");
  st().reset();
  return st();
};
