import { href } from "@/lib/router";

import type {
	ApprovalItem,
	ChatMessage,
	Decision,
	Factory,
	FactoryCard,
	InboxItem,
	InboxSource,
	InboxTab,
	McpServer,
	MessagePart,
	QuestionItem,
	RequestAnswers,
	RequestItem,
	Thread,
	UpdateItem,
	UpdateOutcome,
} from "./types";

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const now = Date.now();

/** How long a decision is held back so it can be undone. */
export const UNDO_MS = 5000;
/** Rows shown before "Load older" on the Updates and Done tabs. */
export const PAGE_SIZE = 12;

/* ── Helpers ──────────────────────────────────────────────────────────── */

export const isRequest = (item: InboxItem): item is RequestItem =>
	item.kind !== "update";
/** Waiting on you: listed under "Needs you" and counted in the sidebar. */
export const needsYou = (item: InboxItem): item is RequestItem =>
	isRequest(item) && (item.status === "open" || item.status === "failed");
/** Not finished yet: still open, or decided and on its way to the agent. */
export const isLive = (item: InboxItem): item is RequestItem =>
	isRequest(item) && item.status !== "answered" && item.status !== "withdrawn";

export const tabOf = (item: InboxItem): InboxTab =>
	item.kind === "update" ? "updates" : needsYou(item) ? "needs" : "done";
export const inboxHref = (item: InboxItem) =>
	href({ name: "inbox", tab: tabOf(item), id: item.id });

export const sourceKey = (s: InboxSource) =>
	s.type === "thread"
		? `thread:${s.threadId}`
		: s.type === "card"
			? `card:${s.cardId}`
			: s.type === "factory"
				? `factory:${s.factoryId}`
				: `mcp:${s.mcpServerId}`;

const sameSource = (a: InboxSource, b: InboxSource) =>
	sourceKey(a) === sourceKey(b);

/** Does this request stop that source, directly or as one of the things it blocks? */
export const touches = (item: RequestItem, source: InboxSource) =>
	sameSource(item.source, source) ||
	(item.kind === "blocker" &&
		(item.blocking ?? []).some((b) => sameSource(b, source)));

/** The request a card or thread is waiting on, if any. */
export const requestFor = (items: InboxItem[], source: InboxSource) =>
	items.find((i): i is RequestItem => needsYou(i) && touches(i, source));

/** A card as the board shows it: the request it waits on, and whether its agent is working right now. */
export function cardState(
	items: InboxItem[],
	factoryId: string,
	card: FactoryCard,
) {
	const request = requestFor(items, {
		type: "card",
		factoryId,
		cardId: card.id,
	});
	return { request, active: !!card.active && !request && !card.stopped };
}

/** Why a live request no longer matters, or null while its source is still there. */
export function goneReason(
	source: InboxSource,
	threads: Thread[],
	factories: Factory[],
	servers: McpServer[],
): string | null {
	switch (source.type) {
		case "thread":
			return threads.some((t) => t.id === source.threadId)
				? null
				: "The thread was deleted.";
		case "card": {
			const factory = factories.find((f) => f.id === source.factoryId);
			if (!factory) return "The factory was deleted.";
			return factory.cards.some((c) => c.id === source.cardId)
				? null
				: "The card was removed.";
		}
		case "factory":
			return factories.some((f) => f.id === source.factoryId)
				? null
				: "The factory was deleted.";
		case "mcp":
			return servers.some((m) => m.id === source.mcpServerId)
				? null
				: "The server was removed.";
	}
}

/** A few words for a decision, for toasts and announcements. */
export function decisionLabel(decision: Decision): string {
	switch (decision.type) {
		case "answer":
		case "reply":
			return "Answer sent";
		case "approve":
			return "Approved";
		case "request-changes":
			return "Changes requested";
		case "allow":
			return "Allowed";
		case "deny":
			return "Denied";
		case "retried":
			return "Retry worked";
		case "fixed":
			return "Fixed";
		case "stop":
			return "Task stopped";
	}
}

/* ── Needs you ────────────────────────────────────────────────────────── */

const card = (factoryId: string, cardId: string): InboxSource => ({
	type: "card",
	factoryId,
	cardId,
});
const thread = (threadId: string): InboxSource => ({
	type: "thread",
	threadId,
});

const giftCardPlan = `**Goal:** show a gift card's balance on the payment step before the customer applies it.

1. Add \`GET /api/gift-cards/:code/balance\` to the storefront BFF. It proxies the payments service and caches for 30 seconds.
2. Add a \`GiftCardBalance\` component under the code field. It shows the balance, or "This code isn't valid".
3. Rate-limit lookups to 5 per minute per session, to stop code guessing.
4. Playwright test: a valid code, an invalid code and a rate-limited session.

**Files:** \`app/api/gift-cards/[code]/balance/route.ts\`, \`components/checkout/gift-card-field.tsx\`, \`e2e/gift-card.spec.ts\`

**Not in this change:** partial redemption, which needs a payments API change.`;

