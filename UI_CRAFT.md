# UI craft guide

How to build and change this app's interface. Distilled from review feedback on the demo. Where a rule came from a
specific correction, the example is in brackets.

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
- **Copy Claude.ai's conventions, don't invent new ones.** These include:
  - type sizes, spacing and colors;
  - suggestion chips in one row under the message box, with the model selector at its right as plain text ("Haiku + Sonnet  Auto"); its menu shows the current model, then More models and a one-line note;
  - the left nav layout;
  - the collapsible sidebar: open by default, collapse on the icon, peek on hover, pin on the logo. On a phone, no rail: a top bar with a menu button that slides the full sidebar over the page.
- **Check against the real thing.** When unsure, open Claude.ai and compare side by side. [Fonts were smaller and padding wider than Claude's.]
- **Only the newest message carries live controls.** Older messages keep their text; nothing pinned is copied into the chat.

## 2. Keep work where the eye is

- **Act on a thing where it is.**
  - Approving a draft happens on the draft, then folds to one line that says what was done.
  - Chatting about a recommendation happens under it.
  - Nothing opens a separate review page.
- **One decision, one button.** Never make the user press two buttons where the second scrolls away after the first. [The fix and its Jira ticket became one Apply.]
- **Put closing and next-step controls where attention already is,** usually at the bottom of the newest message.
- **Scrolling**
  - A question the user types moves to the top, and the answer streams in below it.
  - A typed question moves to the top. A question sent by clicking (a card's Ask, a chip) scrolls only as far as needed to show the answer, then follows the answer as it grows, never past the question's first line. [Ask on a card used to push the cards off the top.]
  - A new reply scrolls down as far as it can without its first line leaving the top.
  - Never scroll the start of new text out of view.
  - Move calmly but promptly: a hard speed limit of 1,800px a second (about 30px a frame), full speed in about 0.2 seconds, speeding up and slowing down gently. A slow frame pauses the scroll rather than letting it leap to catch up. Stop as soon as the user scrolls. When content above folds, place the new reply mid-screen before the first paint and glide it up from there, so the page never jumps and then scrolls back. (`src/components/glide.ts`)
  - Content never moves down on its own. When something folds, the page keeps a floor at the bottom of the screen so the browser can't pull the scroll back. A glide that runs out of time stops where it is; it never jumps to the target. The browser's scroll anchoring is off on the chat: a card wholly above the screen resizes at once with the scroll moved to match, and anything partly on screen glides. Messages render in one flat list and never change parent: moving one rebuilds it and the browser jumps the scroll to re-anchor. [Apply slid the content above down; Fund it leapt out of view.]
  - After the walkthrough closes, the demo is back at its start and the chat at the top, so the first call to action is visible.
- **One question at a time.** When Claude asks something (save this rule?), it is the last thing on screen: hold what would follow, such as Claude's update with the next recommendations, until it is answered, and put the key result in the question's own message ("is now forecast at $48,200"). If the user moves on instead, post the held content first; never block. [After Apply, the next recommendations wait for the rule answer.]
- **A confirmation belongs with what it confirms.** Never post it at the bottom when the messages between the action and the bottom haven't been read: the scroll follows it and skips them. [A saved rule's "Saved." used to land under the updated forecast and scroll it off the top.]

- **Motion explains a change, never decorates.** (`src/components/motion.ts`)
  - Only where something the user did changed something: the landing rolls from where it was heading, the forecast line glides from the old curve (which stays as a dashed ghost), an approved card settles with its check drawn, and the month's recap lines arrive one after another.
  - Switching team: the headline block's height glides (360ms) and the new headline fades in, so the forecast moves smoothly instead of jumping. The chart's scale, lines, range and budget line glide to the new team's together. The new team's cards go at the end of the chat, never into an earlier reply. The tab panel keeps its scrollbar's room on every tab, so switching tabs doesn't shift the content sideways. Don't reserve empty space to avoid movement: it looks unfinished. [A fixed-height headline left too much white space.]
  - A new draft grows open, and an approved one folds to its one line, over 360ms with even easing (a fast start drops frames while the new forecast renders). [Apply, Fund it and the budget owner approval jerked the page.]
  - The change a fix makes is drawn, not left to compare: the space between the old forecast and the new one fills green as the line glides down, then the end shows "was $56,900 · saved $8,700" and "$48,200 · $8,200 over". "Was" is always where the month was heading before any fix, so one fix at a time adds up ($4,100, then $6,200), never restarts from the last step, and it stays once the budget is raised; the stretch above budget is red; fixed causes say "· fixed" or "· sent to dev tools" (a fix sent to its team names the team, as in "Sent to dev tools team", never "owner" alone, which reads as the budget owner). On a phone the end labels become one line above the chart.
  - Short and once: 600ms or less, a 250ms pause before a figure moves so the eye finds it, number and line in step.
  - Never on a page load or reload, and none at all with reduced motion.
  - No wipes, slides, bounces or pulsing buttons: they slow the demo and pull attention from the next step.

## 3. Show less by default

- **The chart can be hidden; the figures can't.** The chart is sized by window height: on arrival it takes what the first card needs above the message box leaves (120 to 340px), after the first view about a sixth of the window (up to 300px) and never more than on arrival, so tall windows get a taller chart, and none under 700px; the reader's Show/Hide choice wins and is remembered. A table tab (Users, Agents) keeps to about a fifth of the window once the chat starts, near the chart's height. [A table at 30% hid the cards in Claude's reply.] [At 870px tall the cards' buttons sat under the message box; at 664px no card showed at all.] The chart has no legend. The default view has no cause dots: hovering a recommendation card marks the day its cause started ("helper tasks move to Opus · day 17"). The advanced view keeps the dots; a dot's label shows when that dot is hovered or tapped (a tap on a dot never asks about the day), and for a few seconds on the causes a change just fixed. The end labels always show. Don't repeat what the chart shows. ["Day 18 of 30" and the walkthrough line "Claude drafts the change…" were removed.] Card headers have no decorative icons.
- **Progressive disclosure.** Lead with one sentence or one summary line and open the detail on request. [The chart keeps a one-line summary of the slowing; the daily bars are their own Daily tab, never stacked under the chart.]
- **The default view shows the core idea only.** Workstreams, Health and budget moves live in the advanced view.
- **Never mention something the current view doesn't have.** [A workstream or "SOC 2 sprint" string in the default view.]
- **Delete panels, columns and markers that don't change a decision.** [A flat line column in Health, chart dots that marked nothing, two labels saying the same thing.]
- **Keep screens in balance: no tiny ones, no giant ones.** A view, card or step that holds one line is too small: fold it into its neighbour. One that takes more than a screen to read is too big: split it or put the detail behind a summary line. Aim for each step of the flow to fit on one laptop screen (1280×800) with its next action visible, and keep the type size steady on very wide windows. The column steps wider instead of stretching: 816px, 1008px from 1536px, and 1248px from 1600px, where all four recommendation cards show side by side. The cards' arrows show only when some cards are out of view.
- **Remove controls nobody needs.** [The "jump to" dropdown.] Make utility controls subtle. [Reset demo.]

## 4. Write like a real admin app

- **Plain words.** Say the amount and what to do. No jargon, no internal labels. Confidence is only High, Medium or Low. [Evidence tiers like "T4" were removed everywhere.]
- **Never sell.** No marketing tone, no reassurance lines, nothing that sounds written by an AI. If a sentence could appear in a pitch deck, cut it. A reviewer asking for copy that explains or argues the idea is not a reason to add it: if only persuasion would satisfy them, the reviewer is wrong. [These were cut:]
  - "Instead of a hard stop at people's limits, Claude slows about 12% of runs until the new budget is approved."
  - "Nobody was cut off this month, and the 14 new engineers were not slowed. Slowing is now off for everyone."
  - "Nobody is capped. Frontier escalation stays one click away."
  - "None of these measures needs to know what any single piece of work is worth."
  - "Stay on budget without cutting anyone off" and "slows spending a little instead of locking anyone out". Never say "without cutting anyone off" or a rewording of it: finding the waste is what keeps people from being cut off.
- **Short beats complete.** If text explains how something works, it is usually bloat: delete it or move it behind a "?" or a defined term. [A paragraph explaining bar heights under the chart.]
- **No disclaimers** about synthetic data or demo status in the main UI.
- **A label that would wrap on a phone gets a shorter phone version,** so figures in a row line up. ["Waiting on dev tools team" is "Waiting on fix" under 640px.]
- **Buttons use short, fixed labels** ("Fix it", "Apply the changes"), never variable text.
- **Don't promise what can't hold.** [Nothing can guarantee "no work is disrupted".] Soften charged words. ["avoid surveillance" became "address user concerns".]
- **Use one term per idea,** and the same term in the app, the docs and the write-up. ["Slowed" means lighter model defaults first.]
- **No AI badges or waiting theatre.** No sparkle icons marking Claude or AI features, no pulsing or pinging dots, no animated "Thinking…". Claude's messages carry no icon, as in Claude.ai; progress shows as steps. [Sparkles on every message and pulsing new-feature dots were removed.]
- **Don't add notes about how an answer was produced** unless they help the user act. [The "Worded by Claude" label was removed.]

## 5. Numbers and charts tell the truth

- **Every figure comes from the engine** and agrees everywhere it appears: headline, cards, charts, chat, walkthrough, docs.
- **Show the whole period.**
  - The scenario starts mid-month, so past days need real history: pacing, throttling and blocking from day 1.
  - The no-limits projection also starts at day 1.
  - Slowing must be spread across the month, not bunched at the start or end. Bunching means the model is wrong.
- **One combined picture of one system.** Throttling and blocking are one range of actions, so show them as one stacked bar per day, not separate charts or side-by-side bars.
- **A chart has to make sense without a paragraph.** Labels must not overlap, tooltips must not be clipped (watch z-order), and axis labels need room.
- **Plain names on screen, technical names for Claude.** Cards, drafts and chart markers use a driver's `plain` name ("Jira link stuck retrying"); Claude, the docs and the eval keep `label`. [A first-time reader didn't know "MCP connector", "subagents" or "cache hit rate".]
- **Examples must match reality.** A tour example said spend came "back under" budget when the real figure was still over. Compute example numbers rather than typing them.

