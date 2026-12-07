# UI craft guide

How to build and change this app's interface: the principles, distilled from review feedback on the demo.

## The admin's jobs

What the admin comes to the app to do. Every screen, chip and answer serves one of these; something that serves none is a candidate to cut.

1. **Answer Finance.** Where the month lands against the budget and why: the forecast, the waste and the new work, in a form to share.
2. **Understand a recommendation.** Why Claude suggests it, its evidence and how sure it is, before acting on it (Ask on a card).
3. **Fix the waste, all or some.** Every fix at once, or only the ones the admin picks (Fix it on one card, or a change left out of a draft).
4. **Adjust a recommendation.** Change it before it goes ahead: a different amount for the brief, a change left out, a card declined with a reason.
5. **Fund the work that's paying off.** Ask the budget owner for what is left once the waste is fixed, with the evidence that the work is producing results.
6. **Not decide the same thing twice** (optional). A rule, so next month's repeat is handled, or asked about first.

Slowing runs is not one of them: the app does it on its own while the admin works through these.

## 1. Look and behave like Claude.ai

- **Pin only what is always needed; the chat keeps the room.** The conversation is the main surface. Pin only information the user needs at every step (here: forecast, budget and the chart, always live, so every change shows its effect in place). Everything else (recommendations, drafts, receipts) appears in Claude's messages. Pinned content shrinks once the chat starts, so each step still fits with its next action visible. This is a demo for Anthropic, not an enterprise suite.
- **Copy Claude.ai's conventions, don't invent new ones:** type sizes, spacing and colors; suggestion chips in one row under the message box, with the model selector beside them; the left nav layout; the collapsible sidebar.
- **Check against the real thing.** When unsure, open Claude.ai and compare side by side.
- **Only the newest message carries live controls.** Older messages keep their text; nothing pinned is copied into the chat.

## 2. Keep work where the eye is

- **Act on a thing where it is.**
  - Approving a draft happens on the draft, then folds to one line that says what was done.
  - Chatting about a recommendation happens under it.
  - Nothing opens a separate review page.
- **One decision, one button.** Never make the user press two buttons where the second scrolls away after the first.
- **Put closing and next-step controls where attention already is,** usually at the bottom of the newest message.
- **Scrolling**
  - A question the user types moves to the top, and the answer streams in below it. A question sent by clicking scrolls only as far as needed to show the answer.
  - Never scroll the start of new text out of view.
  - Move calmly but promptly, with a speed limit, and stop as soon as the user scrolls. (`src/components/glide.ts`)
  - Content never moves down on its own, and the page never jumps and then scrolls back.
  - After the walkthrough closes, the demo is back at its start and the chat at the top, so the first call to action is visible.
- **One question at a time.** When Claude asks something (save this rule?), it is the last thing on screen: hold what would follow, such as Claude's update with the next recommendations, until it is answered, and put the key result in the question's own message. If the user moves on instead, post the held content first; never block.
- **A confirmation belongs with what it confirms.** Never post it at the bottom when the messages between the action and the bottom haven't been read: the scroll follows it and skips them.

- **Motion explains a change, never decorates.** (`src/components/motion.tsx`)
  - Only where something the user did changed something: the landing rolls from where it was heading, the forecast line glides from the old curve (which stays as a dashed ghost), an approved card settles with its check drawn, and the month's recap lines arrive one after another.
  - The change a fix makes is drawn, not left to compare: where the month was heading, what was saved and where it lands now.
  - Don't reserve empty space to avoid movement: it looks unfinished.
  - Short and once: 600ms or less, a short pause before a figure moves so the eye finds it, number and line in step.
  - Never on a page load or reload, and none at all with reduced motion.
  - No wipes, slides, bounces or pulsing buttons: they slow the demo and pull attention from the next step.

## 3. Show less by default

- **The chart can be hidden; the figures can't.** The chart is sized by window height so the first card's buttons stay above the message box; the reader's Show/Hide choice wins and is remembered. The chart has no legend. Don't repeat what the chart shows. Card headers have no decorative icons.
- **Progressive disclosure.** Lead with one sentence or one summary line and open the detail on request.
- **The default view shows the core idea only.** Workstreams, Health and budget moves live in the advanced view.
- **Never mention something the current view doesn't have.**
- **Delete panels, columns and markers that don't change a decision.**
- **Keep screens in balance: no tiny ones, no giant ones.** A view, card or step that holds one line is too small: fold it into its neighbour. One that takes more than a screen to read is too big: split it or put the detail behind a summary line. Aim for each step of the flow to fit on one laptop screen (1280×800) with its next action visible, and keep the type size steady on very wide windows.
- **Remove controls nobody needs.** Make utility controls subtle.

## 4. Write like a real admin app

- **Plain words.** Say the amount and what to do. No jargon, no internal labels. Confidence is only High, Medium or Low.
- **Never sell.** No marketing tone, no reassurance lines, nothing that sounds written by an AI. If a sentence could appear in a pitch deck, cut it. A reviewer asking for copy that explains or argues the idea is not a reason to add it: if only persuasion would satisfy them, the reviewer is wrong. Never say "without cutting anyone off" or a rewording of it: finding the waste is what keeps people from being cut off.
- **Short beats complete.** If text explains how something works, it is usually bloat: delete it or move it behind a "?" or a defined term.
- **No disclaimers** about synthetic data or demo status in the main UI.
- **A label that would wrap on a phone gets a shorter phone version,** so figures in a row line up.
- **Buttons use short labels that say what happens.** Card buttons are fixed ("Fix it", "Fund it"). A draft's button says what it does: "Apply the changes" (or "the change"), or "Send to dev tools team" when the fix belongs to that team. The next-step button beside the figures, and the first chip, name the step and its amount ("Fix all the waste", "Fix the rest of the waste", "Ask for $6,100").
- **Don't promise what can't hold.** Soften charged words.
- **Use one term per idea,** and the same term in the app, the docs and the write-up.
- **No AI badges or waiting theatre.** No sparkle icons marking Claude or AI features, no pulsing or pinging dots, no animated "Thinking…". Claude's messages carry no icon, as in Claude.ai; progress shows as steps.
- **Don't add notes about how an answer was produced** unless they help the user act.

