import type { Meta, StoryObj } from "@storybook/react-vite";

import { AppMark } from "@ui/components/primepaw/app-mark";

const meta = {
	title: "Primepaw/AppMark",
	component: AppMark,
	parameters: {
		docs: {
			description: {
				component:
					"No logo file exists yet. The sidebar shows Lucide's `workflow` glyph on a 28px `primary` tile beside the name.",
			},
		},
	},
	decorators: [
		(Story) => (
			<div className="w-64 rounded-xl border bg-sidebar p-2 text-sidebar-foreground">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof AppMark>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const NameOnly: Story = { args: { tagline: "" } };