## 6. Guide the user every step

- **The first call to action is obvious on arrival.** The headline says what needs doing. The button beside the third figure is always the next step, so it carries the admin from fix to fund: Fix all the waste beside Fixable waste (then "Fix the rest of the waste" or the one source left), then "Ask for $6,100" beside Over budget; it leaves when nothing is left to do. While its draft waits it reads "Draft waiting", as the cards do: a card counts a draft that changes it, and not one replaced by a newer draft. The headline has no button. After the first action the headline folds away; the pinned figures and the cards carry the same information.
- **The next step is always clear.** The first suggestion chip is the next step, and every chip fits the current state.
- **Declining is one click and gets out of the way.** The card leaves the row (cards keep their order otherwise) and waits behind "N declined"; for a moment after, a click on the row is ignored, so a double click doesn't decline the card that slides into its place. One line under the cards offers Undo, which puts the card back in its place with the row where it was, and an optional reason; a lasting reason becomes a rule; the line clears after a few seconds or on the next action. A decline left without a reason is suggested again next month; the question is asked only on that line, never later on a recap that may be out of date. Nothing is posted to the chat, and the first view stays: its headline gives the new plan ("Fix $6,700 of waste, then ask for $10,200"). [A forced reason and a declined card left in the row got in the way. Folding the headline on a decline snapped the page up with nothing restating the plan.]
- **Close the loop.** When nothing is left open, say what the work came to (a recap with a copy to share), say what is still true ("over budget until the owner ships the fix"), and point forward. Never say "done" while something the user should know about is still pending.
- **Every recommendation can be declined,** every change is logged in Activity, and applied changes can be undone.
- **A failed run offers Retry.** Live vs offline is shown subtly.
- **Teach in place:** dotted-underline terms with one-line definitions, and an orange dot on a feature until it's first used.

