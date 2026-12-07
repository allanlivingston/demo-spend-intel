# About this demo

What this app does, who it is for, and why it works the way it does. The "Ask about this demo" chat answers from this file only.

## What problem does this solve, and for whom?
It's for the admin who rolled out Claude and now gets the call from Finance asking why the bill went up. A lot of the spend isn't people typing anymore. It's Claude Code subagents, connectors and scheduled runs, and those can run up a bill without anyone noticing. The usual answer is a monthly limit per person, which mostly cuts off your busiest engineers while a stuck agent keeps spending under everyone's limit. What the admin actually needs to know is where the month will land, why, and what to do about it. We'd start with companies of 500 or more seats on usage-based billing that use Claude Code heavily and already set limits.

## What does the app do?
It tells you where each team's spend will land against its budget, and splits any gap into waste to fix and new work worth funding. Claude drafts each fix and each funding request, and nothing changes until you approve it.

## Why slow spend instead of cutting people off?
Because a hard limit stops someone completely, usually late in the month, and usually the person doing the most work. We'd rather spread a small slowdown over the whole month. Some runs move to a cheaper model, some wait a little and some are held for a few hours, and the spend with the least evidence of results goes first while work that's paying off is protected longest. If demand really does outrun the budget, some work still gets slowed, just less, later and more evenly than with a cutoff. Slowing only buys time, though, and what actually solves it is fixing the waste and funding the work that's paying off.

## What are the steps?
Start with the headline, which tells you what needs doing. The button next to the figures is always your next step, which starts as Fix all the waste and then becomes Ask for $6,100. For the waste, Claude drafts each change, like stopping a Jira link from retrying a broken call, and you apply them (a code fix in another team's repo goes to that team instead). Then you send the budget owner a short request for the new engineers' work. If you'd rather watch first, Demo walkthrough in the sidebar plays it through for you. In the advanced view, which splits the budget by workstream, you can also approve planned work like a SOC 2 sprint and move unused budget around first.

## How does Claude fit in?
The numbers come from ordinary code, not from the model. That covers the forecasts, the savings and who gets slowed. Claude does the work around them, looking into each problem and drafting the change, and every figure Claude writes is checked against those numbers before you see it. You approve or decline everything. There's one shortcut. While you read, Claude starts drafting the likely next step, and if you go a different way we throw that draft away.

## How do we know it works?
Turn on the advanced view and look at the Health tab, which covers the last six months. It shows how often the month ended inside the forecast range and how close it came to budget. It also shows how much budget moved between workstreams, and merged PRs and passing tests per $1,000.

## How do we know Claude's answers are right?
Every figure Claude writes has to match a number our code computed, or it gets one corrected retry and then we show a recorded answer instead. We also built an eval of 72 questions an admin might ask, aimed at the ways chat assistants usually go wrong, like made-up figures, half answers, false premises, caving when you push back, or claiming to have done something it didn't. Rule checks and a second Claude model grade each answer on facts, plain words and sticking to the numbers. The first run passed 43%, and fixing what it found got us to 83% across three runs of every question. Then we moved the answering rules out of one long prompt and into the tools themselves, which got us to 89% with faster answers. The version running now passes 86% of the questions we hold back from tuning.

## Why a chat instead of a dashboard?
Because a dashboard leaves you to work out what to do, and the admin needs a decision. It's a directed chat. Claude knows what a good month looks like (waste fixed, the work that's paying off funded, the team on budget, nobody cut off) and walks you there one decision at a time. The headline says where you're going, and the button next to the figures is always the next step, so the tabs and questions are there to check a decision before you make it, not to browse. The forecast, budget and chart stay pinned at the top and move the moment you apply a change.

## Will the recommendations stay the same as models get better?
No. This month's fixes (stopping a retry loop, moving background work to a cheaper model, fixing a broken cache) are the kind platforms will handle on their own, and Claude will find waste and value no one wrote a rule for. So we ask the admin for what lasts: the budget, what to protect, what needs their sign-off, and whether the spend is producing results. Today you approve each change, your declines and approvals become rules for next month, and over time you'd set that intent once and review the exceptions.

