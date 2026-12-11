import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	countDiff,
	type DiffLayout,
	DiffView,
	diffLines,
} from "@ui/components/primepaw/diff-view";
import { Button } from "@ui/components/ui/button";
import { EllipsisIcon, FileIcon } from "lucide-react";
import { useState } from "react";
import { expect, fn, waitFor, within } from "storybook/test";

const before = `import { test, expect } from "@playwright/test"

test.describe("checkout", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/cart")
  })

  test("shows the order total with tax", async ({ page }) => {
    await page.getByRole("button", { name: "Checkout" }).click()
    await page.waitForTimeout(2000)
    const total = await page.getByTestId("order-total").textContent()
    expect(total).toBe("$54.13")
  })

  test("applies a promo code", async ({ page }) => {
    await page.getByRole("button", { name: "Checkout" }).click()
    await page.getByLabel("Promo code").fill("WELCOME10")
    await page.getByRole("button", { name: "Apply" }).click()
    await expect(page.getByText("10% off")).toBeVisible()
  })

  test("keeps the cart after a failed payment", async ({ page }) => {
    await page.getByRole("button", { name: "Checkout" }).click()
    await page.getByLabel("Card number").fill("4000 0000 0000 0002")
    await page.getByRole("button", { name: "Pay now" }).click()
    await expect(page.getByRole("alert")).toHaveText("Your card was declined.")
    await expect(page.getByTestId("cart-count")).toHaveText("3")
  })

  test("completes with a saved card", async ({ page }) => {
    await page.getByRole("button", { name: "Checkout" }).click()
    await expect(page.frameLocator("#payment").getByText("Visa •••• 4242")).toBeVisible()
    await page.getByRole("button", { name: "Pay now" }).click()
    await expect(page).toHaveURL(/\\/orders\\/\\d+/)
  })
})
`;

const after = before
	.replace(
		'import { test, expect } from "@playwright/test"\n',
		'import { test, expect } from "@playwright/test"\n\nimport { throttle } from "./support/throttle"\n',
	)
	.replace(
		`    await page.waitForTimeout(2000)
    const total = await page.getByTestId("order-total").textContent()
    expect(total).toBe("$54.13")`,
		`    // The total is only right once the tax request has settled.
    await throttle(page, "slow-3g")
    await page.waitForResponse((r) => r.url().includes("/api/tax") && r.ok())
    await expect(page.getByTestId("order-total")).toHaveText("$54.13")`,
	)
	.replace(
		"    await expect(page).toHaveURL(/\\/orders\\/\\d+/)\n",
		'    await expect(page).toHaveURL(/\\/orders\\/\\d+/)\n    await expect(page.getByRole("heading", { name: "Thanks for your order" })).toBeVisible()\n',
	);

const added = `import type { Page } from "@playwright/test"

const profiles = {
  "slow-3g": { latency: 400, downloadThroughput: 50_000, uploadThroughput: 50_000 },
  "fast-3g": { latency: 150, downloadThroughput: 180_000, uploadThroughput: 84_000 },
}

/** Slow the page's network down to a named profile. */
export async function throttle(page: Page, profile: keyof typeof profiles) {
  const session = await page.context().newCDPSession(page)
  await session.send("Network.emulateNetworkConditions", { offline: false, ...profiles[profile] })
}
`;

