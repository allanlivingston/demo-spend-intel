# How every figure is calculated

Scenario: **Waste and new work**, Platform Engineering (the default demo). Engine at commit d57625d, plus the rule that a fix sent to its owner counts as saved (section 3). Every figure in sections 2 to 8 is locked by `src/engine/__tests__/calcs.test.ts`: if a change moves one, that test fails until this file is updated.

Checked twice:
1. **Engine output.** Every figure below was printed from the engine itself at three stages: start, after the fixes, after approval.
2. **Independent recomputation.** The team-level figures were recomputed in Python from the raw inputs alone, without the app's code. Every one matched. The exceptions are per-person figures, which depend on the seeded spread of people, so only the engine gives them.

Figures in **bold** are what the app shows.

---

## 1. Inputs

### Calendar
- The month has 30 days. **Today is day 18, a Monday.**
- Weekends count half a day of demand (engineering pattern).
- Days 1 to 18 add up to 15.0 weighted days, and days 19 to 30 to **10.5**. The whole month is 25.5.
- Weighted days from each cause's start to today:

| From | To day 18 |
|---|---|
| day 9 | 8.0 |
| day 12 | 6.0 |
| day 14 | 4.0 |
| day 17 | 1.5 |

### Platform Engineering
| Item | Value |
|---|---|
| Budget | $40,000 |
| Normal work (sum of 4 workstreams: 14,600 + 9,800 + 8,800 + 5,700) | $38,900 |
| People's share of normal work | 70% = $27,230 |
| Scheduled runs and service accounts (the other 30%) | $11,670, shown as **$11,700** |
| Existing engineers | 70, monthly limit **$600** each |
| New engineers | 14, joined day 9, monthly limit **$250** each |

### The four causes
"To come" means from today (day 19) to month end. "So far" is the figure stored in the data.

| Cause | Started | So far | To come | Month total | Fix saves |
|---|---|---|---|---|---|
| Jira link stuck retrying | day 14 | $140 | $4,100 | $4,240 | **$4,100** |
| Background helper tasks on Opus | day 17 | $60 | $4,800 | $4,860 | **$4,600** |
| Claude redoing work (cache) | day 12 | $100 | $2,300 | $2,400 | **$2,100** |
| 14 new engineers (new work) | day 9 | $300 | $6,200 | $6,500 | not waste |

### The 14 new engineers' month totals
$612, $615, $618, $622, $626, $630, $635, $642, $650, $140, $155, $170, $185, $200.

These add up to $6,500, which is the cause's month total.

---

## 2. What each fix saves

| Fix | Calculation | Saves |
|---|---|---|
| Jira link stops after 3 failed tries | None of the 9,400 retries worked, so all of what is to come is saved | **$4,100** |
| Helper tasks move to Sonnet | Helper tasks to month end cost $9,800 on Opus and $5,000 on Sonnet. The difference is $4,800, which is the waste to come. Sonnet redoes 4% of tasks: 4% × $5,000 = $200. $4,800 − $200 = | **$4,600** |
| Cache: date moved to the end of the session start | Reuse fell from 78% to 31%. The fix brings it back to 73.92%, which is 91.3% of the way: (73.92 − 31) / (78 − 31). $2,300 × 91.3% = $2,100.3 | **$2,100** |

Fixable waste is **$10,800** = 4,100 + 4,600 + 2,100.

What is left after each fix:
- Jira link: $0.
- Helper tasks: $200 (the Sonnet redoes).
- Cache: $200, because reuse doesn't fully come back.

---

## 3. The forecast (where spend lands)

**Forecast = normal work + every cause's month total − what the fixes save.**

A fix counts as saved when you apply it **or** when you send it to its owner. The cache fix is a code change, so it goes to the dev tools team, and its $2,100 counts as soon as it is sent.