const giftCardPlanV2 = `**Goal:** show a gift card's balance on the payment step before the customer applies it.

1. Add \`GET /api/gift-cards/:code/balance\` to the storefront BFF. It proxies the payments service **with no cache**, so the balance is never stale at checkout.
2. Add a \`GiftCardBalance\` component under the code field. It shows the balance, or "This code isn't valid".
3. Rate-limit lookups to 5 per minute per session, to stop code guessing.
4. Playwright test: a valid code, an invalid code and a rate-limited session.

**Changed since the first plan:** dropped the 30-second cache. The payments service answers in about 40ms, so the lookup stays fast without it.`;

const requests: RequestItem[] = [
	{
		id: "in-sentry",
		kind: "blocker",
		title: "The Sentry MCP server is failing",
		source: { type: "mcp", mcpServerId: "mcp-sentry" },
		workspaceId: "ws-api",
		createdAt: now - 2 * DAY - 10 * MIN,
		status: "open",
		body: "Its auth token expired. Agents in **Orders API** can't read errors or traces until it reconnects, so everything that needs Sentry has stopped.",
		error: "401 Unauthorized: token expired",
		blocking: [
			card("fac-api", "card-paw-88"),
			card("fac-api", "card-paw-93"),
			card("fac-api", "card-paw-80"),
			thread("t-sentry-triage"),
		],
		attempts: 1,
		fix: {
			label: "Open Sentry server",
			href: href({ name: "mcp", id: "mcp-sentry" }),
		},
	},
	{
		id: "in-pr-1420",
		kind: "blocker",
		title: "Reviewer can't open PR #1420",
		source: thread("t-auth-pr-review"),
		workspaceId: "ws-api",
		agentId: "reviewer",
		createdAt: now - DAY - 2 * HOUR,
		status: "open",
		body: "The pull request lives in a fork the agent has no access to. Push the branch to `primepaw/api`, or give the agent access to the fork, then retry.",
		error: "GitHub API: 404 Not Found\nGET /repos/primepaw/api/pulls/1420",
		attempts: 2,
		lastAttemptAt: now - DAY - HOUR,
	},
	{
		id: "in-react-merge",
		kind: "approval",
		title: "Merge the React 19.3 upgrade?",
		source: card("fac-storefront", "card-react-19"),
		workspaceId: "ws-web",
		agentId: "reviewer",
		createdAt: now - 3 * HOUR - 5 * MIN,
		status: "open",
		subject: {
			type: "merge",
			merge: {
				branch: "chore/react-19-3",
				commits: 3,
				files: 14,
				additions: 212,
				deletions: 187,
				checks: [
					{ name: "typecheck", status: "passed", duration: "48s" },
					{ name: "unit", status: "passed", duration: "2m 14s" },
					{ name: "e2e", status: "passed", duration: "6m 02s" },
					{ name: "a11y", status: "passed", duration: "1m 31s" },
					{ name: "bundle size", status: "passed", duration: "22s" },
				],
				changes: [
					{
						path: "src/app/checkout/payment-form.tsx",
						additions: 48,
						deletions: 61,
					},
					{
						path: "src/lib/use-optimistic-cart.ts",
						additions: 37,
						deletions: 12,
					},
					{ path: "pnpm-lock.yaml", additions: 64, deletions: 58 },
					{ path: "package.json", additions: 6, deletions: 6 },
				],
			},
		},
	},
	{
		id: "in-currency-tests",
		kind: "blocker",
		title: "Tests still fail for the currency switcher",
		source: card("fac-storefront", "card-currency"),
		workspaceId: "ws-web",
		agentId: "tester",
		createdAt: now - 2 * HOUR - 10 * MIN,
		status: "open",
		body: "Tester fixed the rounding and the unit tests pass, but one e2e test still fails on the JPY path. It has tried three fixes and stopped to avoid guessing.",
		error:
			"FAIL e2e/currency.spec.ts > switches to JPY\n  expected '¥4,200' but received '¥4,200.00'",
		attempts: 3,
		lastAttemptAt: now - 2 * HOUR - 10 * MIN,
		script: {
			failNextRetry: true,
			retryError:
				"FAIL e2e/currency.spec.ts > switches to JPY\n  expected '¥4,200' but received '¥4,200.0'\n  (Intl.NumberFormat ignored maximumFractionDigits: the test runner is on Node 20)",
		},
	},
	{
		id: "in-pagination",
		kind: "question",
		title: "Three decisions before Coder paginates /orders",
		source: card("fac-api", "card-paw-84"),
		workspaceId: "ws-api",
		agentId: "coder",
		createdAt: now - HOUR - 40 * MIN,
		status: "open",
		body: "The plan says “cursor pagination” but leaves these open. Each one changes the response shape, so Coder stopped before writing the handler.",
		questions: [
			{
				id: "cursor",
				prompt: "What should the cursor be?",
				type: "single",
				options: [
					{
						id: "opaque",
						label: "Opaque token",
						description:
							"Base64 of (created_at, id). Clients can't build one, so we can change it later.",
					},
					{
						id: "id",
						label: "The last order's id",
						description:
							"Simple and readable, but locks us into sorting by id.",
					},
				],
			},
			{
				id: "endpoints",
				prompt: "Which endpoints move to cursors in this change?",
				type: "multi",
				options: [
					{
						id: "orders",
						label: "GET /orders",
						description: "The slow one: 2.1M rows for the largest customer.",
					},
					{ id: "items", label: "GET /orders/:id/items" },
					{
						id: "refunds",
						label: "GET /refunds",
						description: "Shares the pagination helper.",
					},
				],
			},
			{
				id: "page-size",
				prompt: "What should the default and maximum page size be?",
				type: "text",
			},
		],
		script: { failFirstSend: true },
	},
	{
		id: "in-orders-index",
		kind: "question",
		title: "Who should restore the dropped index on orders?",
		source: thread("t-orders-latency"),
		workspaceId: "ws-api",
		agentId: "researcher",
		createdAt: now - 55 * MIN,
		status: "open",
		questions: [
			{
				id: "owner",
				prompt: "Who should restore the index?",
				type: "single",
				options: [
					{
						id: "coder",
						label: "Send it to Coder now",
						description:
							"A new migration recreates the index concurrently. p95 should recover in about 10 minutes.",
					},
					{
						id: "fold",
						label: "Fold it into the fulfillment work",
						description:
							"PAW-88 already touches this table. One migration, but p95 stays at 900ms until it ships.",
					},
				],
			},
		],
	},
	{
		id: "in-gift-card-plan",
		kind: "approval",
		title: "Approve the plan for the gift card balance check?",
		source: card("fac-storefront", "card-gift-card"),
		workspaceId: "ws-web",
		agentId: "planner",
		createdAt: now - 38 * MIN,
		status: "open",
		subject: { type: "plan", plan: giftCardPlan },
	},
	{
		id: "in-rate-limit",
		kind: "question",
		title: "Six decisions before Planner designs rate limiting",
		source: thread("t-rate-limit"),
		workspaceId: "ws-api",
		agentId: "planner",
		createdAt: now - 20 * MIN,
		status: "open",
		questions: [
			{
				id: "algorithm",
				prompt: "Which algorithm?",
				type: "single",
				options: [
					{
						id: "bucket",
						label: "Token bucket",
						description: "Allows short bursts. What Stripe and GitHub use.",
					},
					{
						id: "window",
						label: "Sliding window",
						description: "Stricter and easier to explain in the docs.",
					},
				],
			},
			{
				id: "keys",
				prompt: "What do we limit by?",
				type: "multi",
				options: [
					{ id: "api-key", label: "API key" },
					{
						id: "org",
						label: "Organization",
						description: "Stops one customer spreading load across many keys.",
					},
					{
						id: "ip",
						label: "IP address",
						description: "Only useful for unauthenticated routes.",
					},
				],
			},
			{
				id: "limits",
				prompt: "What are the limits for each plan?",
				type: "text",
			},
			{
				id: "over",
				prompt: "What happens to a request over the limit?",
				type: "single",
				options: [
					{
						id: "429",
						label: "429 with Retry-After",
						description: "The standard answer. Clients must handle it.",
					},
					{
						id: "queue",
						label: "Queue it for up to 2 seconds",
						description:
							"Smoother for clients, but ties up gateway connections.",
					},
				],
			},
			{
				id: "exempt",
				prompt: "Who is exempt?",
				type: "multi",
				options: [
					{ id: "internal", label: "Internal services" },
					{
						id: "partners",
						label: "Launch partners",
						description: "The four partners going live on the 18th.",
					},
					{ id: "health", label: "Health checks and webhooks" },
				],
			},
			{
				id: "rollout",
				prompt: "How should it roll out?",
				type: "single",
				options: [
					{
						id: "shadow",
						label: "Shadow mode for a week",
						description: "Log what would be limited and block nothing.",
					},
					{ id: "enforce", label: "Enforce from day one" },
				],
			},
		],
	},
	{
		id: "in-preview-stacks",
		kind: "approval",
		title: "Allow deleting 12 preview stacks in staging?",
		source: thread("t-preview-cleanup"),
		workspaceId: "ws-infra",
		agentId: "coder",
		createdAt: now - 12 * MIN,
		status: "open",
		subject: {
			type: "tool",
			name: "aws_delete_stacks",
			title: "Delete CloudFormation stacks",
			reason:
				"Coder wants to delete the 12 preview stacks whose pull requests closed more than 14 days ago.",
			input: {
				region: "us-east-1",
				account: "staging",
				stacks: [
					"preview-pr-1361",
					"preview-pr-1368",
					"preview-pr-1372",
					"preview-pr-1379",
					"preview-pr-1385",
					"preview-pr-1390",
					"…6 more",
				],
				count: 12,
			},
		},
	},
];

