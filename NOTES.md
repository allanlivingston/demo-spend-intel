# Notes

> Extra details for interest. Everything needed to understand and run the prototype is in the [README](README.md).

Detail kept out of the README to keep it short: the write-up in brief, the full mapping from the write-up to the prototype, demo details, the full list of what I'd do differently with more time, the research sources and URL options.

## The write-up in brief

- **Problem:** spend is hard to predict and its return is hard to see, and caps make it worse. When AI costs overrun, 53% of enterprises restrict spend and only 20% rethink the tools or processes behind it (Capgemini, November 2026). Per-person caps don't add up to a budget, and agents add spend that no person vouches for.
- **Customer:** the AI platform owner who rolled out Claude Enterprise and answers to Finance, the economic buyer. Start with usage-based accounts of 500+ seats that use Claude Code heavily and already set limits.
- **Why this wedge:** it fits the admin's monthly review and needs only usage and billing data, so it works on day one. Only Anthropic can act inside the product, not just report on it: it already ships pooled budgets, spend alerts and model defaults. And when Finance trusts the forecast and sees returns, commitments grow.
- **Validation (16 weeks):**
  - Week 0: interview 5 to 8 platform owners; most confirm limits block valuable work.
  - Weeks 1 to 3: on past data from 5 to 10 design partners, the day-15 forecast has 30%+ less error than a straight line, and 30%+ of overspend is fixable waste.
  - Weeks 4 to 8 pilot: admins accept 50% of recommendations and 60% act weekly.
  - Weeks 9 to 16 beta: fixes deliver 80%+ of predicted savings, hard cap use falls 30%, 80% of agent spend runs under approved policies, and 70% of admins still act weekly.
  - Stop if fewer than 50% of admins act weekly; fold the forecast into existing reports instead.
- **Product-market fit** means platform owners stop reaching for hard limits first: 70% of accounts auto-apply accepted policies, Finance uses the forecast (within 10% for 80% of teams by day 15), hard cap use stays down 30%+, and admins spend under 30 minutes a month managing spend.
- **Six months out:** we optimize outcomes per dollar. Teams with proof of results move budget automatically and admins handle exceptions; agents pick model and effort by expected return.
- **Not possible yet, and what to do about it:**
  - Evidence of results: Claude Code's contribution metrics tie spend to merged PRs, with and without Claude, but proving business value and measuring work outside Claude Code aren't feasible yet. Use the admin's budget approvals as an interim value signal.
  - Accurate cost prediction: knowing an agent run's cost in advance. V1 shows ranges.
- **Risks and guardrails:** the biggest risk is trust in a vendor pacing its own revenue, so every change shows its numbers and needs admin approval, and forecasts show ranges until accuracy is proven. Smaller risks have direct fixes: fast rollback when a cheaper model retries and costs more; spend shown per person but results judged by team; usage-only signals by default, with repo data opt-in, for zero data retention and compliance.

**Scope of the prototype.** Claude Enterprise bundles Claude Code, Cowork and chat under one consumption contract. The prototype focuses on Claude Code and the agents around it (subagents, connectors, scheduled runs), because that is where spend grows fastest and where nobody is in the loop to vouch for it. Chat and Cowork spend would go through the same forecast and pacing; their waste patterns and evidence of results would differ.

## From the write-up to the prototype (full table)

| Write-up | In the prototype |
|---|---|
| The admin sets a budget; the system forecasts and paces spend to land on it | Spend forecast (chart, likely and high case) and the month's slowing plan, spread evenly from day 1 |
| Nudges escalate with how far spend is off pace, starting with switching default models | Busy-day overruns move to a lighter default model first (people can switch back); only what that doesn't cover waits or is held for a few hours. A hard stop is a last resort and doesn't happen in the demo month |
| Showing users spend feedback | The private note each person sees (hover a status in the Users tab) |
| Temporarily withdrawing premium models, or requiring a budget request | Not in the prototype; the budget owner brief is the request at team level |
| Once approved, policies cut off runaway agent retries | Proposed changes: auto-retry off after 3 failures for the Jira connector |
| Known waste patterns first | The three waste causes in the example: retry loop, subagents on Opus, broken prompt cache |
| Positive signals: new hires, merged PRs, tests that stay passing | The new engineers' evidence (31 merged PRs, 212 newly passing tests), Medium confidence until the 30-day check |
| Every change shows its numbers and needs admin approval | Drafts come only from the engine; nothing applies without approval |
| Spend shown per person, results judged by team | Users tab shows spend per person; results count for the team and the piece of work |
| Usage-only signals by default | The cache problem is found from usage numbers, not prompt text |

## Demo details