| Stage | Calculation | Forecast |
|---|---|---|
| Start | 38,900 + 4,240 + 4,860 + 2,400 + 6,500 | **$56,900** |
| You apply 2 fixes and send the cache fix to dev tools | 56,900 − 4,100 − 4,600 − 2,100 | **$46,100** |
| Budget owner approves | unchanged (approval moves the budget, not spend) | **$46,100** on **$46,100** |

Status rule:
- **Over budget** when the forecast, in whole dollars, is above the budget.
- **On budget** otherwise.

### High case
- High case = forecast + 1.2816 × spread.
- Spread = √(1,794.6² + the spread of each cause still running).

| Stage | Spread | High case | Shown |
|---|---|---|---|
| Start (all 4 causes running) | √(1,794.6² + 1,310² + 1,381² + 441² + 1,346²) = 2,974.9 | 60,712.6 | **$60,700** |
| After fixes (new work only) | √(1,794.6² + 1,346²) = 2,243.3 | 48,975.0 | **$49,000**, **$2,900 over** $46,100 |

---

## 4. The ask

**Ask = forecast − budget, once all the waste is fixed.** The ask is the exact gap.

- $46,100 − $40,000 = **$6,100**.
- It is all new work: the headline says "Fix $10,800 of waste, then ask for $6,100.", and the line under it "The $6,100 is the 14 new engineers' work."

### What the $6,100 is, precisely
The app calls $6,100 "new work". It is the gap left once every fix is in, and that gap is made of:

| Part | Amount |
|---|---|
| The new engineers' month | $6,500 |
| Waste that stays after the fixes: so-far figures 140 + 60 + 100, plus leftovers 200 + 200 | $700 |
| Room the rest of the team leaves in the budget (40,000 − 38,900) | −$1,100 |
| **Total** | **$6,100** |

So "the brief covers $6,100 of new work" is exact: the new work is $6,500, and $400 of it fits in what the rest of the budget leaves (1,100 of room − 700 of leftover waste). The brief asks only for the other $6,100.

The new engineers' figure appears in four forms. Each is right for what it measures:
- $6,500 for the month.
- **$6,200** to come (in Claude's tools only; Ask on the card says "We need $6,100 to fund" them).
- **$6,100** gap.
- **$3,300** of agent runs (see section 6).

### The brief
- **Request +$6,100**, budget $40,000 to $46,100.
- "It covers $6,100 of new work."
- Forecast $46,100 now and if approved.
- High case **$49,000 ($2,900 over)**.
- Status Over budget → On budget.

---

## 5. People and monthly limits

- A person is **over their monthly limit** when their month total reaches it. Limits are $600 for existing engineers and $250 for new engineers.
- The day their running total passes the limit is the day a plain monthly limit would cut them off.

| Stage | Over their limit | Of them new | Day the new ones pass $250 |
|---|---|---|---|
| Start | **18** | 9 | **day 18 (today)** |
| After fixes | **9** | 9 | day 18 |
| After approval | 0 still at risk (the 9 are covered) | | |

### Why "by today" is right
The 9 new engineers with month totals of $612 to $650 have spent **$265 to $281** so far, which is over their **$250** limit.

Each spends at an even rate from day 9: so far = total × 8.0 / 18.5 weighted days. For example, Vik D.: $650 × 8 / 18.5 = **$281**.

The other 5 new engineers ($140 to $200 for the month) never reach $250.

The reviewer assumed a $600 limit because the app didn't show the limits. The Users tab now says **"Monthly limit $600, or $250 for new engineers."**

### Work at risk: $3,400
**Work at risk = what over-limit people whose work is producing results would spend above their limit.** This is what a plain monthly limit would cut off.

| Stage | Calculation | Work at risk |
|---|---|---|
| Start | 9 new engineers above $250: (612 + 615 + 618 + 622 + 626 + 630 + 635 + 642 + 650) − 9 × 250 = 5,650 − 2,250 = 3,400. The 9 existing engineers over $600 add $106. | **$3,506** |
| After fixes | Only the 9 new engineers remain over | **$3,400** |
| After approval | The added $6,100 covers the 9 new engineers' $3,400 | $0 |

---

## 6. Users and Agents tabs

**Users** shows each person's month. At the start the rows add up to **$40,268** (each row shown in whole dollars).

| Part | Amount |
|---|---|
| Existing engineers: 70% of normal work | $27,230 |
| Existing engineers: helper tasks, 100% (people start them) | $4,860 |
| Existing engineers: cache, 70% | $1,680 |
| New engineers | $6,500 |
| **Total** | **$40,270** |

**Agents** shows the same runs by source. Its Forecast column is each source's **whole month**, to the nearest $100. A waste row is what it has spent so far plus what it adds from today to month end (Claude's answers give the from-today part, beside what the fix saves):

