import type { Meta, StoryObj } from "@storybook/react-vite";

import { Input } from "@ui/components/ui/input";
import { Label } from "@ui/components/ui/label";

const meta = {
	title: "Primitives/Input",
	component: Input,
	args: { placeholder: "Search threads…" },
} satisfies Meta<typeof Input>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	render: (args) => <Input className="w-72" {...args} />,
};

export const WithLabel: Story = {
	render: (args) => (
		<div className="grid w-72 gap-1.5">
			<Label htmlFor="name">Name</Label>
			<Input id="name" {...args} placeholder="Orders API" />
		</div>
	),
};

export const Invalid: Story = {
	render: (args) => (
		<Input className="w-72" aria-invalid defaultValue="orders api" {...args} />
	),
};
export const Disabled: Story = {
	render: (args) => <Input className="w-72" disabled {...args} />,
};
export const File: Story = {
	render: (args) => <Input className="w-72" type="file" {...args} />,
};