**Figures (pinned):** Forecast, Budget and Fixable waste, with the next step beside the third figure: **Fix all the waste** (then what is left of it), then **Ask for $6,100** beside Over budget, gone once nothing is left to do. The team menu at the right of the row picks the team (All teams, Platform Engineering, FP&A, Marketing), each with its dot.

**Tabs (default view):** Chart (with the slowing summary), Daily (each day's spend with the slowed share on top), Users (everyone's spend and whether they are slowed; the new engineers show "Over limit · protected" until the budget owner approves, then "Funded"; hover a status to see the private note that person sees about their own spend), Agents (subagents, connectors and scheduled runs).

**··· menu:** switch scenario (Waste and new work, Normal month, Agents wasting spend, New engineers ramping), turn on **Advanced view**, turn on **Offline replay**, and see the version.

**Advanced view** adds Workstreams (budget split by piece of work, with confidence), Health (forecast and pacing results for the last six months), Activity, the comparison lines on the chart, a planned SOC 2 documentation sprint on one workstream (approved as planned spend), and a step that moves unused budget between workstreams before asking the budget owner.

**Ask about this demo** (sidebar) answers what the app does and why, including the outside research behind it (see below). **Demo walkthrough** plays the main steps on the page, then puts the demo back to the start.

**First visit:** a welcome card says what the app is for and offers Watch the demo (the demo walkthrough) or Skip; it waits for a click. Small orange dots mark features worth finding (clicking a chart day, the Daily, Users and Agents tabs) until each is first used. **Activity** is in the sidebar; **Try another situation** is in the ··· menu. A new question moves to the top of the screen, like claude.ai. A new reply scrolls into view as far down as it can without its first line leaving the top. Dotted-underlined terms (the third figure's label, such as Fixable waste or Over budget; slowed under the chart; protected in the Users tab) show a short explanation on hover or tap. To see the first visit again, use `?first` (see URL options).

**Rules:** after a decline, Claude asks why; a lasting reason becomes a suggested rule, and applying a fix you could have made alone offers to do it without asking next month. Live, Claude (Haiku) words each suggested rule as structured output through `/api/rule`; the app sets the rule's scope and level and keeps its own template wording offline or if a check fails. Saved rules (Apply without asking, Ask me first, Don't suggest) are listed at the top of Activity, are applied by the engine (`src/engine/rules.ts`), carry over to the next situation, and are cleared by Reset demo.

## What I'd do differently with more time

### Product and interface

- **Fit it into today's admin console.** Line it up with the existing billing, usage and spend-control screens: where the forecast and recommendations live, how pacing relates to today's spend limits and alerts, and numbers that match the usage reports and invoices Finance already uses.
- **Make the interface show less by default.** I'd use progressive disclosure: a simpler forecast first (where the month lands and whether to fix or fund), with the range, daily bars, per-person detail, workstreams, budget moves and forecasting health opening only when the admin asks for them.
- **Try a dual-panel interface.** Evaluate a duet-style layout, with the chat in one panel and the forecast and drafts in a working panel beside it, against the single conversation the prototype uses.
- **Make approvals richer to work with.** Today an approval is all or nothing. I'd let the admin approve part of a change, adjust an amount or a model setting before approving, add conditions (an end date, a spend ceiling, a review on a set day), and ask the owner or Finance a question on the draft itself.
- **Handle rejected recommendations better.** Declining today keeps the item in the forecast, and a lasting reason can become a rule for next month. I'd also show what the decline costs by month end, and bring it back only when the evidence or the spend changes enough.
- **Explore scheduled and longer-running admin tasks.** Spend management is a monthly rhythm, not a single chat. I'd look at tasks that run on a schedule (a weekly review Claude prepares, a month-end summary for Finance) and longer-running management tasks that watch spend between reviews and act within policies the admin has approved, then report what they did.
- **Let the recommendations change with the models.** This month's fixes (retry caps, model choice, cache placement) are the kind platforms will handle on their own, and Claude will find waste and value no one wrote a rule for. I'd keep the admin's part to what lasts (the budget, what to protect, what needs sign-off, proof of results) rather than teaching them to tune those settings.
- **Make the control compound like the spend does.** Spend grows by multiplication (more people, more agents, agents starting agents), so fixed rules fall behind. I'd check every fix and funding decision against what happened, feed that into the next recommendation and the forecast, and turn a kind of waste found in one account into a check for all (usage data only), with every automatic rule reporting what it did so a bad one doesn't spread unseen.
- **Give the chat a longer memory.** Each message carries only the previous question and answer, so "draft that" after a what-if works, but a longer back-and-forth can't build on earlier turns.

### Signals and model

