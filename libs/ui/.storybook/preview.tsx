import { withThemeByDataAttribute } from "@storybook/addon-themes";
import type { Decorator, Preview } from "@storybook/react-vite";

import "@ui/styles.css";
import { TooltipProvider } from "@ui/components/ui/tooltip";
import { themes } from "@ui/themes/registry";

/** Keep data-appearance (Tailwind's `dark:` variant) in step with the theme toolbar. */
const withAppearance: Decorator = (Story, context) => {
	const selected = context.globals.theme as string | undefined;
	const theme =
		themes.find((t) => t.label === selected || t.id === selected) ?? themes[0];
	document.documentElement.dataset.appearance = theme.appearance;
	return <Story />;
};

const withProviders: Decorator = (Story) => (
	<TooltipProvider delayDuration={200}>
		<Story />
	</TooltipProvider>
);

// Tests render in the theme their Vitest project names (see vitest.config.ts);
// Storybook itself starts in the default theme.
const testTheme = themes.find(
	(t) => t.id === import.meta.env.VITE_STORYBOOK_THEME,
);

const preview: Preview = {
	...(testTheme && { initialGlobals: { theme: testTheme.label } }),
	parameters: {
		layout: "centered",
		controls: { expanded: true, matchers: { color: /(background|color)$/i } },
		backgrounds: { disable: true },
		// Accessibility violations fail the story's test. Opt a story out with { test: "todo" } and a reason.
		a11y: { test: "error" },
		options: {
			storySort: {
				order: [
					"Foundations",
					"Primitives",
					"AI Elements",
					"Primepaw",
					"Patterns",
				],
			},
		},
	},
	decorators: [
		withProviders,
		withAppearance,
		withThemeByDataAttribute({
			themes: Object.fromEntries(themes.map((t) => [t.label, t.id])),
			defaultTheme: "Dark Modern",
			attributeName: "data-theme",
		}),
	],
	tags: ["autodocs"],
};

export default preview;