/* ── Arrivals: items that turn up while you use the app ───────────────── */

export interface Arrival {
	/** Milliseconds after the app loads. */
	after: number;
	item: RequestItem;
	/** Appended to the source thread when the item arrives. */
	message?: Omit<ChatMessage, "id" | "createdAt">;
}

export const arrivals: Arrival[] = [
	{
		after: 20_000,
		item: {
			id: "in-address-provider",
			kind: "question",
			title: "Which address provider should checkout use?",
			source: card("fac-storefront", "card-address"),
			workspaceId: "ws-web",
			agentId: "coder",
			createdAt: 0,
			status: "open",
			body: "The plan says “use an autocomplete API” without naming one. All three have SDKs; they differ in price and coverage.",
			questions: [
				{
					id: "provider",
					prompt: "Which provider?",
					type: "single",
					options: [
						{
							id: "google",
							label: "Google Places",
							description: "Best coverage. About $17 per 1,000 sessions.",
						},
						{
							id: "mapbox",
							label: "Mapbox",
							description: "About $7 per 1,000. Weaker outside the US and EU.",
						},
						{
							id: "loqate",
							label: "Loqate",
							description:
								"Verifies deliverability too. Needs an annual contract.",
						},
					],
				},
			],
		},
	},
	{
		after: 75_000,
		item: {
			id: "in-e2e-runs",
			kind: "approval",
			title: "Allow running the e2e workflow 20 times?",
			source: thread("t-flaky-checkout"),
			workspaceId: "ws-web",
			agentId: "tester",
			createdAt: 0,
			status: "open",
			subject: {
				type: "tool",
				name: "run_ci_workflow",
				title: "Run CI workflow",
				reason:
					"Tester wants 20 runs on the fix branch to confirm the flake is gone. That is about 2 hours of CI minutes.",
				input: {
					workflow: "e2e.yml",
					ref: "fix/flaky-checkout",
					runs: 20,
					filter: "checkout.spec.ts",
				},
			},
		},
		message: {
			role: "assistant",
			parts: [
				{
					type: "text",
					text: "**Tester** reproduced it with a throttled network and changed the test to wait for the `tax` response. It passes 10 of 10 locally. To be sure the flake is gone on CI it wants to run the workflow 20 times.",
				},
				{ type: "request", itemId: "in-e2e-runs" },
			],
		},
	},
];

