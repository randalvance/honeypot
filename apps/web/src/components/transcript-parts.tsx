import type { TranscriptPart } from "@honeypot/server/api";
import {
	MessageResponse,
	Reasoning,
	ReasoningContent,
	ReasoningTrigger,
	Tool,
	ToolContent,
	ToolHeader,
	ToolInput,
	ToolOutput,
} from "@primepaw/ui";

type ToolResultPart = Extract<TranscriptPart, { kind: "tool_result" }>;

function indexToolResults(
	parts: readonly TranscriptPart[],
): Map<string, ToolResultPart> {
	const results = new Map<string, ToolResultPart>();
	for (const part of parts) {
		if (part.kind === "tool_result") {
			results.set(part.callId, part);
		}
	}
	return results;
}

export function TranscriptParts({
	parts,
	streaming = false,
	notes,
}: {
	parts: readonly TranscriptPart[];
	streaming?: boolean;
	/** A line to show under a tool call, by the call's id. */
	notes?: ReadonlyMap<string, string>;
}) {
	const results = indexToolResults(parts);
	const toolCallIds = new Set<string>();
	for (const part of parts) {
		if (part.kind === "tool_call") toolCallIds.add(part.callId);
	}
	const visible = parts.filter(
		(part) => part.kind !== "tool_result" || !toolCallIds.has(part.callId),
	);

	return (
		<div className="flex flex-col gap-3">
			{visible.map((part, index) =>
				renderPart(
					part,
					index,
					streaming && index === visible.length - 1,
					results,
					notes,
				),
			)}
		</div>
	);
}

function renderPart(
	part: TranscriptPart,
	index: number,
	isStreamingLast: boolean,
	results: Map<string, ToolResultPart>,
	notes: ReadonlyMap<string, string> | undefined,
) {
	switch (part.kind) {
		case "text":
			return (
				<MessageResponse key={`text-${index}`} isAnimating={isStreamingLast}>
					{part.text}
				</MessageResponse>
			);
		case "reasoning":
			return (
				<Reasoning
					key={`reasoning-${index}`}
					className="mb-0"
					isStreaming={isStreamingLast}
				>
					<ReasoningTrigger />
					<ReasoningContent>{part.text}</ReasoningContent>
				</Reasoning>
			);
		case "tool_call": {
			const result = results.get(part.callId);
			const note = notes?.get(part.callId);
			return (
				<div
					key={`tool-${part.callId}-${index}`}
					className="flex flex-col gap-1"
				>
					<Tool defaultOpen={result?.isError ?? false} className="mb-0">
						<ToolHeader
							type="dynamic-tool"
							toolName={part.name}
							title={part.name}
							state={
								result
									? result.isError
										? "output-error"
										: "output-available"
									: "input-available"
							}
						/>
						<ToolContent>
							<ToolInput input={part.input} />
							{result && (
								<ToolOutput
									output={result.isError ? undefined : result.output}
									errorText={result.isError ? result.output : undefined}
								/>
							)}
						</ToolContent>
					</Tool>
					{note !== undefined && (
						<p className="text-xs text-muted-foreground">{note}</p>
					)}
				</div>
			);
		}
		case "tool_result":
			return (
				<Tool
					key={`orphan-result-${part.callId}-${index}`}
					defaultOpen={part.isError}
					className="mb-0"
				>
					<ToolHeader
						type="dynamic-tool"
						toolName={part.callId}
						title={part.callId}
						state={part.isError ? "output-error" : "output-available"}
					/>
					<ToolContent>
						<ToolOutput
							output={part.isError ? undefined : part.output}
							errorText={part.isError ? part.output : undefined}
						/>
					</ToolContent>
				</Tool>
			);
	}
}