## What do the confidence levels mean?
High, Medium or Low. Fixes are usually High, because the spend produced nothing. For funding it depends on the evidence. Usage alone is Low, merged PRs or a team report make it Medium, and code that's still in place after 30 days makes it High.

## How is privacy handled?
We read billing, usage and cache data, never the prompts themselves. Admins see each person's spend and limit, which they can already see in the Claude Enterprise console. Results like merged PRs and passing tests are counted per team and per piece of work, not per person, because people reasonably worry about being measured one by one.

## Why would a customer trust Anthropic to pace its spend?
That's the biggest risk, since customers may distrust a vendor pacing its own revenue. So every change shows its numbers and waits for the admin's approval, and the forecast shows a range until it has proven accurate. The smaller risks have direct fixes. A move to a cheaper model is rolled back fast if it ends up retrying and costing more, and every applied change can be undone. Spend is shown per person but results are judged by team. By default the app uses usage data only, and code repository data is opt-in, for zero data retention and compliance.

## What's real and what's simulated?
The engine, the forecasts, the savings, the checks and the Claude agents are all real. The spend data is a made-up month for three teams. Sending fixes to owners and the budget owner's approval are simulated and logged in Activity, and nothing leaves the app. When the app is live, Claude (Haiku, as structured output) words the suggested rules, and in Offline replay a fixed template does. Either way, the app decides what a rule covers and applies it.

## What are the scenarios?
Waste and new work is the default, where you fix the waste and then fund the new engineers. In Normal month every team is on budget. Agents wasting spend has $10,800 of waste from agents that a per-person limit would never catch. New engineers ramping has 14 new engineers whose work is paying off.

## What is the advanced view?
It's in the ··· menu. It adds Workstreams (the budget split by piece of work), Health (the last six months) and an Activity tab, which is also in the sidebar. It also lets Claude move unused budget between workstreams.

## What research backs this up?
The cost side comes from a 2026 Capgemini survey of 500 executives. Nearly six in ten had AI costs come in much higher than expected, and only 56% were fully confident forecasting them. When they overspent, 53% tightened budgets or controls, and only one in five rethought their tools, models or model routing. Return on AI is also hard to prove, so even a better-than-random sense of what pays off is a real step forward. And spreading a budget over a period is how Google, Microsoft and OpenAI already keep ad spend on target.

## How do companies handle AI cost overruns today?
Mostly by tightening limits. In Capgemini's The cost of intelligence (500 senior executives, September 2026), 53% of companies that overspent tightened budgets or controls or cut scope, and only one in five changed tools, models or model routing. Six in ten don't have a complete view of their AI costs. The FinOps Foundation's 2026 survey found 98% of FinOps teams now manage AI spend, and their biggest AI problem is seeing the costs, followed by working out the return. We built this to give them a forecast and fix the cause, rather than just tighten limits again.

## Is AI ROI really that hard to measure?
Yes. Infosys found about two-thirds of organizations struggle to measure the return on AI (January 2026). McKinsey's State of AI 2026 found only 37% see AI adding to profit, even though 80% say it makes them personally more productive. Capgemini found that even companies tracking AI spend can tie only 45% of it to proven value. So we don't wait for exact ROI, and start instead from known waste patterns and early signals like merged pull requests and passing tests, getting sharper as results come in.

## Why borrow pacing from advertising?
Ad platforms deal with the same problem of uneven spend against a fixed budget. Google Ads spreads a campaign budget evenly over its run and caps a month at about 30 days of the daily budget, letting single days run above or below. Microsoft Advertising adjusts pacing through the day to keep delivery even, and OpenAI's ads manager slows delivery when a campaign is spending ahead of pace. Research on ad pacing compares slowing bids with skipping some auctions, which is a lot like our cheaper model, wait and hold steps. Once advertisers could see their returns, budgets grew, and we're hoping for the same here.

## What does Anthropic recommend for Claude spend?
Anthropic's Claude Enterprise consumption guide says to start caps conservatively, use group limits as a starting point, override for individuals, and review them weekly during rollout. It also says to raise a limit when the usage report shows high-value work, because "members at their limit are often your top adopters." Admins can get alerts at 75% and 90% of an organization limit, and a member who hits their limit can't use Claude, Cowork or Claude Code until the next billing period unless an admin raises it. The guide also notes Claude Code and Cowork use tokens much faster than chat. We follow that advice, and the app does the reviewing and tuning for the admin.