## 7. Onboarding (the welcome card and the demo walkthrough)

- **One way in, not two.** The first visit opens the walkthrough's card on a welcome: what the app is for in two sentences, then Watch the demo or Skip. It waits for a click; nothing on the page moves until then. Skip, the ✕, Esc or a click on the page closes it, and it doesn't open again. [A separate step-by-step tour repeated the walkthrough's first steps.]
- **Watching never uses up the reader's own try.** Every way out of the walkthrough (Done, Close, the ✕, Esc) resets the demo as Reset demo does, and the chat goes back to the top.
- **No persistent overlays that can drift out of step** with what the user did. [The story strip and pop-up hints were removed as janky.]
- **`?first` replays the first visit** (the welcome card, a fresh month) for testing.
- **The demo walkthrough plays the main flow on the real page** (Watch the demo on the welcome card, or Demo walkthrough in the sidebar). It rings each element, clicks the real button and waits for the app; its captions are computed from the engine and state facts only. Its card never covers what it describes (in the sidebar's column on a wide window). Scrolling or clicking the page pauses it, Esc stops it, and Advanced view goes back to how it was. It plays in the mode the reader set: live when live, Offline replay when offline. Buttons it clicks carry `data-walk`, so changing their wording can't break it. One step types into the message box (the brief's amount, "Make it $7,000") character by character and presses Send, so a typed change is shown being asked for. A step that asks the reader to read a card (the proposed changes, the brief) counts the card's words in its reading time; a card taller than the view is brought to its top just under the pinned figures in the same motion as the page's own scroll to it, holds still while it is read, and moves only as far as its button needs when the pointer goes to it, holding there a moment so what is about to be applied is seen before the click. Its scrolls take over from the page's own, as the reader's scroll does, so the two never pull the page in turn. [In Live mode the chat pulled back to the question while the walkthrough brought the proposed changes up.]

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
