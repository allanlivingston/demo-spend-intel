// The chat: the sidebar list never loses a chat and each keeps its place and name; switching team posts the new
// team's cards at the end.
import { expect, test } from "vitest";
import { draftPolicyDiff, initialState } from "@/engine";
import { chatTitle, useStore, type ChatMessage } from "@/state/store";
import { fresh, st } from "@/__tests__/helpers";

const say = (text: string) => useStore.getState().addMessage({ role: "user", text } as Omit<ChatMessage, "id">);
const titles = () => useStore.getState().pastChats.map((c) => c.title);

test("two chats, New chat, then open each: the list keeps both, in the same order", () => {
  const st = useStore.getState();
  st.reset();
  say("first question");
  st.newChat();
  say("second question");
  st.newChat(); // now on an empty new chat, with two saved
  expect(titles()).toEqual(["second question", "first question"]);

  const [second, first] = useStore.getState().pastChats.map((c) => c.id);
  useStore.getState().openPastChat(first);
  expect(titles()).toEqual(["second question", "first question"]);
  expect(useStore.getState().messages.map((m) => m.text)).toEqual(["first question"]);

  // Adding to an open chat updates it in place when switching away.
  say("follow-up");
  useStore.getState().openPastChat(second);
  expect(titles()).toEqual(["second question", "first question"]);
  expect(useStore.getState().pastChats[1].messages.map((m) => m.text)).toEqual(["first question", "follow-up"]);
  expect(useStore.getState().currentChatId).toBe(second);
});

test("a chat keeps the name of its first question after something is applied", () => {
  const art = draftPolicyDiff(initialState("C"), "pe");
  const asked: ChatMessage = { id: "q", role: "user", text: "Tell me about this: Background helper tasks" };
  expect(chatTitle([asked])).toBe("Tell me about this: Background helper tasks");
  expect(chatTitle([asked, { id: "d", role: "assistant", artifact: art, artifactStatus: "applied" }])).toBe("Tell me about this: Background helper tasks");
});

test("switching team after a later message posts the new team's cards at the end, once; before anything is said, nothing", () => {
  const shown = () => st().messages.filter((m) => !m.runOf && !m.dismissed);
  fresh();
  st().setGroup("fpa");
  expect(st().messages.length).toBe(0);
  st().setGroup("pe");
  st().postView("forecast", "Budget raised to $46,100.");
  st().say({ role: "assistant", text: "A later message under the forecast." });
  st().setGroup("fpa");
  expect(shown().at(-1)!.view).toBe("forecast");
  const n = st().messages.length;
  // The newest message is already the live forecast: switching again doesn't add another.
  st().setGroup("mkt");
  expect(st().messages.length).toBe(n);
  st().setGroup("pe");
});
