import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	NativeSelect,
	NativeSelectOptGroup,
	NativeSelectOption,
} from "@ui/components/ui/native-select";
import { expect, fn } from "storybook/test";

const meta = {
	title: "Primitives/NativeSelect",
	component: NativeSelect,
	args: { onChange: fn(), "aria-label": "Sort by", defaultValue: "newest" },
	render: (args) => (
		<NativeSelect {...args}>
			<NativeSelectOption value="newest">Newest first</NativeSelectOption>
			<NativeSelectOption value="oldest">Oldest first</NativeSelectOption>
			<NativeSelectOption value="name">Name</NativeSelectOption>
		</NativeSelect>
	),
} satisfies Meta<typeof NativeSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ args, canvas, userEvent }) => {
		const select = canvas.getByRole("combobox", { name: "Sort by" });
		await expect(select).toHaveValue("newest");
		await userEvent.selectOptions(select, "Name");
		await expect(select).toHaveValue("name");
		await expect(args.onChange).toHaveBeenCalledOnce();
	},
};
export const Small: Story = { args: { size: "sm" } };
export const Disabled: Story = { args: { disabled: true } };
export const Invalid: Story = { args: { "aria-invalid": true } };

export const Grouped: Story = {
	args: { "aria-label": "Branch", defaultValue: "main" },
	render: (args) => (
		<NativeSelect {...args}>
			<NativeSelectOptGroup label="Local">
				<NativeSelectOption value="main">main</NativeSelectOption>
				<NativeSelectOption value="fix-orders">fix-orders</NativeSelectOption>
			</NativeSelectOptGroup>
			<NativeSelectOptGroup label="Remote">
				<NativeSelectOption value="origin/main">origin/main</NativeSelectOption>
			</NativeSelectOptGroup>
		</NativeSelect>
	),
};
