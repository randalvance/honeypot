import type { Meta, StoryObj } from "@storybook/react-vite";
import {
	CodeBlock,
	CodeBlockActions,
	CodeBlockCopyButton,
	CodeBlockFilename,
	CodeBlockHeader,
	CodeBlockTitle,
} from "@ui/components/ai-elements/code-block";
import { sampleCode } from "@ui/stories/fixtures";

const meta = {
	title: "AI Elements/CodeBlock",
	component: CodeBlock,
	args: { code: sampleCode, language: "ts" },
	decorators: [
		(Story) => (
			<div className="w-[44rem]">
				<Story />
			</div>
		),
	],
	parameters: {
		docs: {
			description: {
				component:
					"Shiki highlighting through a CSS-variables theme, so code re-colors with the app theme. Try switching themes.",
			},
		},
	},
} satisfies Meta<typeof CodeBlock>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const LineNumbers: Story = { args: { showLineNumbers: true } };

export const WithHeader: Story = {
	render: (args) => (
		<CodeBlock {...args}>
			<CodeBlockHeader>
				<CodeBlockTitle>
					<CodeBlockFilename>tests/checkout.spec.ts</CodeBlockFilename>
				</CodeBlockTitle>
				<CodeBlockActions>
					<CodeBlockCopyButton />
				</CodeBlockActions>
			</CodeBlockHeader>
		</CodeBlock>
	),
};

export const Json: Story = {
	args: {
		language: "json",
		code: JSON.stringify(
			{
				mcpServers: {
					github: {
						command: "npx",
						args: ["-y", "@modelcontextprotocol/server-github"],
						env: { GITHUB_TOKEN: "••••" },
					},
				},
			},
			null,
			2,
		),
	},
};