/** The revised plan that comes back after "Request changes" on a plan. */
export function revisedPlan(item: ApprovalItem): ApprovalItem {
	const revision = (item.revision ?? 1) + 1;
	return {
		...item,
		id: `${item.id.replace(/-v\d+$/, "")}-v${revision}`,
		title: item.title.replace(
			/^Approve the (revised )?plan/,
			"Approve the revised plan",
		),
		createdAt: Date.now(),
		status: "open",
		decision: undefined,
		decidedAt: undefined,
		undoUntil: undefined,
		revision,
		subject: item.id.startsWith("in-gift-card-plan")
			? { type: "plan", plan: giftCardPlanV2 }
			: item.subject,
	};
}

/* ── Updates ──────────────────────────────────────────────────────────── */

let updateSeq = 0;
const update = (
	ago: number,
	outcome: UpdateOutcome,
	source: InboxSource,
	workspaceId: string,
	title: string,
	body: string,
	extra: Partial<UpdateItem> = {},
): UpdateItem => ({
	id: `up-${++updateSeq}`,
	kind: "update",
	outcome,
	source,
	workspaceId,
	title,
	body,
	createdAt: now - ago,
	read: true,
	...extra,
});

const gone = (factoryId: string, ref: string): InboxSource =>
	card(factoryId, `gone-${ref}`);