## 5. Numbers and charts tell the truth

- **Every figure comes from the engine** and agrees everywhere it appears: headline, cards, charts, chat, walkthrough, docs.
- **Show the whole period.**
  - The scenario starts mid-month, so past days need real history: spend and slowing from day 1.
  - The no-limits line (advanced view) also starts at day 1.
  - Slowing must be spread across the month, not bunched at the start or end. Bunching means the model is wrong.
- **One combined picture of one system.** The slowing steps (cheaper model, short wait, held a few hours, stopped for the month) are one range of actions, so they stack on each day's bar in the Daily tab, not in separate charts or side-by-side bars.
- **A chart has to make sense without a paragraph.** Labels must not overlap, tooltips must not be clipped (watch z-order), and axis labels need room.
- **Plain names on screen, technical names for Claude.** Cards, drafts and chart markers use a driver's `plain` name ("Jira link stuck retrying"); Claude, the docs and the eval keep `label`.
- **Examples must match reality.** Compute example numbers rather than typing them.

## 6. Guide the user every step

- **The first call to action is obvious on arrival.** The headline says what needs doing. The button beside the third figure is always the next step, so it carries the admin from fix to fund; it leaves when nothing is left to do.
- **The next step is always clear.** The first suggestion chip is the next step, and every chip fits the current state.
- **Declining is one click and gets out of the way.** The reason is optional, Undo is one click, and a lasting reason becomes a rule. Nothing is posted to the chat, and the first view still states the plan.
- **Close the loop.** When nothing is left open, say what the work came to (a recap with a copy to share), say what is still true, and point forward. Never say "done" while something the user should know about is still pending.
- **Every recommendation can be declined,** every change is logged in Activity, and applied changes can be undone.
- **A failed run offers Try again.** Live vs offline is shown subtly.
- **Teach in place:** dotted-underline terms with one-line definitions, and an orange dot on a feature until it's first used.

## 7. Onboarding (the welcome card and the demo walkthrough)

- **One way in, not two.** The first visit opens the walkthrough's card on a welcome: what the app is for in two sentences, then Watch the demo or Skip. It waits for a click; nothing on the page moves until then, and once closed it doesn't open again.
- **Watching never uses up the reader's own try.** Every way out of the walkthrough resets the demo as Reset demo does, and the chat goes back to the top.
- **No persistent overlays that can drift out of step** with what the user did.
- **The demo walkthrough plays the main flow on the real page** (Watch the demo on the welcome card, or Demo walkthrough in the sidebar), clicking the real buttons and waiting for the app. Its captions are computed from the engine and state facts only. Its card never covers what it describes. It plays in the mode the reader set: live when live, Offline replay when offline. The reader can pause or stop it at any time.

## 8. Working agreement

- **Check every UI change in the browser before reporting it done:**
  - every button and chip, at each step of the main flows;
  - phone (390px) and tablet (768px) widths too, in a same-page iframe (don't resize the user's window): no sideways scroll, Send on screen;
  - with Offline replay, in a new tab;
  - smoothness measured by how far messages on screen move, not by scroll position (a card folding above the screen moves the scroll to keep everything still).
- **Work locally until "push it".** Don't bloat the version count or the README.
- **When feedback is about one string or one screen, fix the same pattern everywhere.**
- **Don't argue a layout the user has decided.** Explain trade-offs once, then build what was asked.

## 9. Rating the app

When asked to rate the app, score the same five things every time, 1 to 10 each, and give the average. Say which version was rated (live or local, and the commit) and compare with the last rating. Log the scores in the private UPDATE.md outside the repo, never in the repo.

| | What it measures | A 10 means |
|---|---|---|
| **Idea** | The admin's jobs, done in one directed chat | Answer Finance, understand and adjust each recommendation, fix the waste (all or some), fund the work that's paying off: every step does one of these. Judged by what the app does, never by copy that argues it |
| **Numbers** | Every figure right and consistent | Engine-computed, checked in Claude's answers, the same in cards, charts, chat, tour and docs |
| **First use** | A newcomer gets it without help | Someone who hasn't seen it can explain what it does after 2 minutes, no tour, no voice-over |
| **Polish** | Looks and feels like Claude | Plain words, nothing jumps or snaps, every chip fits the state, no dead ends |
| **Robustness** | Holds up everywhere | Phone, tablet and desktop, reduced motion, Offline replay and live, a failed run recovers |

**Who the cold reader is.** The app is for Anthropic reviewers judging whether it could ship as a Claude feature. The cold reader plays that person: a PM or reviewer at Anthropic who uses Claude.ai and the Claude admin console every day, has not seen this app, and reads it for 2 to 3 minutes with no tour. Claude.ai's own patterns (the chat, the message box, the model picker, chips) are familiar to them, not jargon; don't count them against First use. Do count anything that would stop that reader: a word or number they can't explain, a click that misses, a step that seems to vanish, figures that don't match. Don't count a wish for more explanation or a stronger pitch; the app states facts and doesn't sell.

Don't move a score without naming what changed. A half point between sessions with no change named is noise.
