import type { Meta, StoryObj } from "@storybook/react-vite";
import { FileView } from "@ui/components/primepaw/file-view";
import { Button } from "@ui/components/ui/button";

import { sampleCode } from "@ui/stories/fixtures";
import { EllipsisIcon, SquareArrowOutUpRightIcon } from "lucide-react";
import { expect, fn, waitFor } from "storybook/test";

const readme = `# Storefront Web

The customer-facing shop: catalogue, cart and checkout.

## Running it

\`\`\`bash
pnpm install
pnpm dev
\`\`\`

## Tests

- \`pnpm test\` runs the unit tests.
- \`pnpm e2e\` runs Playwright against a local build.

Every pull request that changes what a customer sees needs a Playwright test.
`;

// A stand-in picture: an inline SVG, so the story loads nothing.
const picture = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#1d4ed8"/><circle cx="930" cy="170" r="240" fill="#3b82f6"/><rect x="90" y="380" width="520" height="56" rx="12" fill="#fff"/><rect x="90" y="462" width="340" height="32" rx="10" fill="#bfdbfe"/></svg>',
)}`;

const actions = (
	<>
		<Button variant="ghost" size="xs">
			<SquareArrowOutUpRightIcon data-icon="inline-start" /> Open in VS Code
		</Button>
		<Button variant="ghost" size="icon-xs" aria-label="More actions">
			<EllipsisIcon />
		</Button>
	</>
);

const meta = {
	title: "Primepaw/FileView",
	component: FileView,
	args: {
		path: ["web", "e2e", "checkout.spec.ts"],
		content: { type: "code", code: sampleCode, language: "typescript" },
		actions,
	},
	decorators: [
		(Story) => (
			<div className="flex h-[26rem] flex-col border">
				<Story />
			</div>
		),
	],
	parameters: {
		layout: "fullscreen",
		docs: {
			description: {
				component:
					"One file, read-only: its path, whether it changed, and its contents. Code and text are highlighted with line numbers, Markdown is rendered with a switch to its source, images show as images, and anything else says why there is no preview.",
			},
		},
	},
} satisfies Meta<typeof FileView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Code: Story = {
	play: async ({ canvas }) => {
		await expect(
			canvas.getByRole("heading", { name: /checkout\.spec\.ts/ }),
		).toBeVisible();
		// Highlighting arrives a moment after the text.
		await waitFor(() =>
			expect(
				canvas.getByText("checkout completes with a saved card", {
					exact: false,
				}),
			).toBeVisible(),
		);
	},
};

/** The file has changed since the branch point, and the agent wrote to it while it was open. */
export const ModifiedAndUpdated: Story = {
	args: { change: "modified", note: "Tester updated this 8s ago" },
	play: async ({ canvas }) => {
		await expect(canvas.getByText("Modified")).toBeVisible();
		await expect(canvas.getByText("Tester updated this 8s ago")).toBeVisible();
	},
};

export const Added: Story = {
	args: { path: ["web", "e2e", "support", "throttle.ts"], change: "added" },
};

export const Markdown: Story = {
	args: {
		path: ["web", "README.md"],
		content: { type: "markdown", text: readme },
	},
	play: async ({ canvas, userEvent }) => {
		await expect(
			canvas.getByRole("heading", { name: "Storefront Web" }),
		).toBeVisible();
		await userEvent.click(canvas.getByRole("button", { name: "Source" }));
		await expect(
			canvas.getByRole("button", { name: "Source" }),
		).toHaveAttribute("aria-pressed", "true");
		await waitFor(() =>
			expect(
				canvas.queryByRole("heading", { name: "Storefront Web" }),
			).toBeNull(),
		);
		await expect(
			canvas.getByText("# Storefront Web", { exact: false }),
		).toBeVisible();
	},
};

export const Image: Story = {
	args: {
		path: ["web", "public", "og-image.png"],
		content: {
			type: "image",
			src: picture,
			alt: "og-image.png",
			width: 1200,
			height: 630,
		},
		size: "84 KB",
	},
	play: async ({ canvas }) => {
		await expect(
			canvas.getByRole("img", { name: "og-image.png" }),
		).toBeVisible();
		await expect(canvas.getByText("1200 × 630 · 84 KB")).toBeVisible();
	},
};

/** A binary file, or one too large to load. Copying its path is the one thing left to do here. */
export const NoPreview: Story = {
	args: {
		path: ["web", "pnpm-lock.yaml"],
		content: { type: "none", reason: "Too large to preview" },
		size: "412 KB",
		onCopyPath: fn(),
	},
	play: async ({ canvas, userEvent, args }) => {
		await expect(
			canvas.getByText("Too large to preview · 412 KB"),
		).toBeVisible();
		await userEvent.click(canvas.getByRole("button", { name: "Copy path" }));
		await expect(args.onCopyPath).toHaveBeenCalled();
	},
};

export const Loading: Story = {
	args: { state: "loading", content: undefined },
};

export const Failed: Story = {
	args: {
		state: "error",
		content: undefined,
		error: "The agent's session didn't answer in time.",
		onRetry: fn(),
	},
	play: async ({ canvas, userEvent, args }) => {
		await userEvent.click(canvas.getByRole("button", { name: "Retry" }));
		await expect(args.onRetry).toHaveBeenCalled();
	},
};

/** The agent deleted the file while its tab was open. */
export const Deleted: Story = {
	args: {
		path: ["web", "e2e", "fixtures", "slow-network.json"],
		state: "deleted",
		note: "Tester deleted this 12s ago",
	},
	play: async ({ canvas }) => {
		await expect(canvas.getByText("This file was deleted")).toBeVisible();
	},
};
