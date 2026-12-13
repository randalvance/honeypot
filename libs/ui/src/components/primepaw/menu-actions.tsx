import {
	ContextMenuItem,
	ContextMenuSeparator,
} from "@ui/components/ui/context-menu";
import {
	DropdownMenuItem,
	DropdownMenuSeparator,
} from "@ui/components/ui/dropdown-menu";
import type { LucideIcon } from "lucide-react";
import * as React from "react";

/** One entry in a menu of actions. The same list can fill a right-click menu and a "…" menu. */
export interface MenuAction {
	id: string;
	label: string;
	icon?: LucideIcon;
	onSelect: () => void;
	disabled?: boolean;
	/** Draw a divider above this action. */
	separator?: boolean;
	variant?: "default" | "destructive";
}

export interface MenuActionItemsProps {
	actions: MenuAction[];
	/** Which menu the items go in: a `DropdownMenuContent` or a `ContextMenuContent`. */
	menu: "dropdown" | "context";
}

/** Renders a list of actions as the items of a dropdown or context menu. */
export function MenuActionItems({ actions, menu }: MenuActionItemsProps) {
	const Item = menu === "dropdown" ? DropdownMenuItem : ContextMenuItem;
	const Separator =
		menu === "dropdown" ? DropdownMenuSeparator : ContextMenuSeparator;
	return (
		<>
			{actions.map(
				(
					{
						id,
						label,
						icon: ActionIcon,
						onSelect,
						disabled,
						separator,
						variant,
					},
					i,
				) => (
					<React.Fragment key={id}>
						{separator && i > 0 && <Separator />}
						<Item disabled={disabled} variant={variant} onSelect={onSelect}>
							{ActionIcon && <ActionIcon />}
							{label}
						</Item>
					</React.Fragment>
				),
			)}
		</>
	);
}
