import type { Meta, StoryObj } from "@storybook/react-vite";

import { Textarea } from "@ui/components/ui/textarea";

const meta = {
	title: "Primitives/Textarea",
	component: Textarea,
	args: { placeholder: "You review pull requests for the Orders API…" },
} satisfies Meta<typeof Textarea>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	render: (args) => <Textarea className="w-96" {...args} />,
};
export const Mono: Story = {
	render: (args) => (
		<Textarea
			className="w-96 font-mono text-xs"
			rows={6}
			defaultValue={
				"---\nname: changelog\ndescription: Write release notes from merged PRs\n---\n\n# Changelog"
			}
			{...args}
		/>
	),
};
export const Invalid: Story = {
	render: (args) => <Textarea className="w-96" aria-invalid {...args} />,
};