| Row | Forecast | Status |
|---|---|---|
| Scheduled runs and service accounts (30% of normal work) | **$11,700** | Running |
| Background helper tasks on the most expensive model, with the note "The extra cost of Opus over Sonnet" ($60 so far + $4,800; what the tasks cost on Sonnet is in normal spend) | **$4,900**, then **$300** once fixed ($60 + the $200 Sonnet redoes, to the nearest $100) | **saves $4,600** |
| Jira link stuck retrying ($140 so far + $4,100) | **$4,200** | **saves $4,100** |
| Agent runs started by the 14 new engineers (50% of their $6,500) | **$3,300** | New work, then Funded once the budget is raised |
| Claude redoing work it used to reuse ($100 so far + $2,300) | **$2,400** | **saves $2,100** |

The two tabs overlap: helper tasks, people's share of the cache, and the new engineers' agent runs are in both. The Agents tab says so: "Helper tasks and agent runs also count in Users, under the people who start them." Users plus Agents is **not** meant to add up to the forecast.

---

## 7. Pacing: what it does and doesn't do

Pacing replaces cut-offs for **people**:
- A person over their limit, or on a burst day, has some runs moved to a cheaper model, some paused, and a few held for a few hours. Nobody is stopped.
- New engineers whose work is producing results are **protected**: none of their runs are slowed.
- When a team is within its budget (an approved increase included), nobody is slowed.

| Stage | Slowed from today | Cheaper model | Short wait | Held a few hours | Share of a slowed person's runs |
|---|---|---|---|---|---|
| Start | **$1,903** | $1,159 | $521 | $223 | **12%** |
| After fixes | **$1,111** | $667 | $311 | $133 | **10%** |
| After approval | $0 | | | | 0% |

