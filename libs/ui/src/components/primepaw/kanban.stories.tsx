import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	KanbanAddCard,
	KanbanCard,
	KanbanColumn,
} from "@ui/components/primepaw/kanban";
import { skipA11yRules } from "@ui/stories/a11y";
import { agents } from "@ui/stories/fixtures";
import {
	CircleDashedIcon,
	CodeIcon,
	EyeIcon,
	FlaskConicalIcon,
	GitMergeIcon,
	ListTodoIcon,
	OctagonAlertIcon,
	ShieldCheckIcon,
} from "lucide-react";
import { useState } from "react";
import { expect, fn, within } from "storybook/test";

const meta = {
	title: "Primepaw/Kanban",
	component: KanbanCard,
	args: {
		title: "Fix the flaky checkout e2e test",
		labels: ["frontend", "flaky"],
		ticket: "PAW-84",
		updated: "2m",
		agent: agents.coder,
	},
	decorators: [
		// Single cards render at column width; the board story is fullscreen.
		(Story, { parameters }) =>
			parameters.layout === "fullscreen" ? (
				<Story />
			) : (
				<div className="w-72">
					<Story />
				</div>
			),
	],
	parameters: {
		docs: {
			description: {
				component:
					"Factory board cards and columns: Todo → Plan → Implement → Review → Test → Merge.",
			},
		},
	},
} satisfies Meta<typeof KanbanCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Card: Story = {};
export const Active: Story = { args: { active: true } };
export const Ready: Story = {
	args: {
		ready: true,
		agent: agents.reviewer,
		title: "Add pagination to the orders endpoint",
		labels: ["api"],
		ticket: "#1436",
	},
};
export const Dragging: Story = {
	args: { dragging: true },
	// The card being dragged is faded to 40% on purpose; it's transient, not content to read.
	parameters: skipA11yRules("color-contrast"),
};
/** The agent is stopped on a person. The marker links to the request in Inbox. */
export const NeedsYou: Story = {
	args: {
		needsYou: {
			icon: <ShieldCheckIcon aria-hidden className="size-3.5 text-warning" />,
			href: "#",
		},
		agent: agents.planner,
		title: "Gift card balance check",
		labels: ["feature"],
		ticket: "#1439",
		updated: "38m",
	},
	play: async ({ canvas }) => {
		await expect(canvas.getByRole("link", { name: "Needs you" })).toBeVisible();
	},
};
/** A person stopped the task. Agents leave it alone until it is moved. */
export const Stopped: Story = { args: { stopped: true, agent: undefined } };
export const Highlighted: Story = { args: { highlighted: true } };
export const Minimal: Story = {
	args: { labels: [], ticket: undefined, agent: undefined, updated: undefined },
};

const columns = {
	todo: {
		title: "Todo",
		icon: ListTodoIcon,
		hint: "Pulled from the workspace's tracker",
	},
	plan: {
		title: "Plan",
		icon: CircleDashedIcon,
		hint: "Planner writes the implementation plan",
	},
	implement: {
		title: "Implement",
		icon: CodeIcon,
		hint: "Coder works in a worktree",
	},
	review: { title: "Review", icon: EyeIcon, hint: "Reviewer checks the diff" },
	test: {
		title: "Test",
		icon: FlaskConicalIcon,
		hint: "Tester runs and writes tests",
	},
	merge: { title: "Merge", icon: GitMergeIcon, hint: "Ready to merge" },
};

export const Column: StoryObj<typeof KanbanColumn> = {
	render: () => (
		<KanbanColumn
			{...columns.implement}
			footer={<KanbanAddCard onAdd={fn()} />}
		>
			<KanbanCard
				key="a"
				title="Fix the flaky checkout e2e test"
				labels={["frontend"]}
				ticket="PAW-84"
				updated="2m"
				agent={agents.coder}
				active
			/>
			<KanbanCard
				key="b"
				title="Retry webhook deliveries with backoff"
				ticket="PAW-91"
				updated="1h"
				agent={agents.coder}
			/>
		</KanbanColumn>
	),
};

export const EmptyColumn: StoryObj<typeof KanbanColumn> = {
	render: () => <KanbanColumn {...columns.test} />,
};

function BoardDemo() {
	const [todo, setTodo] = useState([
		"Rate-limit the public search API",
		"Migrate sessions to Redis",
	]);
	return (
		<div className="overflow-x-auto">
			<div className="flex min-w-max gap-3 p-3">
				<KanbanColumn
					{...columns.todo}
					footer={<KanbanAddCard onAdd={(t) => setTodo((xs) => [...xs, t])} />}
				>
					{todo.map((t, i) => (
						<KanbanCard
							key={t}
							title={t}
							ticket={`PAW-${100 + i}`}
							updated="1d"
							labels={i === 0 ? ["api"] : []}
						/>
					))}
				</KanbanColumn>
				<KanbanColumn {...columns.plan}>
					<KanbanCard
						key="p"
						title="Split the orders service"
						labels={["api", "refactor"]}
						ticket="PAW-77"
						updated="5m"
						agent={agents.planner}
						active
					/>
				</KanbanColumn>
				<KanbanColumn {...columns.implement}>
					<KanbanCard
						key="c"
						title="Fix the flaky checkout e2e test"
						labels={["frontend", "flaky"]}
						ticket="PAW-84"
						updated="2m"
						agent={agents.coder}
						active
					/>
				</KanbanColumn>
				<KanbanColumn {...columns.review} dropTarget>
					<KanbanCard
						key="r"
						title="Session token refactor"
						ticket="#1431"
						updated="20m"
						agent={agents.reviewer}
						needsYou={{
							icon: (
								<OctagonAlertIcon
									aria-hidden
									className="size-3.5 text-destructive"
								/>
							),
							href: "#",
						}}
					/>
				</KanbanColumn>
				<KanbanColumn {...columns.test} />
				<KanbanColumn {...columns.merge}>
					<KanbanCard
						key="m"
						title="Add pagination to the orders endpoint"
						labels={["api"]}
						ticket="#1436"
						updated="3h"
						agent={agents.tester}
						ready
					/>
				</KanbanColumn>
			</div>
		</div>
	);
}

export const Board: StoryObj<typeof KanbanColumn> = {
	parameters: { layout: "fullscreen" },
	render: () => <BoardDemo />,
	play: async ({ canvas, userEvent }) => {
		const todo = canvas.getByRole("region", { name: "Todo" });
		await userEvent.click(
			within(todo).getByRole("button", { name: "Add card" }),
		);
		await userEvent.type(
			within(todo).getByRole("textbox", { name: "Card title" }),
			"Cache product images{Enter}",
		);
		await expect(within(todo).getByText("Cache product images")).toBeVisible();
		await expect(within(todo).getAllByRole("listitem")).toHaveLength(3);
	},
};
