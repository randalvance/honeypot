import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge } from "@ui/components/ui/badge";
import { CheckIcon } from "lucide-react";

const meta = {
	title: "Primitives/Badge",
	component: Badge,
	args: { children: "Built-in" },
	argTypes: {
		variant: {
			control: "select",
			options: [
				"default",
				"secondary",
				"destructive",
				"outline",
				"ghost",
				"link",
			],
		},
	},
} satisfies Meta<typeof Badge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Variants: Story = {
	render: () => (
		<div className="flex flex-wrap items-center gap-2">
			<Badge>Default</Badge>
			<Badge variant="secondary">12</Badge>
			<Badge variant="outline">frontend</Badge>
			<Badge variant="destructive">Error</Badge>
			<Badge variant="ghost">Ghost</Badge>
			<Badge variant="secondary">
				<CheckIcon /> Connected
			</Badge>
		</div>
	),
};
