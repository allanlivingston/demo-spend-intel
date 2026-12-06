// A typed message carries the last question and answer, so "draft that" knows what "that" is.
import { expect, test } from "vitest";
import { previousTurn } from "../agentClient";
import type { ChatMessage } from "../store";

const done = { agent: "chat" as const, steps: [], status: "done" as const, prompt: "" };

test("the last finished answer and the question before it; threads under a row and running answers are left out", () => {
  const messages: ChatMessage[] = [
    { id: "1", role: "user", text: "Why are we over budget?" },
    { id: "2", role: "assistant", text: "New engineers.", run: done },
    { id: "3", role: "user", text: "What would a $3,000 budget increase do?" },
    { id: "4", role: "assistant", text: "It leaves the team $3,100 over.", run: done },
    { id: "5", role: "user", text: "Ask about the connector", anchor: "a-connector" },
    { id: "6", role: "assistant", text: "It is retrying.", run: done, anchor: "a-connector" },
    { id: "7", role: "assistant", run: { ...done, status: "running" } },
  ];
  expect(previousTurn(messages)).toEqual({ q: "What would a $3,000 budget increase do?", a: "It leaves the team $3,100 over." });
  expect(previousTurn([])).toBeUndefined();
});

test("what the page did after that answer goes with it, so an approval since isn't read as still to come", () => {
  const messages: ChatMessage[] = [
    { id: "1", role: "user", text: "Ask for $6,100" },
    { id: "2", role: "assistant", text: "If the budget owner approves the brief, the budget rises to $46,100.", run: done },
    { id: "3", role: "assistant", text: "Budget raised to $46,100. Platform Engineering is on budget." },
  ];
  expect(previousTurn(messages)?.a).toBe("If the budget owner approves the brief, the budget rises to $46,100. Since then, on this page: Budget raised to $46,100.");
});