The share is the middle of the Users rows (each slowed person's share of runs), so the chart, the headline and every answer give the same figure as the Users tab. The protected new engineers aren't in it.

Pacing **does not change the forecast and does not close the budget gap.** The forecast is where spend lands if nothing is cut off. $1,111 of slowing against a $6,100 gap is not a contradiction: the gap is closed only by the fixes ($10,800) and the approved increase ($6,100).

If the budget owner says no, the new engineers stay **protected**; other people's runs stay slowed ($1,111), and the team stays $6,100 over.

---

## 8. All teams

| Team | Forecast | Budget |
|---|---|---|
| Platform Engineering | stage figure above | $40,000, or $46,100 after approval |
| FP&A | $16,400 (normal work, no causes) | $18,000, On budget |
| Marketing | $9,800 | $12,000, On budget |

| Stage | All teams forecast | All teams budget |
|---|---|---|
| Start | **$83,100** = 56,900 + 16,400 + 9,800 | $70,000 |
| After fixes | **$72,300** | $70,000 |
| After approval | $72,300 | **$76,100** |

---

## 9. Checks that must always hold

All of these pass:
- [x] Fixable waste = sum of what the fixes save: 4,100 + 4,600 + 2,100 = 10,800
- [x] Start forecast − fixable waste = forecast after all fixes: 56,900 − 10,800 = 46,100
- [x] Ask = forecast − budget after all the fixes: 46,100 − 40,000 = 6,100
- [x] Brief request = headline ask = Fund card ask = 6,100
- [x] New engineers' month totals add up to the cause's month total: 6,500
- [x] Work at risk after fixes = new engineers' spend above $250: 3,400
- [x] Pacing split adds up to its total: 667 + 311 + 133 = 1,111
- [x] Over-limit rows in Users = header count: 9 + 9 = 18 at start, 9 after fixes
- [x] All teams = sum of the three teams, at every stage
- [x] High case = forecast + 1.2816 × spread, at every stage
- [x] Users and Agents overlap, and the Agents tab says so (section 6). They are not meant to add up to the forecast
- [x] A cause's month total shows only in the Agents tab; answers give what it adds from today and say "from today to month end" (section 10, item 1)

---

## 10. Where the numbers disagreed, and what changed

The core figures were already right. Items 1 to 7 are wording only. Item 8 is a rule change, item 9 a fix to per-person past spend, and item 10 a fix to the shape of the daily bars.

| # | Problem | Fix (done) |
|---|---|---|
| 1 | Each cause's stored "spent so far" doesn't match its own daily rate (the cache would have spent $1,314 since day 12; the data says $100), so "$2,400 this month … $2,300 still to come" implied $100 in 6 days | Answers describe causes from today forward: "adds $2,300 from today to month end, and fixing it saves $2,100". The Agents tab shows every source's whole month ($2,400 for the cache, $100 of it so far), so its column compares like with like. The data is unchanged: correcting it would move the start forecast to about $64,600 |
| 2 | Users + Agents count $9,790 twice | The Agents tab says the helper tasks and agent runs also count in Users |
| 3 | "$6,100 of new work" looked like a different figure from the new engineers' $6,500 | It is exact (section 4): $400 of the new work fits in the budget's room. Wording kept |
| 4 | People's note said pacing works "to keep the team on budget"; "What if the budget owner says no?" said the new engineers stay slowed; "How is spend slowed?" said "across the team" | Note: "so nobody is cut off". Says no: "stays $6,100 over budget. The new engineers' work is protected, so it keeps running; the rest of the team's runs stay slowed instead." Slowed: "across everyone except the new engineers, whose work is protected" |
| 5 | Monthly limits were never shown | Users: "Monthly limit $600, or $250 for new engineers." |
| 6 | The helper tasks fix draft used $9,800 and $5,000, which appear nowhere else | "Opus costs $4,800 more than Sonnet for these tasks by month end. Sonnet redoes 4% of them ($200), so the change saves $4,600." |
| 7 | "On budget" while the high case is over ($2,900 after approval) | Kept: "on budget" describes the forecast, and the brief shows the high case |
| 8 | The cache fix sent to the dev tools team counted only "once they ship it", so the ask carried an extra $2,100 and the app had a waiting state | A fix sent to its owner counts as saved right away. Forecast after the fixes $46,100, ask $6,100, no waiting state |
| 9 | A person's spend so far dropped when a fix applied (Hiro B. $319 to $298), because each cause was spread evenly over the month at its new rate | A fix changes only the days after today; past days stay at the rate before the fix. Pacing after the fixes moved from $1,000 to $1,111, because people's real past spend brings them closer to their limits. Nothing else moved |
| 10 | The daily bars were flat at about $1,600 a weekday up to today, then jumped to $3,183 (day 18 $1,655, day 19 $3,183), because each cause's past at its real rate was taken back down to the stored figure on that cause's own days, which cancelled it out | The difference now comes out of every past day, so the bars rise from day 9 as the new engineers and then the waste start: $1,013 a weekday before, $2,670 on day 18, $3,183 on day 19. Every total is unchanged: forecast, spend to date, high case, waste, slowing and each person's figures |

Known and left as is: per person, the new engineers' "so far" adds up to $2,811, while the team's past spend counts $300 for them (the stored figure in item 1). No screen shows the two side by side.
