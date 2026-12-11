import type { Meta, StoryObj } from "@storybook/react-vite";

const styles = [
	{
		name: "display",
		className: "text-3xl font-semibold tracking-tight",
		spec: "30/36 · 600 · −0.025em",
		sample: "What should we work on?",
		usage: "The one home-screen question.",
	},
	{
		name: "title",
		className: "text-base leading-snug font-medium",
		spec: "16/22 · 500",
		sample: "Orders API",
		usage: "Card and dialog titles.",
	},
	{
		name: "section-title",
		className: "text-sm font-semibold",
		spec: "14/20 · 600",
		sample: "Instructions",
		usage: "Section and kanban column headers.",
	},
	{
		name: "composer",
		className: "text-[15px] leading-normal",
		spec: "15/1.5 · 400",
		sample: "Fix the flaky checkout e2e test",
		usage: "Text typed into the Triage composer.",
	},
	{
		name: "body",
		className: "text-sm",
		spec: "14/20 · 400",
		sample: "Triage picks the workspace and model.",
		usage: "Default UI text.",
	},
	{
		name: "body-medium",
		className: "text-sm font-medium",
		spec: "14/20 · 500",
		sample: "New thread",
		usage: "Buttons, labels, tab triggers, active nav rows.",
	},
	{
		name: "button-sm",
		className: "text-[0.8rem] font-medium",
		spec: "12.8/16 · 500",
		sample: "Upload photo",
		usage: "Small buttons and suggestion chips.",
	},
	{
		name: "caption",
		className: "text-xs text-muted-foreground",
		spec: "12/16 · 400",
		sample: "2 min ago · Orders API",
		usage: "Metadata, descriptions, tooltips.",
	},
	{
		name: "caption-medium",
		className: "text-xs font-medium",
		spec: "12/16 · 500",
		sample: "System prompt",
		usage: "Field labels, badges, kbd keys.",
	},
	{
		name: "overline",
		className:
			"text-xs font-medium tracking-wide uppercase text-muted-foreground",
		spec: "12/16 · 500 · 0.025em",
		sample: "Parameters",
		usage: "Labels above tool input and output.",
	},
	{
		name: "mono",
		className: "font-mono text-[13px]",
		spec: "JetBrains Mono · 13px",
		sample: "search_ci_runs  #1436  PAW-84",
		usage: "Code, commands, paths, tool names and ticket ids.",
	},
];

function TypeScale() {
	return (
		<div className="max-w-4xl divide-y p-6">
			{styles.map((s) => (
				<div key={s.name} className="grid gap-2 py-4 sm:grid-cols-[180px_1fr]">
					<div className="space-y-0.5">
						<code className="text-xs">{s.name}</code>
						<p className="text-xs text-muted-foreground tabular-nums">
							{s.spec}
						</p>
					</div>
					<div className="space-y-1">
						<p className={s.className}>{s.sample}</p>
						<p className="text-xs text-muted-foreground">{s.usage}</p>
					</div>
				</div>
			))}
		</div>
	);
}

const meta = {
	title: "Foundations/Typography",
	component: TypeScale,
	parameters: { layout: "fullscreen" },
	tags: ["!autodocs"],
} satisfies Meta<typeof TypeScale>;

export default meta;

export const Scale: StoryObj<typeof meta> = {};
