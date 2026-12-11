import type { Meta, StoryObj } from "@storybook/react-vite";
import { DiffStat } from "@ui/components/primepaw/diff-stat";
import { FileTree, type FileTreeNode } from "@ui/components/primepaw/file-tree";
import type { MenuAction } from "@ui/components/primepaw/menu-actions";
import {
	CopyIcon,
	EyeIcon,
	GitBranchIcon,
	SquareArrowOutUpRightIcon,
} from "lucide-react";
import { useState } from "react";
import { expect, fn, screen, waitFor, within } from "storybook/test";

const f = (id: string, extra: Partial<FileTreeNode> = {}): FileTreeNode => ({
	id,
	name: id.split("/").pop() ?? id,
	kind: "file",
	...extra,
});
const d = (
	id: string,
	children: FileTreeNode[] | undefined,
	extra: Partial<FileTreeNode> = {},
): FileTreeNode => ({
	id,
	name: id.split("/").pop() ?? id,
	kind: "folder",
	children,
	...extra,
});

/** The `web` folder of a storefront, in a worktree where an agent is fixing a flaky test. */
const web: FileTreeNode[] = [
	d(".github", [
		d(".github/workflows", [
			f(".github/workflows/ci.yml"),
			f(".github/workflows/e2e.yml"),
		]),
	]),
	d(
		"e2e",
		[
			d("e2e/fixtures", [
				f("e2e/fixtures/orders.json"),
				f("e2e/fixtures/products.json"),
			]),
			d("e2e/support", [f("e2e/support/throttle.ts", { change: "added" })], {
				containsChanges: true,
			}),
			f("e2e/cart.spec.ts"),
			f("e2e/checkout.spec.ts", { change: "modified" }),
			f("e2e/search.spec.ts"),
		],
		{ containsChanges: true },
	),
	d("node_modules", undefined, { ignored: true }),
	d("public", [f("public/favicon.svg"), f("public/og-image.png")]),
	d("src", [
		d("src/checkout", [
			f("src/checkout/OrderSummary.tsx"),
			f("src/checkout/tax.ts"),
			f("src/checkout/useOrderTotal.ts"),
		]),
	]),
	f(".env.local", { ignored: true }),
	f(".gitignore"),
	f("package.json"),
	f("playwright.config.ts", { change: "modified" }),
	f("pnpm-lock.yaml"),
	f("README.md"),
	f("tsconfig.json"),
];

const actionsFor =
	(onAction: (id: string, node: FileTreeNode) => void) =>
	(node: FileTreeNode): MenuAction[] => [
		...(node.kind === "file"
			? [
					{
						id: "view",
						label: "View File",
						icon: EyeIcon,
						onSelect: () => onAction("view", node),
					},
				]
			: []),
		{
			id: "open",
			label: "Open in VS Code",
			icon: SquareArrowOutUpRightIcon,
			onSelect: () => onAction("open", node),
		},
		{
			id: "copy",
			label: "Copy Path",
			icon: CopyIcon,
			separator: true,
			onSelect: () => onAction("copy", node),
		},
		{
			id: "copy-relative",
			label: "Copy Relative Path",
			icon: CopyIcon,
			onSelect: () => onAction("copy-relative", node),
		},
	];

const meta = {
	title: "Primepaw/FileTree",
	component: FileTree,
	args: {
		"aria-label": "Files in web",
		nodes: web,
		expanded: ["e2e", "e2e/support"],
		activeId: "e2e/checkout.spec.ts",
		onToggle: fn(),
		onOpen: fn(),
		actions: actionsFor(fn()),
	},
	decorators: [
		(Story) => (
			<div className="h-[30rem] w-[300px] overflow-y-auto border bg-sidebar">
				<Story />
			</div>
		),
	],
	parameters: {
		docs: {
			description: {
				component:
					"The files an agent is working in. Added and modified files carry a letter and a tint, and the folders around them a dot, so you can see where the work is. Ignored entries are dimmed. Every row has the same actions on right-click and on its “…” button.",
			},
		},
	},
} satisfies Meta<typeof FileTree>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A tree you can use. `node_modules` loads its entries a moment after you open it. */
function Demo({
	nodes: initial = web,
	open = ["e2e", "e2e/support"],
}: {
	nodes?: FileTreeNode[];
	open?: string[];
}) {
	const [nodes, setNodes] = useState(initial);
	const [expanded, setExpanded] = useState(open);
	const [active, setActive] = useState("e2e/checkout.spec.ts");
	const [last, setLast] = useState("Nothing yet");
	const patch = (id: string, change: Partial<FileTreeNode>) =>
		setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, ...change } : n)));
	return (
		<>
			<FileTree
				aria-label="Files in web"
				nodes={nodes}
				expanded={expanded}
				activeId={active}
				onToggle={(node, isOpen) => {
					setExpanded((ids) =>
						isOpen ? [...ids, node.id] : ids.filter((id) => id !== node.id),
					);
					if (isOpen && node.id === "node_modules" && !node.children) {
						patch(node.id, { loading: true });
						setTimeout(
							() =>
								patch(node.id, {
									loading: false,
									children: [
										d("node_modules/@playwright", undefined, { ignored: true }),
										d("node_modules/react", undefined, { ignored: true }),
									],
								}),
							600,
						);
					}
				}}
				onOpen={(node, how) => {
					setActive(node.id);
					setLast(`${how === "keep" ? "Kept" : "Previewed"} ${node.name}`);
				}}
				actions={actionsFor((id, node) => setLast(`${id} ${node.name}`))}
			/>
			<p className="sr-only" role="status">
				{last}
			</p>
		</>
	);
}

