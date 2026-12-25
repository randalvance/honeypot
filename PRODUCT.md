# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

One developer, working solo, running their own dark factory against their own GitHub repos. They assign tasks to agents or issue a command, go back to other work, and check in on long runs between tasks. No second audience is confirmed: nobody else looks at the board or the factory.

## Product Purpose

Honeypot is an agentic software factory. The developer gives the companion a task, or assigns a ready task to an agent and lets the board's factory start it. The companion picks a playbook for a task, and agents do the work through a workflow, handing it from step to step until the run reaches done or fails. Success is a task turning into committed, reviewed software work with the human only deciding at the start and reviewing at the end.

## Positioning

Two doors, both a person's decision. A person commands through the companion, or assigns a task to an agent on a board whose factory is on. Nothing else starts work: issue text never does. Playbooks, workflows, agents, runs and handoffs are all visible, and configurable, but never operated by hand mid-run.

## Operating Context

- Projects own one or more GitHub repos, plus context entries that every agent reads.
- A task mirrors a GitHub issue. A sync copies issues one way, from GitHub, and nothing is written back. A board works out a task's status from the issue: closed is done, and the issue's labels name the other columns.
- Agents run on the Claude Agent SDK with their own system prompt, skills (Agent Skills folders), MCP servers and markdown memory.
- Each run works in its own git worktree and branch. Two runs never share a checkout.
- Every state change is an appended event in a local SQLite file; the UI's views are replayable from the event log, including after a server restart.
- The app runs locally: a Hono server and a React web shell on localhost, one install per machine.

## Capabilities and Constraints

- Vocabulary is fixed by docs/domain.md and used verbatim: dark factory, companion, agent, agent profile, project, artifact, context, task, playbook, workflow, step, outcome, transition, run, handoff, board, factory, pickup, queue. No synonyms in UI copy.
- Rules the model enforces, and the UI must show where they bind: a project has at least one repo; a workflow's entry step and every transition endpoint exist; every step has an outgoing transition and is reachable from the entry; at most one transition per step and outcome; a playbook has a brief for every step in its workflow; a run is at one step at a time and moves only along defined transitions; a factory starts a run only for a task a person assigned, whose issue is open and in ready, and only below its run limits.
- Task statuses: backlog, ready, in_progress, in_review, done. Run states: running at a step, waiting on the owner, succeeded, failed with a reason.
- Local and single-user: no accounts, no sharing, no tenancy. The UI never implies multi-user features.
- Dark only: no light theme is planned.
- A factory's fix rounds (two to start) bound how many times a step can send the work back. Past them the task is blocked, so a review loop always ends.

## Brand Commitments

- Name: Honeypot. The product's own metaphor (companion, agents, playbooks, workflows, factories) is the voice, used plainly, without irony.
- Design system: Primepaw (design-system/README.md, published at https://claude.ai/artifact/5H2XcnffC5FCoSaVbk7TEF) is binding for every surface: its components in libs/ui, its tokens, and its themes.
- Design goes to the prototype under apps/prototype first, then is applied to the real app under apps/web. Design critique runs against the prototype.
- Open: the design system and the prototype call the product Primepaw and use their own words (workspace, thread, Triage). Which name and which words the product uses is undecided.

## Evidence on Hand

- docs/domain.md: the glossary, data shape and rules.
- README.md and docs/adr/0001-stack.md: the stack and how to run it.
- design-system/: the brand book, tokens.json, and a guideline and preview per component.
- apps/prototype: every screen on mock data, with its Playwright tests in five themes.
- Absent, never to be fabricated: customers, testimonials, benchmarks, pricing, a logo beyond the zap glyph.

## Product Principles

1. A person decides what work starts. Work starts from a command to the companion or from a person's assignment that a factory picks up; every other surface observes or prepares, and nothing a person did not decide, such as an issue's text, starts work.
2. Every state is an event. What a screen shows must be reconstructible from the event log, so screens show sequence numbers, times and handoffs rather than inferred summaries.
3. The vocabulary is the interface. Domain words appear verbatim, and each rule is shown at the place it binds, as the rule itself.
4. Isolation is visible. Worktrees, branches and per-run artifacts are shown, not hidden, because they are what makes parallel runs safe.
5. One operator's tool. Density and precision over onboarding; no accounts, sharing or tenancy anywhere.
