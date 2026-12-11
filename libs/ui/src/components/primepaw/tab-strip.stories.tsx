import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	TabStrip,
	TabStripPanel,
	type TabStripTab,
} from "@ui/components/primepaw/tab-strip";
import {
	CopyIcon,
	FileCodeIcon,
	FileTextIcon,
	MessageSquareIcon,
} from "lucide-react";
import { useState } from "react";
import { expect, fireEvent, fn, screen, waitFor, within } from "storybook/test";

const conversation: TabStripTab = {
	id: "conversation",
	label: "Conversation",
	icon: <MessageSquareIcon />,
	closable: false,
};
const file = (path: string, extra: Partial<TabStripTab> = {}): TabStripTab => ({
	id: path,
	label: path.split("/").pop() ?? path,
	icon: path.endsWith(".md") ? <FileTextIcon /> : <FileCodeIcon />,
	title: path,
	...extra,
});

const threadTabs = [
	conversation,
	file("e2e/checkout.spec.ts"),
	file("e2e/support/throttle.ts"),
	file("playwright.config.ts"),
];

const meta = {
	title: "Primepaw/TabStrip",
	component: TabStrip,
	args: {
		id: "story-tabs",
		"aria-label": "Thread tabs",
		tabs: threadTabs,
		value: "e2e/checkout.spec.ts",
		onValueChange: fn(),
	},
	render: (args) => (
		<div className="flex h-40 flex-col">
			<TabStrip {...args} />
			<TabStripPanel
				stripId={args.id}
				tabId={args.value}
				className="flex-1 p-4 text-sm text-muted-foreground"
			>
				The contents of the selected tab.
			</TabStripPanel>
		</div>
	),
	parameters: {
		layout: "fullscreen",
		docs: {
			description: {
				component:
					"Document-style tabs: a thread's conversation and the files open beside it. Tabs can be closed, dragged into a new order and right-clicked for a menu. The strip knows nothing about what a tab holds. For the two to four fixed sections of one page, use Tabs.",
			},
		},
	},
} satisfies Meta<typeof TabStrip>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A strip you can use: select, close, reorder, keep a preview. */
function Demo({
	initial = threadTabs,
	start = "e2e/checkout.spec.ts",
	preview,
}: {
	initial?: TabStripTab[];
	start?: string;
	preview?: string;
}) {
	const [tabs, setTabs] = useState(initial);
	const [value, setValue] = useState(start);
	const [previewId, setPreviewId] = useState(preview);
	const remove = (ids: string[]) => {
		const rest = tabs.filter((t) => !ids.includes(t.id));
		if (ids.includes(value)) {
			// Closing the selected tab selects its neighbour.
			const at = tabs.findIndex((t) => t.id === value);
			const next =
				tabs.slice(at + 1).find((t) => !ids.includes(t.id)) ??
				rest[rest.length - 1];
			if (!next) throw new Error("No tab is left to select");
			setValue(next.id);
		}
		setTabs(rest);
	};
	const copyPath = (id: string) => ({
		id: "copy-path",
		label: "Copy Path",
		icon: CopyIcon,
		onSelect: () => navigator.clipboard?.writeText(id),
	});
	return (
		<div className="flex h-64 flex-col">
			<TabStrip
				id="demo-tabs"
				aria-label="Thread tabs"
				tabs={tabs.map((t) => ({
					...t,
					preview: t.id === previewId,
					actions: t.closable === false ? undefined : [copyPath(t.id)],
				}))}
				value={value}
				onValueChange={setValue}
				onClose={(id) => remove([id])}
				onCloseOthers={(id) => {
					remove(
						tabs
							.filter((t) => t.closable !== false && t.id !== id)
							.map((t) => t.id),
					);
					setValue(id);
				}}
				onCloseAll={() =>
					remove(tabs.filter((t) => t.closable !== false).map((t) => t.id))
				}
				onReorder={(ids) =>
					setTabs(ids.flatMap((id) => tabs.filter((t) => t.id === id)))
				}
				onKeep={() => setPreviewId(undefined)}
			/>
			<TabStripPanel
				stripId="demo-tabs"
				tabId={value}
				className="flex-1 p-4 text-sm text-muted-foreground"
			>
				{value === "conversation"
					? "The messages and the composer."
					: `The contents of ${value}.`}
			</TabStripPanel>
		</div>
	);
}