export const Default: Story = {
	render: () => <Demo />,
	play: async ({ canvas, userEvent }) => {
		const row = (name: RegExp) => canvas.getByRole("row", { name });
		// The file being shown is the selected row. Changed files say so in words.
		await expect(row(/^checkout\.spec\.ts/)).toHaveAttribute(
			"aria-selected",
			"true",
		);
		await expect(row(/^checkout\.spec\.ts/)).toHaveAccessibleName(/Modified/);
		await expect(row(/^throttle\.ts/)).toHaveAccessibleName(/Added/);
		await expect(row(/^e2e/)).toHaveAccessibleName(/Contains changes/);

		// A click previews a file; a double-click keeps it.
		await userEvent.click(row(/^cart\.spec\.ts/));
		await expect(canvas.getByRole("status")).toHaveTextContent(
			"Previewed cart.spec.ts",
		);
		await userEvent.dblClick(row(/^search\.spec\.ts/));
		await expect(canvas.getByRole("status")).toHaveTextContent(
			"Kept search.spec.ts",
		);

		// Folders open and close in place.
		await expect(canvas.queryByRole("row", { name: /^ci\.yml/ })).toBeNull();
		await userEvent.click(row(/^\.github/));
		await userEvent.click(row(/^workflows/));
		await expect(row(/^ci\.yml/)).toBeVisible();
		await expect(row(/^ci\.yml/)).toHaveAttribute("aria-level", "3");
		await userEvent.click(row(/^\.github/));
		await expect(canvas.queryByRole("row", { name: /^ci\.yml/ })).toBeNull();
	},
};

/** Arrow keys walk the rows and open folders, Enter keeps a file, and typing a name jumps to it. */
export const Keyboard: Story = {
	render: () => <Demo />,
	play: async ({ canvas, userEvent }) => {
		const row = (name: RegExp) => canvas.getByRole("row", { name });
		row(/^checkout\.spec\.ts/).focus();
		await userEvent.keyboard("{ArrowDown}");
		await expect(row(/^search\.spec\.ts/)).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await expect(canvas.getByRole("status")).toHaveTextContent(
			"Kept search.spec.ts",
		);

		// Left goes to the folder a file is in, then closes it.
		await userEvent.keyboard("{ArrowLeft}");
		await expect(row(/^e2e/)).toHaveFocus();
		await userEvent.keyboard("{ArrowLeft}");
		await expect(row(/^e2e/)).toHaveAttribute("aria-expanded", "false");
		await userEvent.keyboard("{ArrowRight}");
		await expect(row(/^e2e/)).toHaveAttribute("aria-expanded", "true");

		// Typing jumps to the next name that starts with it.
		await userEvent.keyboard("pl");
		await expect(row(/^playwright\.config\.ts/)).toHaveFocus();
		await userEvent.keyboard("{End}");
		await expect(row(/^tsconfig\.json/)).toHaveFocus();
	},
};

/** The same actions are on right-click and on the “…” button, which Tab reaches from the row. */
export const Actions: Story = {
	render: () => <Demo />,
	play: async ({ canvas, userEvent }) => {
		await userEvent.pointer({
			keys: "[MouseRight]",
			target: canvas.getByRole("row", { name: /^checkout\.spec\.ts/ }),
		});
		let menu = await screen.findByRole("menu");
		await waitFor(() =>
			expect(
				within(menu).getByRole("menuitem", { name: "View File" }),
			).toBeVisible(),
		);
		await userEvent.click(
			within(menu).getByRole("menuitem", { name: "Copy Relative Path" }),
		);
		// The page behind an open menu is hidden from assistive technology, so wait for it to close.
		await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
		await expect(canvas.getByRole("status")).toHaveTextContent(
			"copy-relative checkout.spec.ts",
		);

		// A folder has every action except View File.
		await userEvent.click(
			canvas.getByRole("button", { name: "Actions for e2e" }),
		);
		menu = await screen.findByRole("menu");
		await waitFor(() =>
			expect(
				within(menu).getByRole("menuitem", { name: "Open in VS Code" }),
			).toBeVisible(),
		);
		await expect(
			within(menu).queryByRole("menuitem", { name: "View File" }),
		).toBeNull();
		await userEvent.keyboard("{Escape}");
		await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
	},
};

