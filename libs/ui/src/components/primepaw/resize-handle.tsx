import { cn } from "@ui/lib/utils";
import * as React from "react";

export interface ResizeHandleProps
	extends Omit<React.ComponentProps<"div">, "onChange"> {
	/** The panel's width in px. */
	value: number;
	min: number;
	max: number;
	/** Called while dragging and on each key press, with the width clamped to `min` and `max`. */
	onChange: (value: number) => void;
	/** Which side of the handle the panel it sizes is on. Dragging away from the panel makes it wider. */
	panel?: "left" | "right";
	/** Double-click or Enter goes back to this width. */
	defaultValue?: number;
	/** Px per arrow key press. */
	step?: number;
	"aria-label": string;
}

/**
 * The edge between two panels, for dragging one of them wider or narrower.
 * It is a 1px line with a wider grab area, and works from the keyboard: arrows resize,
 * Home and End jump to the limits.
 */
export function ResizeHandle({
	value,
	min,
	max,
	onChange,
	panel = "right",
	defaultValue,
	step = 16,
	className,
	"aria-label": ariaLabel,
	...props
}: ResizeHandleProps) {
	const drag = React.useRef<{ x: number; value: number } | null>(null);
	const [dragging, setDragging] = React.useState(false);
	const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v)));
	// Moving the handle towards the panel makes the panel narrower.
	const sign = panel === "right" ? -1 : 1;

	return (
		// biome-ignore lint/a11y/useSemanticElements: ARIA window splitter: a focusable separator div takes arrow keys, which an hr cannot.
		<div
			role="separator"
			aria-orientation="vertical"
			aria-label={ariaLabel}
			aria-valuenow={value}
			aria-valuemin={min}
			aria-valuemax={max}
			tabIndex={0}
			data-slot="resize-handle"
			data-dragging={dragging ? "" : undefined}
			onPointerDown={(e) => {
				if (e.button !== 0) return;
				e.preventDefault();
				e.currentTarget.setPointerCapture(e.pointerId);
				drag.current = { x: e.clientX, value };
				setDragging(true);
			}}
			onPointerMove={(e) => {
				if (drag.current)
					onChange(
						clamp(drag.current.value + sign * (e.clientX - drag.current.x)),
					);
			}}
			onPointerUp={() => {
				drag.current = null;
				setDragging(false);
			}}
			onPointerCancel={() => {
				drag.current = null;
				setDragging(false);
			}}
			onDoubleClick={() =>
				defaultValue !== undefined && onChange(clamp(defaultValue))
			}
			onKeyDown={(e) => {
				const to =
					e.key === "ArrowLeft"
						? value - sign * step
						: e.key === "ArrowRight"
							? value + sign * step
							: e.key === "Home"
								? min
								: e.key === "End"
									? max
									: e.key === "Enter"
										? defaultValue
										: undefined;
				if (to === undefined) return;
				e.preventDefault();
				onChange(clamp(to));
			}}
			className={cn(
				"group/handle relative z-10 w-px shrink-0 cursor-col-resize touch-none bg-border outline-none select-none after:absolute after:inset-y-0 after:-left-1 after:w-2 hover:bg-ring focus-visible:bg-ring data-dragging:bg-ring",
				className,
			)}
			{...props}
		/>
	);
}