export const Default: Story = {
	render: () => <Demo />,
	play: async ({ canvas, userEvent }) => {
		const tab = (name: RegExp) => canvas.getByRole("tab", { name });
		await expect(tab(/checkout\.spec\.ts/)).toHaveAttribute(
			"aria-selected",
			"true",
		);
		await expect(canvas.getByRole("tabpanel")).toHaveTextContent(
			"e2e/checkout.spec.ts",
		);

		// Click to select.
		await userEvent.click(tab(/Conversation/));
		await expect(tab(/Conversation/)).toHaveAttribute("aria-selected", "true");
		await expect(canvas.getByRole("tabpanel")).toHaveTextContent(
			"The messages and the composer.",
		);

		// Arrow keys move between tabs and select them.
		tab(/Conversation/).focus();
		await userEvent.keyboard("{ArrowRight}{ArrowRight}");
		await expect(tab(/throttle\.ts/)).toHaveAttribute("aria-selected", "true");
		await waitFor(() => expect(tab(/throttle\.ts/)).toHaveFocus());

		// Delete closes the selected tab and moves on to its neighbour.
		await userEvent.keyboard("{Delete}");
		await waitFor(() =>
			expect(canvas.queryByRole("tab", { name: /throttle\.ts/ })).toBeNull(),
		);
		await expect(tab(/playwright\.config\.ts/)).toHaveAttribute(
			"aria-selected",
			"true",
		);
		await waitFor(() => expect(tab(/playwright\.config\.ts/)).toHaveFocus());

		// A tab that can't be closed ignores Delete.
		await userEvent.keyboard("{Home}{Delete}");
		await expect(tab(/Conversation/)).toHaveAttribute("aria-selected", "true");
		await expect(canvas.getAllByRole("tab")).toHaveLength(3);
	},
};

/** Every tab has a menu: right-click it, long-press it, or press Shift+F10 with the tab focused. */
export const Menu: Story = {
	render: () => <Demo />,
	play: async ({ canvas, userEvent }) => {
		const names = () =>
			canvas.getAllByRole("tab").map((t) => t.getAttribute("aria-label"));
		await expect(names()).toEqual([
			"Conversation",
			"checkout.spec.ts",
			"throttle.ts",
			"playwright.config.ts",
		]);

		await userEvent.pointer({
			keys: "[MouseRight]",
			target: canvas.getByRole("tab", { name: /checkout\.spec\.ts/ }),
		});
		let menu = await screen.findByRole("menu");
		await waitFor(() =>
			expect(
				within(menu).getByRole("menuitem", { name: "Move right" }),
			).toBeVisible(),
		);
		await expect(
			within(menu).getByRole("menuitem", { name: "Copy Path" }),
		).toBeVisible();
		await userEvent.click(
			within(menu).getByRole("menuitem", { name: "Move right" }),
		);
		await waitFor(() =>
			expect(names()).toEqual([
				"Conversation",
				"throttle.ts",
				"checkout.spec.ts",
				"playwright.config.ts",
			]),
		);
		await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

		// The keyboard opens the same menu. "Close others" leaves the tab that can't be closed.
		canvas.getByRole("tab", { name: /checkout\.spec\.ts/ }).focus();
		await userEvent.keyboard("{Shift>}{F10}{/Shift}");
		menu = await screen.findByRole("menu");
		await waitFor(() =>
			expect(
				within(menu).getByRole("menuitem", { name: "Close others" }),
			).toBeVisible(),
		);
		await userEvent.click(
			within(menu).getByRole("menuitem", { name: "Close others" }),
		);
		await waitFor(() =>
			expect(names()).toEqual(["Conversation", "checkout.spec.ts"]),
		);
		await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
	},
};