/** A large folder is read when you open it. Placeholder rows hold its place. */
export const LoadsOnExpand: Story = {
	render: () => <Demo />,
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(canvas.getByRole("row", { name: /^node_modules/ }));
		await expect(canvas.getByText("Loading node_modules…")).toBeInTheDocument();
		await waitFor(
			() => expect(canvas.getByRole("row", { name: /^react/ })).toBeVisible(),
			{ timeout: 3000 },
		);
	},
};

export const Loading: Story = {
	args: {
		nodes: [
			d("node_modules", undefined, { ignored: true, loading: true }),
			f("package.json"),
		],
		expanded: ["node_modules"],
		activeId: undefined,
	},
};

/** A workspace with two folders shows one root for each, labelled with where the files are. */
export const Roots: Story = {
	args: {
		nodes: [
			d("web", web, {
				containsChanges: true,
				badge: (
					<>
						<GitBranchIcon aria-hidden /> Worktree · fix/flaky-checkout
					</>
				),
			}),
			d("shared-ui", undefined, { badge: "Folder" }),
		],
		expanded: ["web", "e2e"],
	},
};

/** A folder that can't be read says why, with a way to try again. The rest of the tree keeps working. */
export const Unreadable: Story = {
	args: {
		nodes: [
			d("web", [d("e2e", undefined), f("package.json")], { badge: "Folder" }),
			d("shared-ui", undefined, {
				badge: "Folder",
				error:
					"This folder couldn't be read. It may have moved, or its drive isn't connected.",
			}),
		],
		expanded: ["web", "shared-ui"],
		activeId: undefined,
		onRetry: fn(),
	},
	play: async ({ canvas, userEvent, args }) => {
		await userEvent.click(canvas.getByRole("button", { name: /Retry/ }));
		await expect(args.onRetry).toHaveBeenCalledWith(
			expect.objectContaining({ id: "shared-ui" }),
		);
	},
};

/** With "Changed" on, deleted files are listed too: struck through, and they don't open. */
export const ChangedOnly: Story = {
	args: {
		nodes: [
			d(
				"e2e",
				[
					d(
						"e2e/fixtures",
						[f("e2e/fixtures/slow-network.json", { change: "deleted" })],
						{ containsChanges: true },
					),
					d(
						"e2e/support",
						[f("e2e/support/throttle.ts", { change: "added" })],
						{ containsChanges: true },
					),
					f("e2e/checkout.spec.ts", { change: "modified" }),
				],
				{ containsChanges: true },
			),
			f("playwright.config.ts", { change: "modified" }),
		],
		expanded: ["e2e", "e2e/fixtures", "e2e/support"],
	},
	play: async ({ canvas, userEvent, args }) => {
		const deleted = canvas.getByRole("row", { name: /^slow-network\.json/ });
		await expect(deleted).toHaveAttribute("aria-disabled", "true");
		await userEvent.click(deleted);
		await expect(args.onOpen).not.toHaveBeenCalled();
	},
};

/** Search results are a flat list, each with the folder it is in. */
export const Filtered: Story = {
	args: {
		nodes: [
			f("e2e/checkout.spec.ts", { change: "modified", hint: "e2e" }),
			f("src/checkout/OrderSummary.tsx", { hint: "src/checkout" }),
			f("src/checkout/tax.ts", { hint: "src/checkout" }),
			f("src/checkout/useOrderTotal.ts", { hint: "src/checkout" }),
		],
		expanded: [],
	},
};

export const EmptyFolder: Story = {
	args: {
		nodes: [d("e2e/fixtures", []), f("package.json")],
		expanded: ["e2e/fixtures"],
		activeId: undefined,
	},
};

/** `trailing` puts something at the end of a row, before the change mark: here, the size of each change. */
export const Trailing: Story = {
	args: {
		"aria-label": "Changed files",
		activeId: undefined,
		expanded: ["e2e", "e2e/support"],
		nodes: [
			d(
				"e2e",
				[
					d(
						"e2e/support",
						[
							f("e2e/support/throttle.ts", {
								change: "added",
								trailing: <DiffStat additions={12} deletions={0} />,
							}),
						],
						{ containsChanges: true },
					),
					f("e2e/checkout.spec.ts", {
						change: "modified",
						trailing: <DiffStat additions={14} deletions={9} />,
					}),
				],
				{ containsChanges: true },
			),
			f("playwright.config.ts", {
				change: "modified",
				trailing: <DiffStat additions={2} deletions={1} />,
			}),
		],
	},
	play: async ({ canvas }) => {
		await expect(
			within(canvas.getByRole("row", { name: /checkout\.spec\.ts/ })).getByText(
				"14 lines added, 9 lines removed",
			),
		).toBeInTheDocument();
	},
};