const updates: UpdateItem[] = [
	update(
		40 * MIN,
		"recovered",
		card("fac-storefront", "card-flaky-checkout"),
		"ws-web",
		"Tester recovered from a failed install",
		"`pnpm install` timed out against the registry. Tester retried from the offline cache and carried on with the fix.",
		{ agentId: "tester", read: false },
	),
	update(
		2 * HOUR,
		"merged",
		gone("fac-api", "PAW-79"),
		"ws-api",
		"Coder merged request IDs into error responses",
		"PAW-79 is on `main`. Every 4xx and 5xx body now carries `request_id`, and the docs show how to quote it to support.",
		{
			agentId: "coder",
			read: false,
			sourceLabel: "PAW-79 · Add request IDs to error responses",
		},
	),
	update(
		3 * HOUR,
		"recovered",
		card("fac-storefront", "card-flaky-checkout"),
		"ws-web",
		"Tester recovered from a browser crash",
		"Chromium ran out of memory during the e2e run. Tester restarted it with one worker and continued.",
		{ agentId: "tester" },
	),
	update(
		5 * HOUR,
		"finished",
		thread("t-settings-dark-mode"),
		"ws-web",
		"Dark mode for the settings page is done",
		"PR #1431 adds an Appearance section with System, Light and Dark. Reviewer approved it with one nit, which Coder addressed.",
		{ agentId: "coder", read: false },
	),
	update(
		DAY + HOUR,
		"paused",
		{ type: "factory", factoryId: "fac-design" },
		"ws-design",
		"Design System paused itself",
		"It reached its daily budget of $20 with three cards still in Todo. Turn it back on from the board when you want it to continue.",
	),
	update(
		DAY + 6 * HOUR,
		"finished",
		thread("t-terraform-drift"),
		"ws-infra",
		"Found who changed the staging RDS instance",
		"Storage autoscaling did, not a person. Researcher suggests `ignore_changes = [allocated_storage]`.",
	),
	update(
		2 * DAY + 3 * HOUR,
		"drained",
		{ type: "factory", factoryId: "fac-api" },
		"ws-api",
		"Orders API emptied its Todo column",
		"All six cards were picked up. Add cards, or it will pull the next issues from Jira project PAW on Monday.",
	),
	// Older history, enough to page through.
	...(
		[
			[
				3,
				"merged",
				"fac-storefront",
				"#1415",
				"ws-web",
				"coder",
				"Coder merged skeleton loaders for the product grid",
				"Layout shift on the category page dropped from 0.21 to 0.03.",
			],
			[
				3,
				"finished",
				"t-onboarding-copy",
				"",
				"ws-web",
				"coder",
				"Onboarding empty states are written",
				"Six empty states, each with a one-line next step. They are in `content/onboarding.ts`.",
			],
			[
				4,
				"merged",
				"fac-api",
				"PAW-77",
				"ws-api",
				"coder",
				"Coder merged the orders service split",
				"Reads and writes are separate packages now. No API change.",
			],
			[
				4,
				"recovered",
				"fac-api",
				"PAW-77",
				"ws-api",
				"tester",
				"Tester recovered from a locked test database",
				"A previous run left a migration lock. Tester cleared it and reran the suite.",
			],
			[
				5,
				"merged",
				"fac-storefront",
				"#1409",
				"ws-web",
				"coder",
				"Coder merged the cookie banner fix",
				"The banner no longer covers the checkout button on small screens.",
			],
			[
				5,
				"drained",
				"fac-storefront",
				"",
				"ws-web",
				"",
				"Storefront emptied its Todo column",
				"All four cards were picked up. Three new issues are labelled `factory` and will be pulled next.",
			],
			[
				6,
				"merged",
				"fac-api",
				"PAW-74",
				"ws-api",
				"coder",
				"Coder merged webhook retries with backoff",
				"Failed deliveries retry at 1, 5 and 30 minutes, then go to the dead-letter queue.",
			],
			[
				6,
				"finished",
				"t-ci-cache",
				"",
				"ws-infra",
				"coder",
				"CI installs are cached",
				"The install step went from 3m 02s to 24s on a warm cache.",
			],
			[
				7,
				"paused",
				"fac-storefront",
				"",
				"ws-web",
				"",
				"Storefront paused itself",
				"GitHub returned 503 for ten minutes. It resumed on its own once the API recovered.",
			],
			[
				7,
				"merged",
				"fac-storefront",
				"#1402",
				"ws-web",
				"coder",
				"Coder merged saved payment methods",
				"Customers can pick a saved card at checkout. Covered by two new e2e tests.",
			],
			[
				8,
				"recovered",
				"fac-storefront",
				"#1402",
				"ws-web",
				"coder",
				"Coder recovered from a rebase conflict",
				"`main` moved while it worked. It rebased and resolved a conflict in `payment-form.tsx`.",
			],
			[
				9,
				"merged",
				"fac-api",
				"PAW-71",
				"ws-api",
				"coder",
				"Coder merged structured logging",
				"Logs are JSON with `request_id`, `customer_id` and `duration_ms`.",
			],
			[
				9,
				"merged",
				"fac-api",
				"PAW-70",
				"ws-api",
				"coder",
				"Coder merged the health check endpoint",
				"`GET /healthz` checks Postgres and Redis and answers in under 20ms.",
			],
			[
				10,
				"finished",
				"t-button-tokens",
				"",
				"ws-design",
				"researcher",
				"Found 11 hard-coded colors",
				"They are in Button, Badge and Toast. Each is listed with the token that should replace it.",
			],
			[
				11,
				"merged",
				"fac-storefront",
				"#1396",
				"ws-web",
				"coder",
				"Coder merged lazy-loaded product images",
				"Largest Contentful Paint on the category page improved by 0.4s.",
			],
			[
				12,
				"drained",
				"fac-api",
				"",
				"ws-api",
				"",
				"Orders API emptied its Todo column",
				"All five cards were picked up.",
			],
			[
				12,
				"merged",
				"fac-api",
				"PAW-66",
				"ws-api",
				"coder",
				"Coder merged the refund reason codes",
				"Refunds carry one of eight reason codes. The migration backfills `unknown`.",
			],
			[
				13,
				"recovered",
				"fac-api",
				"PAW-66",
				"ws-api",
				"tester",
				"Tester recovered from a flaky network test",
				"One test depended on a public API. Tester replaced the call with a recorded fixture.",
			],
			[
				14,
				"merged",
				"fac-storefront",
				"#1388",
				"ws-web",
				"coder",
				"Coder merged the order history page",
				"Customers see their last 50 orders with status and tracking links.",
			],
			[
				15,
				"paused",
				"fac-api",
				"",
				"ws-api",
				"",
				"Orders API paused itself",
				"It reached its daily budget of $40. It resumed the next morning.",
			],
			[
				16,
				"merged",
				"fac-api",
				"PAW-61",
				"ws-api",
				"coder",
				"Coder merged idempotent refunds",
				"A repeated refund request returns the first result instead of refunding twice.",
			],
			[
				17,
				"merged",
				"fac-storefront",
				"#1380",
				"ws-web",
				"coder",
				"Coder merged the size guide dialog",
				"It opens from the product page and passes the accessibility checks.",
			],
			[
				18,
				"finished",
				"t-terraform-drift",
				"",
				"ws-infra",
				"researcher",
				"Listed unused security groups in staging",
				"14 groups have no attachments. The list is in the thread, oldest first.",
			],
			[
				19,
				"merged",
				"fac-api",
				"PAW-58",
				"ws-api",
				"coder",
				"Coder merged customer-scoped API keys",
				"Keys can be limited to one customer's orders.",
			],
			[
				20,
				"drained",
				"fac-storefront",
				"",
				"ws-web",
				"",
				"Storefront emptied its Todo column",
				"All six cards were picked up.",
			],
			[
				21,
				"merged",
				"fac-storefront",
				"#1371",
				"ws-web",
				"coder",
				"Coder merged the promo code field",
				"One code per order. Invalid and expired codes get separate messages.",
			],
		] as const
	).map(([days, outcome, where, ref, ws, agent, title, body], i) =>
		update(
			days * DAY + (i % 5) * HOUR,
			outcome,
			where.startsWith("t-")
				? thread(where)
				: ref
					? gone(where, ref)
					: { type: "factory", factoryId: where },
			ws,
			title,
			body,
			{ agentId: agent || undefined, sourceLabel: ref ? ref : undefined },
		),
	),
];