## Are runaway agents a real cost problem?
It looks that way, though some of the figures are secondhand. EY's US AI Pulse survey (July 2026) found 82% of leaders investing in AI are worried about token costs. A Gartner survey reported only 44% of organizations have financial guardrails for AI, and one industry survey found one in five companies running agents can't stop a runaway agent's spending in real time. Retry loops show up by name in published agent incident reports. That's why the app looks for agent waste that per-person limits miss, and a saved rule can limit runaway retries without asking.

## Why does the prompt cache matter so much?
On Anthropic's pricing, reading a prompt from the cache costs a tenth of the normal input price. So when something breaks the cache, like a hook that puts the date at the top of every session, the same work suddenly costs a lot more. A per-person limit won't show you that, but the cache usage numbers do, without reading any prompts.

## How would you validate it?
Over 16 weeks. First, interview 5 to 8 platform owners to check that limits really do block valuable work. Then, on 5 to 10 design partners' past data, check that the day-15 forecast has at least 30% less error than a straight line, and that at least 30% of overspend is fixable waste. A pilot in weeks 4 to 8 looks for admins accepting half the recommendations and 60% of them acting weekly. A beta in weeks 9 to 16 checks that fixes deliver at least 80% of their predicted savings, hard cap use falls 30%, 80% of agent spend runs under approved policies, and 70% of admins still act weekly. If fewer than half of admins act weekly, we'd stop and fold the forecast into existing reports instead.

## What would product-market fit (PMF) look like?
Platform owners stop reaching for hard limits first. They trust it: 70% of accounts let accepted policies apply without asking, and Finance uses the forecast, which lands within 10% for 80% of teams by day 15. And they change how they work: hard cap use stays down at least 30%, and admins spend under 30 minutes a month managing spend.

## Where would it be in six months?
Teams with proof of results move budget automatically, and admins handle the exceptions. Agents pick their model and effort by expected return.

## What isn't possible yet?
Two things. Claude Code's contribution metrics tie spend to merged PRs, but proving business value, and measuring work outside Claude Code, isn't possible yet. Until it is, Smart Reports and the admin's budget approvals are the value signal. And nobody can know an agent run's cost in advance, so the forecast shows a range instead of a single figure.

## What would come next?
Next we'd connect real billing and usage data and pull in results from Jira and code history. We'd also move the budget owner's approval into the app, and add alerts that open this conversation already focused on the problem.

## How does it learn what I prefer?
Declining a suggestion is one click, and the card keeps an Undo. Claude then asks why, with one-tap reasons. If the reason will still be true next month, like "The team needs it" or "It's planned work", Claude offers to keep it as a rule, such as "For Platform Engineering, don't suggest moving routine work to a cheaper Claude model." Otherwise the suggestion just comes back next month. When you apply a fix you could have made on your own, it offers a rule for next month, set to Ask me first unless you pick Apply without asking. Nothing becomes a rule until you save it. Claude words the rule, and the app sets what it covers and checks the wording (right team, short, plain), falling back to its own wording if a check fails. Each rule has one of three levels, Apply without asking, Ask me first or Don't suggest, which match the always allow, always ask and deny permission levels in Claude Code and Managed Agents. Rules are stored as data and applied by the app, so the model doesn't have to remember them. You'll find them at the top of Activity, where you can change or remove them. They carry over when you try another situation, and Reset demo clears them.

## Does it get better over time?
It has to, because the spend it controls compounds: more people, more agents, agents starting agents, and new kinds of waste turn up faster than anyone writes rules. Today your declines and applies can become rules for next month, and confidence rises as the evidence comes in (merged PRs, then code that's still in place after 30 days). Built out, every fix and funding call would be checked against what actually happened, the forecast would learn each team, and a kind of waste found in one account would become a check for all, so your time per month falls as the spend grows. Mistakes compound too, which is why nothing becomes a rule until you save it and every rule reports what it did.