// Stand-in pictures: inline SVGs, so the story loads nothing.
const picture = (fill: string) =>
	`data:image/svg+xml,${encodeURIComponent(
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 315"><rect width="600" height="315" fill="${fill}"/><circle cx="465" cy="85" r="120" fill="#ffffff" fill-opacity=".25"/><rect x="45" y="190" width="260" height="28" rx="6" fill="#fff"/></svg>`,
	)}`;

const actions = (
	<>
		<Button variant="ghost" size="xs">
			<FileIcon data-icon="inline-start" /> View file
		</Button>
		<Button variant="ghost" size="icon-xs" aria-label="More actions">
			<EllipsisIcon />
		</Button>
	</>
);

const meta = {
	title: "Primepaw/DiffView",
	component: DiffView,
	args: {
		path: ["web", "e2e", "checkout.spec.ts"],
		change: "modified",
		comparison: "Working tree vs HEAD",
		content: { type: "text", before, after, language: "typescript" },
		actions,
	},
	decorators: [
		(Story) => (
			<div className="flex h-[30rem] w-[56rem] max-w-full overflow-hidden rounded-lg border">
				{Story()}
			</div>
		),
	],
	parameters: {
		docs: {
			description: {
				component:
					"What changed in one file, read-only. It takes the two versions and works out the lines itself. Removed lines are tinted `destructive` with a − and added lines `success` with a +, so the mark carries it as well as the colour. Unchanged stretches fold into a row you can open. `layout` is `unified` or `split`.",
			},
		},
	},
} satisfies Meta<typeof DiffView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One column. Three lines of context stay around each change; the rest folds. */
export const Unified: Story = {
	play: async ({ canvas, userEvent }) => {
		const table = canvas.getByRole("table", {
			name: /Changes to checkout\.spec\.ts, unified/,
		});
		await expect(within(table).getAllByText("Added").length).toBeGreaterThan(0);
		await expect(
			canvas.getByText("7 lines added, 3 lines removed"),
		).toBeInTheDocument();

		const [fold] = canvas.getAllByRole("button", {
			name: /Show \d+ unchanged lines/,
		});
		if (!fold) throw new Error("No fold button in the unified diff");
		await userEvent.click(fold);
		await waitFor(() =>
			expect(canvas.getByText(/applies a promo code/)).toBeVisible(),
		);
	},
};

/** Before on the left, after on the right. A removed line sits next to the line that replaced it. */
export const Split: Story = {
	args: { layout: "split" },
	play: async ({ canvas }) => {
		await expect(
			canvas.getByRole("table", { name: /side by side/ }),
		).toBeVisible();
		await expect(canvas.getByRole("button", { name: "split" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
	},
};

/** Without `layout`, the view keeps its own and the switch changes it. */
export const SwitchLayout: Story = {
	args: { onLayoutChange: fn() },
	play: async ({ canvas, userEvent, args }) => {
		await userEvent.click(canvas.getByRole("button", { name: "split" }));
		await expect(args.onLayoutChange).toHaveBeenCalledWith("split");
		await expect(
			canvas.getByRole("table", { name: /side by side/ }),
		).toBeVisible();
	},
};

function ControlledExample() {
	const [layout, setLayout] = useState<DiffLayout>("split");
	return (
		<DiffView
			path={["web", "e2e", "checkout.spec.ts"]}
			change="modified"
			content={{ type: "text", before, after, language: "typescript" }}
			layout={layout}
			onLayoutChange={setLayout}
		/>
	);
}

/** Lift `layout` to share one choice across every diff that is open. */
export const Controlled: Story = { render: () => <ControlledExample /> };

export const Added: Story = {
	args: {
		path: ["web", "e2e", "support", "throttle.ts"],
		change: "added",
		content: { type: "text", before: "", after: added, language: "typescript" },
	},
	play: async ({ canvas }) => {
		await expect(canvas.getByText("12 lines added")).toBeInTheDocument();
		await expect(
			canvas.queryByRole("button", { name: /unchanged lines/ }),
		).toBeNull();
	},
};

export const Deleted: Story = {
	args: {
		path: ["web", "e2e", "support", "throttle.ts"],
		change: "deleted",
		comparison: "fix/flaky-checkout vs main",
		content: { type: "text", before: added, after: "", language: "typescript" },
	},
};

export const Renamed: Story = {
	args: {
		path: ["web", "src", "checkout", "useOrderTotal.ts"],
		previousPath: "src/checkout/use-total.ts",
		change: "renamed",
		content: {
			type: "text",
			language: "typescript",
			before:
				'export function useTotal(cartId: string) {\n  return useQuery(["total", cartId], () => fetchTotal(cartId))\n}\n',
			after:
				'export function useOrderTotal(cartId: string) {\n  return useQuery(["order-total", cartId], () => fetchTotal(cartId))\n}\n',
		},
	},
	play: async ({ canvas }) => {
		await expect(canvas.getByText("src/checkout/use-total.ts")).toBeVisible();
	},
};

/** A rename with nothing else changed. */
export const RenamedOnly: Story = {
	args: {
		...Renamed.args,
		content: {
			type: "text",
			language: "typescript",
			before: "export const TAX_RATE = 0.0825\n",
			after: "export const TAX_RATE = 0.0825\n",
		},
	},
	play: async ({ canvas }) => {
		await expect(canvas.getByText("No changes to show")).toBeVisible();
	},
};

export const Image: Story = {
	args: {
		path: ["web", "public", "og-image.png"],
		content: {
			type: "image",
			before: {
				src: picture("#1d4ed8"),
				alt: "The old share image: a blue card",
				width: 1200,
				height: 630,
				size: "48 KB",
			},
			after: {
				src: picture("#7c3aed"),
				alt: "The new share image: a purple card",
				width: 1200,
				height: 630,
				size: "52 KB",
			},
		},
	},
	play: async ({ canvas }) => {
		await expect(
			canvas.getByRole("img", { name: /old share image/ }),
		).toBeVisible();
		await expect(
			canvas.getByRole("img", { name: /new share image/ }),
		).toBeVisible();
	},
};

export const Binary: Story = {
	args: {
		path: ["web", "public", "fonts", "inter-var.woff2"],
		content: { type: "binary", before: "312 KB", after: "324 KB" },
	},
	play: async ({ canvas }) => {
		await expect(canvas.getByText("Binary file changed")).toBeVisible();
	},
};

export const Large: Story = {
	args: {
		path: ["web", "pnpm-lock.yaml"],
		content: { type: "large", lines: 4812 },
		onLoadLarge: fn(),
	},
	play: async ({ canvas, userEvent, args }) => {
		await expect(canvas.getByText(/4,812 lines changed/)).toBeVisible();
		await userEvent.click(canvas.getByRole("button", { name: "Load anyway" }));
		await expect(args.onLoadLarge).toHaveBeenCalled();
	},
};

/** The file was written again while its diff was open. */
export const Updated: Story = { args: { note: "Tester updated this 8s ago" } };

export const Loading: Story = {
	args: { state: "loading", content: undefined },
};

export const Failed: Story = {
	args: {
		state: "error",
		content: undefined,
		error: "git diff exited with code 128: bad revision 'main'",
		onRetry: fn(),
	},
	play: async ({ canvas, userEvent, args }) => {
		await userEvent.click(canvas.getByRole("button", { name: "Retry" }));
		await expect(args.onRetry).toHaveBeenCalled();
	},
};

/** `diffLines` and `countDiff` are exported, to get the size of a change without drawing it. */
export const Counting: Story = {
	render: () => {
		const { additions, deletions } = countDiff(
			diffLines("a\nb\nc\nd", "a\nB\nc\nd\ne"),
		);
		return (
			<p className="p-4 text-sm">
				{additions} added, {deletions} removed
			</p>
		);
	},
	play: async ({ canvas }) => {
		await expect(canvas.getByText("2 added, 1 removed")).toBeVisible();
	},
};
