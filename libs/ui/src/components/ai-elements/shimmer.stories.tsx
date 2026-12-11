import type { Meta, StoryObj } from "@storybook/react-vite";

import { Shimmer } from "@ui/components/ai-elements/shimmer";

const meta = {
	title: "AI Elements/Shimmer",
	component: Shimmer,
	args: { children: "Triaging your request…", className: "text-sm" },
} satisfies Meta<typeof Shimmer>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Slow: Story = {
	args: { duration: 4, children: "Coder is running the test suite…" },
};