- **Solve for the aggregate first.** Predicting the expected spread of spend across all users and agents is more feasible than predicting each person's or each action's spend or value. I'd make that the core of the model and treat individual figures as a view on it, not a prediction in their own right.
- **Lean more on spend shape for signals.** Use relative spend distributions (how a person, team or agent compares with its peers) and spend velocity (how fast spend is rising) as earlier, cheaper signals of waste and of work worth funding.
- **Handle agents better.** Treat agents as their own kind of spender: track each one's runs, cost per run and failure rate, set budgets and policies per agent, and catch runaway runs within hours, not days.
- **Develop projects and workstreams further.** Make the piece of work, not the person or the team, the main unit for budgets and evidence: how workstreams are found from what the company already tracks, how budget moves between them, and how a new project starts with a protected ramp.
- **Show how better ROI confidence feeds the forecast.** Outline step by step how evidence moving from Low to Medium to High would shift what gets protected, slowed and funded, so the change is gradual and the forecast never jumps.
- **Address the manual ROI calculator.** Many buyers expect an explicit ROI calculator. I'd spell out why hand-entered value estimates are hard to get and hard to trust, what such a calculator can and can't show, and how it would relate to the evidence the app collects.

### Validation and process

- **Talk to platform owners before building.** The scenarios, waste patterns and thresholds are constructed. I'd test them in the week-0 interviews first, and build the demo month from a design partner's real usage.
- **Sharpen the target metrics.** Define each validation and product-market fit metric precisely: how it is measured, over which accounts and time window, and the baseline it is compared with.
- **Measure forecasting health across the whole system.** Add global metrics on how well forecasting and pacing work overall, across every team and account: how often the month lands inside the forecast range, how early the forecast settles, and how much work pacing held up. The Health tab does this for one demo company.
- **Add more scenarios, and more ambiguous ones.** The four demo scenarios each have a clear answer. Real months are messier: waste and valuable work in the same workstream, evidence that points both ways, an agent that is both useful and expensive, a forecast that is uncertain early in the month. I'd add those, and use them in the evals to check that answers stay honest about what isn't known.

## Research behind it
The "Ask about this demo" chat answers these from `src/knowledge/DEMO_GUIDE.md`. Sources:
- Capgemini Research Institute, *The cost of intelligence: Governing AI economics in the agentic enterprise* (Research Snapshot), November 2026; survey of 500 senior executives, September 2026: [press release](https://www.capgemini.com/news/press-releases/most-organizations-plan-to-adopt-a-multi-model-ai-strategy-as-nearly-six-in-ten-faced-significantly-higher-ai-costs-than-expected/), [report](https://www.capgemini.com/wp-content/uploads/2026/11/AI_Economics.pdf)
- FinOps Foundation, State of FinOps 2026: [Linux Foundation release](https://www.linuxfoundation.org/press/state-of-finops-survey-ai-value-and-skills-top-priorities-as-finops-matures-across-technology-value-98-manage-ai-90-saas-64-licensing-48-data-center-1)
- McKinsey, [The state of AI in 2026](https://www.mckinsey.com/capabilities/quantumblack/our-insights/the-state-of-ai); Infosys, [AI ROI gap](https://www.infosys.com/services/data-ai-topaz/insights/ai-roi-gap/ai-roi-gap.pdf)
- Anthropic, [Claude Enterprise consumption guide](https://support.claude.com/en/articles/14782391-claude-enterprise-consumption-guide), [additional usage and limits](https://support.claude.com/en/articles/12005970-additional-usage-for-claude-for-work-team-and-enterprise-plans), [prompt caching pricing](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
- Ad pacing: [Google Ads average daily budgets](https://support.google.com/google-ads/answer/6385083), [Google Ads campaign total budgets](https://support.google.com/google-ads/answer/15137812), [Microsoft daily pacing](https://learn.microsoft.com/en-ca/xandr/monetize/daily-pacing), [OpenAI ads budget pacing](https://help.openai.com/en/articles/20001515-budget-pacing), [pacing vs throttling research](https://arxiv.org/abs/2112.15155)
- Agent costs (secondhand summaries): [CFO Dive on AI costs](https://www.cfodive.com/news/cfos-confront-cash-flow-risks-ai-costs-rise/874554/), [Enterprise DNA on runaway agent spend](https://enterprisedna.co/resources/news/enterprise-ai-agent-spending-one-in-five-cant-control-2026)

## URL options

- `?first` (for example `localhost:3123/?first`) shows the first visit again: it clears the welcome card flag and the orange dots, starts Waste and new work fresh with no past chats, then removes itself from the address bar. Offline replay is left as it is.
- `?passcode=<code>` fills in the passcode on the unlock page, for a link you share. The person still presses Open. Anyone with the link can get in, so share it only with people who should.
