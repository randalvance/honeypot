import type { Meta, StoryObj } from "@storybook/react-vite";
import { EntityIcon, IconPicker } from "@ui/components/primepaw/entity-icon";
import { entityColors, type IconName, iconNames } from "@ui/lib/icons";
import { useState } from "react";
import { expect, screen } from "storybook/test";

const meta = {
	title: "Primepaw/EntityIcon",
	component: EntityIcon,
	args: { icon: "server", color: entityColors.blue, size: "md" },
	argTypes: {
		icon: { control: "select", options: iconNames },
		color: { control: "select", options: Object.values(entityColors) },
		size: { control: "inline-radio", options: ["sm", "md", "lg"] },
	},
	parameters: {
		docs: {
			description: {
				component:
					"Workspace and factory icon: the glyph in an entity accent on a 20% tint of it. `muted` for a disabled factory.",
			},
		},
	},
} satisfies Meta<typeof EntityIcon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Sizes: Story = {
	render: (args) => (
		<div className="flex items-center gap-3">
			<EntityIcon {...args} size="sm" />
			<EntityIcon {...args} size="md" />
			<EntityIcon {...args} size="lg" />
		</div>
	),
};

export const Accents: Story = {
	render: (args) => (
		<div className="flex flex-wrap gap-2">
			{Object.values(entityColors).map((c, i) => {
				const icon = iconNames[i * 3];
				if (!icon) throw new Error(`No icon for accent ${c}`);
				return <EntityIcon key={c} {...args} color={c} icon={icon} />;
			})}
		</div>
	),
};

export const Muted: Story = {
	args: { icon: "factory", color: entityColors.orange, muted: true },
};

function PickerDemo() {
	const [value, setValue] = useState<{ icon: IconName; color: string }>({
		icon: "paw",
		color: entityColors.purple,
	});
	return <IconPicker {...value} onChange={setValue} />;
}

export const Picker: StoryObj<typeof IconPicker> = {
	render: () => <PickerDemo />,
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(canvas.getByRole("button", { name: "Change icon" }));
		const rocket = await screen.findByRole("button", { name: "rocket" });
		await userEvent.click(rocket);
		await expect(rocket).toHaveAttribute("aria-pressed", "true");
	},
};