/* ── Done: past decisions ─────────────────────────────────────────────── */

let doneSeq = 0;
const base = (
	ago: number,
	source: InboxSource,
	workspaceId: string,
	agentId: string,
	title: string,
	decision: Decision | undefined,
	sourceLabel?: string,
) => ({
	id: `done-${++doneSeq}`,
	title,
	source,
	workspaceId,
	agentId,
	sourceLabel,
	createdAt: now - ago - 25 * MIN,
	status: decision ? ("answered" as const) : ("withdrawn" as const),
	decision,
	decidedAt: now - ago,
});

const pick = (id: string, optionId: string, text = ""): RequestAnswers => ({
	[id]: { optionIds: optionId ? [optionId] : [], text },
});

const decided: RequestItem[] = [
	{
		...base(
			DAY + 2 * HOUR,
			card("fac-api", "card-paw-84"),
			"ws-api",
			"planner",
			"Approve the plan for cursor pagination?",
			{ type: "approve" },
		),
		kind: "approval",
		subject: {
			type: "plan",
			plan: "1. Add a `Page[T]` helper with `next_cursor`.\n2. Move `GET /orders` to it behind `?cursor=`. Keep `?page=` working for one release.\n3. Document the change and add a deprecation header to `?page=`.",
		},
	},
	{
		...base(
			DAY + 5 * HOUR,
			thread("t-terraform-drift"),
			"ws-infra",
			"researcher",
			"Allow reading CloudTrail for the last 30 days?",
			{ type: "allow" },
		),
		kind: "approval",
		subject: {
			type: "tool",
			name: "aws_cloudtrail_lookup",
			title: "Look up CloudTrail events",
			reason:
				"Researcher needs the event history to find who changed the RDS instance.",
			input: { region: "us-east-1", eventName: "ModifyDBInstance", days: 30 },
			output: { events: 2, lastBy: "ops-bot" },
		},
	},
	{
		...base(
			2 * DAY,
			gone("fac-storefront", "#1415"),
			"ws-web",
			"coder",
			"Should skeleton loaders match the grid or be generic?",
			{
				type: "answer",
				answers: pick(
					"shape",
					"grid",
					"Use the real card height so nothing shifts.",
				),
			},
			"#1415",
		),
		kind: "question",
		questions: [
			{
				id: "shape",
				prompt: "Which skeleton shape?",
				type: "single",
				options: [
					{ id: "grid", label: "Match the product grid" },
					{ id: "generic", label: "Generic grey blocks" },
				],
			},
		],
	},
	{
		...base(
			3 * DAY,
			gone("fac-api", "PAW-77"),
			"ws-api",
			"tester",
			"Tests can't reach the test database",
			{ type: "retried", attempts: 2 },
			"PAW-77",
		),
		kind: "blocker",
		body: "A previous run left a migration lock on `orders_test`.",
		error: 'pq: could not obtain lock on relation "schema_migrations"',
		attempts: 2,
	},
	{
		...base(
			3 * DAY + 4 * HOUR,
			gone("fac-storefront", "#1444b"),
			"ws-web",
			"planner",
			"Approve the plan for wishlist sharing?",
			undefined,
			"#1441",
		),
		kind: "approval",
		withdrawnReason: "The card was removed.",
		subject: {
			type: "plan",
			plan: "1. Add a share link to the wishlist page.\n2. Public read-only view at `/w/:token`.\n3. Tokens expire after 30 days.",
		},
	},
	{
		...base(
			4 * DAY,
			thread("t-ci-cache"),
			"ws-infra",
			"coder",
			"Allow force-pushing to release/2.4?",
			{ type: "deny" },
		),
		kind: "approval",
		subject: {
			type: "tool",
			name: "git_push",
			title: "Push to remote",
			reason:
				"Coder wants to rewrite the last commit on the release branch to fix its message.",
			input: { remote: "origin", branch: "release/2.4", force: true },
		},
	},
	{
		...base(
			5 * DAY,
			gone("fac-storefront", "#1409"),
			"ws-web",
			"reviewer",
			"Merge the cookie banner fix?",
			{ type: "approve" },
			"#1409",
		),
		kind: "approval",
		subject: {
			type: "merge",
			merge: {
				branch: "fix/cookie-banner-overlap",
				commits: 1,
				files: 2,
				additions: 14,
				deletions: 9,
				checks: [
					{ name: "unit", status: "passed", duration: "1m 50s" },
					{ name: "e2e", status: "passed", duration: "5m 41s" },
				],
			},
		},
	},
	{
		...base(
			6 * DAY,
			gone("fac-api", "PAW-74"),
			"ws-api",
			"planner",
			"Approve the plan for webhook retries?",
			{
				type: "request-changes",
				note: "Three retries is too few for partners with nightly maintenance. Go to 24 hours before the dead-letter queue.",
			},
			"PAW-74",
		),
		kind: "approval",
		subject: {
			type: "plan",
			plan: "1. Retry failed deliveries at 1, 5 and 30 minutes.\n2. After three failures, move the event to the dead-letter queue.\n3. Add a replay endpoint for support.",
		},
	},
	{
		...base(
			7 * DAY,
			thread("t-onboarding-copy"),
			"ws-web",
			"coder",
			"What tone should the empty states use?",
			{
				type: "reply",
				text: "Plain and short. No exclamation marks, and always say what to do next.",
			},
		),
		kind: "question",
		questions: [
			{
				id: "tone",
				prompt: "What tone should the empty states use?",
				type: "text",
			},
		],
	},
	{
		...base(
			8 * DAY,
			gone("fac-storefront", "#1402"),
			"ws-web",
			"coder",
			"Coder can't rebase saved payment methods onto main",
			{ type: "stop" },
			"#1402",
		),
		kind: "blocker",
		body: "The branch conflicts with the checkout redesign in 9 files.",
		error:
			"CONFLICT (content): Merge conflict in src/app/checkout/payment-form.tsx\n…8 more",
		attempts: 2,
	},
	...(
		[
			[
				9,
				"ws-api",
				"coder",
				"PAW-71",
				"Which log fields are safe to keep?",
				"Drop email and address. Keep customer_id.",
			],
			[
				10,
				"ws-api",
				"planner",
				"PAW-70",
				"Should the health check include Redis?",
				"Yes, but don't fail the check on it. Report it as degraded.",
			],
			[
				11,
				"ws-web",
				"coder",
				"#1396",
				"Lazy-load images above the fold too?",
				"No. The first row loads eagerly.",
			],
			[
				12,
				"ws-api",
				"coder",
				"PAW-66",
				"What are the refund reason codes?",
				"Use the eight from the finance spreadsheet. I pasted them in the ticket.",
			],
			[
				13,
				"ws-web",
				"planner",
				"#1388",
				"How many orders should the history page show?",
				"50, newest first, with a link to export the rest.",
			],
			[
				14,
				"ws-infra",
				"coder",
				"",
				"Which Node version should CI use?",
				"24, the same as the dev container.",
			],
			[
				15,
				"ws-api",
				"coder",
				"PAW-61",
				"What should a repeated refund request return?",
				"The first result, with 200. Not a 409.",
			],
			[
				16,
				"ws-web",
				"coder",
				"#1380",
				"Should the size guide open in a dialog or a new page?",
				"A dialog. Keep the customer on the product page.",
			],
			[
				17,
				"ws-design",
				"researcher",
				"",
				"Audit only components, or pages too?",
				"Components only for now.",
			],
			[
				18,
				"ws-api",
				"planner",
				"PAW-58",
				"Can an API key cover more than one customer?",
				"No. One key, one customer.",
			],
			[
				19,
				"ws-web",
				"coder",
				"#1371",
				"Can promo codes be combined?",
				"One code per order.",
			],
			[
				20,
				"ws-infra",
				"researcher",
				"",
				"Which regions should the audit cover?",
				"us-east-1 and eu-west-1.",
			],
		] as const
	).map(([days, ws, agent, ref, title, text], i): QuestionItem => {
		const factoryId = ws === "ws-api" ? "fac-api" : "fac-storefront";
		return {
			...base(
				days * DAY + (i % 4) * HOUR,
				ref
					? gone(factoryId, `${ref}-q`)
					: thread(ws === "ws-design" ? "t-button-tokens" : "t-ci-cache"),
				ws,
				agent,
				title,
				{ type: "answer", answers: pick("q", "", text) },
				ref || undefined,
			),
			kind: "question",
			questions: [{ id: "q", prompt: title, type: "text" }],
		};
	}),
];