/** Drag a tab to move it. A line shows where it will land. */
export const Reorder: Story = {
	render: () => <Demo />,
	play: async ({ canvas }) => {
		const names = () =>
			canvas.getAllByRole("tab").map((t) => t.getAttribute("aria-label"));
		const dragged = canvas.getByRole("tab", { name: /playwright\.config\.ts/ });
		const target = canvas.getByRole("tab", { name: /Conversation/ });
		const dataTransfer = new DataTransfer();
		await fireEvent.dragStart(dragged, { dataTransfer });
		// Over the left half of the first tab: it lands before it.
		await fireEvent.dragOver(target, {
			dataTransfer,
			clientX: target.getBoundingClientRect().left + 4,
		});
		await fireEvent.drop(target, { dataTransfer });
		await fireEvent.dragEnd(dragged, { dataTransfer });
		await waitFor(() =>
			expect(names()).toEqual([
				"playwright.config.ts",
				"Conversation",
				"checkout.spec.ts",
				"throttle.ts",
			]),
		);
	},
};

/**
 * A dot means the tab changed while you were looking at another one, and goes when you visit it.
 * The alert mark means the tab holds something that is waiting on you, and stays until that is settled.
 */
export const Indicators: Story = {
	args: {
		value: "playwright.config.ts",
		tabs: [
			{ ...conversation, indicator: "needs-you" },
			file("e2e/checkout.spec.ts", {
				indicator: "activity",
				indicatorLabel: "Tester is writing",
			}),
			file("e2e/support/throttle.ts"),
			file("playwright.config.ts"),
		],
		onClose: fn(),
	},
	play: async ({ canvas }) => {
		// The indicator is part of the tab's name, so it isn't carried by colour alone.
		await expect(
			canvas.getByRole("tab", { name: "Conversation, Needs you" }),
		).toBeVisible();
		await expect(
			canvas.getByRole("tab", { name: "checkout.spec.ts, Tester is writing" }),
		).toBeVisible();
	},
};

/** A file opened by browsing is a preview, in italics. Double-click the tab to keep it. */
export const Preview: Story = {
	render: () => (
		<Demo preview="playwright.config.ts" start="playwright.config.ts" />
	),
	play: async ({ canvas, userEvent }) => {
		const tab = canvas.getByRole("tab", { name: /playwright\.config\.ts/ });
		await expect(tab).toHaveAttribute("data-preview");
		await userEvent.dblClick(tab);
		await waitFor(() => expect(tab).not.toHaveAttribute("data-preview"));
	},
};

/** Two files with the same name show their folder. */
export const SameName: Story = {
	args: {
		value: "src/checkout/index.ts",
		tabs: [
			conversation,
			file("src/checkout/index.ts", { hint: "checkout" }),
			file("src/cart/index.ts", { hint: "cart" }),
			file("README.md"),
		],
		onClose: fn(),
	},
};

/** More tabs than fit: the strip scrolls sideways, and keeps the selected tab in view. */
export const Overflow: Story = {
	render: () => (
		<div className="max-w-xl">
			<Demo
				initial={[
					conversation,
					...[
						"cart.spec.ts",
						"checkout.spec.ts",
						"search.spec.ts",
						"support/throttle.ts",
						"fixtures/products.json",
						"fixtures/orders.json",
					].map((p) => file(`e2e/${p}`)),
					file("playwright.config.ts"),
					file("README.md"),
				]}
				start="README.md"
			/>
		</div>
	),
	play: async ({ canvas }) => {
		const list = canvas.getByRole("tablist");
		await waitFor(() => expect(list.scrollLeft).toBeGreaterThan(0));
	},
};

/** Without handlers the strip only switches tabs: no close buttons, no menu, no dragging. */
export const SwitchOnly: Story = {
	play: async ({ canvas, userEvent, args }) => {
		await userEvent.click(canvas.getByRole("tab", { name: /throttle\.ts/ }));
		await expect(args.onValueChange).toHaveBeenCalledWith(
			"e2e/support/throttle.ts",
		);
	},
};
