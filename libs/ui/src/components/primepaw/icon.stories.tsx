import type { Meta, StoryObj } from "@storybook/react-vite";
import { Icon } from "@ui/components/primepaw/icon";
import { iconNames } from "@ui/lib/icons";

const meta = {
	title: "Primepaw/Icon",
	component: Icon,
	args: { name: "paw" },
	argTypes: { name: { control: "select", options: iconNames } },
	parameters: {
		docs: {
			description: {
				component:
					"A glyph from the 30-icon curated set, by key. 16px by default. Pass `label` when the icon carries meaning on its own.",
			},
		},
	},
} satisfies Meta<typeof Icon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Large: Story = {
	args: { name: "rocket", className: "size-8 text-primary" },
};
export const Labelled: Story = {
	args: { name: "shield", label: "Protected branch" },
};