export const initialInbox: InboxItem[] = [...requests, ...updates, ...decided];

/* ── What the agent does once it has your decision ────────────────────── */

const text = (t: string): MessagePart => ({ type: "text", text: t });

/** The reply an agent streams into its thread after a decision. */
export function resumeParts(
	item: RequestItem,
	decision: Decision,
): MessagePart[] {
	if (item.kind === "blocker") {
		if (item.source.type === "mcp") {
			return [
				{
					type: "tool",
					name: "sentry_list_issues",
					state: "output-available",
					input: {
						project: "orders-api",
						firstSeen: "7d",
						status: "unresolved",
					},
					output: { issues: 14, newThisWeek: 9 },
				},
				text(
					"Sentry is reachable again. There are **9 new issues** this week. I've handed them to **Researcher** to group by root cause, and I'll post the groups here.",
				),
			];
		}
		return [
			{
				type: "tool",
				name: "fetch_pull_request",
				state: "output-available",
				input: { workspaceId: "ws-api", number: 1420 },
				output: {
					title: "Session token refactor",
					files: 11,
					additions: 304,
					deletions: 262,
				},
			},
			text(
				"I can open **#1420** now: 11 files, +304 −262. I've routed it to **Reviewer**, who will report findings here, most severe first.",
			),
		];
	}

	if (item.kind === "approval") {
		if (decision.type === "deny") {
			return [
				text(
					"Understood. I won't run it. Nothing was changed. If you'd like a smaller version of this, tell me what to leave out and I'll ask again.",
				),
			];
		}
		if (item.id === "in-preview-stacks") {
			return [
				text(
					"Done. All **12** stacks were deleted and none of the 19 active previews were touched. That frees about **$418 a month**. I've added a weekly check so stale previews are listed here before they pile up.",
				),
			];
		}
		if (item.id === "in-e2e-runs") {
			return [
				text(
					"All **20 of 20** runs passed on `fix/flaky-checkout`. The flake came from reading the total before the tax request settled. **Tester** has opened PR #1452 with the fix and the test change.",
				),
			];
		}
		return [
			text(
				"Thanks. Carrying on from here, and I'll post the result in this thread.",
			),
		];
	}

	// Questions
	if (decision.type === "reply") {
		return [
			text(
				`Got it. I'll go with that: “${decision.text.trim()}”. I've passed it to the agent and work has resumed.`,
			),
		];
	}
	if (item.id === "in-orders-index" && decision.type === "answer") {
		const owner = decision.answers.owner;
		if (owner?.optionIds.includes("fold")) {
			return [
				text(
					"Noted. I've added the index to **PAW-88** so it ships with the fulfillment migration. Until then p95 on `/api/orders` stays near 900ms; I've put that on the card so it isn't a surprise.",
				),
			];
		}
		return [
			{
				type: "tool",
				name: "route_to_agent",
				state: "output-available",
				input: {
					agent: "coder",
					task: "Add migration 0088 restoring idx_orders_customer_created (CONCURRENTLY)",
					worktree: "fix/orders-index",
				},
				output: {
					migration: "0088_restore_orders_customer_created_idx.sql",
					pr: "#1453",
				},
			},
			text(
				"**Coder** added migration `0088` using `CREATE INDEX CONCURRENTLY` and opened **PR #1453**. On staging, p95 for `/api/orders` is back to **118ms**. It's waiting on review.",
			),
		];
	}
	if (item.id === "in-rate-limit") {
		return [
			text(
				"That's everything **Planner** needed. It's writing the design now: gateway middleware, the limits table and the rollout. You'll get the plan to approve here.",
			),
		];
	}
	return [
		text(
			"Thanks, that's what I needed. Work has resumed and I'll post the result here.",
		),
	];
}

/** The update that follows once a thread finishes after your decision. */
export function finishedUpdate(
	item: RequestItem,
	threadTitle: string,
): UpdateItem {
	return {
		id: `up-live-${item.id}-${Date.now()}`,
		kind: "update",
		outcome: "finished",
		source: item.source,
		workspaceId: item.workspaceId,
		agentId: item.agentId,
		title: `Finished: ${threadTitle}`,
		body: "The agent finished after your decision. The result is in the thread.",
		createdAt: Date.now(),
		read: false,
	};
}

export function mergedUpdate(item: ApprovalItem, label: string): UpdateItem {
	return {
		id: `up-live-${item.id}-${Date.now()}`,
		kind: "update",
		outcome: "merged",
		source: item.source,
		workspaceId: item.workspaceId,
		agentId: item.agentId,
		sourceLabel: label,
		title: `Merged: ${label}`,
		body: "It is on `main`, and the card has left the board.",
		createdAt: Date.now(),
		read: false,
	};
}
