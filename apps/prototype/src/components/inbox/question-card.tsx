import { Button, cn, Kbd, KbdGroup, Textarea } from "@primepaw/ui";
import { CheckIcon } from "lucide-react";
import * as React from "react";

import {
	RequestActions,
	RequestBody,
	RequestCard,
	type RequestCardProps,
	type RequestLifecycleProps,
	RequestOutcome,
	RequestRecap,
	RequestStop,
} from "@/components/inbox/request-card";
import type {
	RequestAnswer,
	RequestAnswers,
	RequestQuestion,
} from "@/data/types";

const emptyAnswer: RequestAnswer = { optionIds: [], text: "" };

/** A question is answered once it has a pick or some text. */
export const isAnswered = (answer?: RequestAnswer) =>
	!!answer && (answer.optionIds.length > 0 || answer.text.trim().length > 0);

export interface QuestionCardProps
	extends RequestLifecycleProps,
		Pick<RequestCardProps, "title" | "headingLevel" | "className"> {
	/** Any number of questions. They are all shown, and sent together. */
	questions: RequestQuestion[];
	/** Context shown above the questions. */
	children?: React.ReactNode;
	/** Controlled answers. Lift them to keep a draft when the card unmounts. */
	answers?: RequestAnswers;
	defaultAnswers?: RequestAnswers;
	onAnswersChange?: (answers: RequestAnswers) => void;
	/** Called with every answer once each question has one. */
	onSubmit?: (answers: RequestAnswers) => void;
	onStop?: () => void;
	/** How it ended. `stopped` when you stopped the task instead of answering. */
	outcome?: "answered" | "stopped";
	/** Set when the answer was typed somewhere else, such as the thread's composer. Shown in place of per-question answers. */
	reply?: string;
}

/**
 * An agent's question, or several, that it needs answered to continue. You pick,
 * add context or answer in your own words, then send: picking never sends on its own.
 */
export function QuestionCard({
	title,
	headingLevel,
	className,
	questions,
	children,
	answers: answersProp,
	defaultAnswers,
	onAnswersChange,
	onSubmit,
	onStop,
	outcome = "answered",
	reply,
	state = "open",
	...lifecycle
}: QuestionCardProps) {
	// Controlled when `answers` is passed; otherwise the card keeps its own.
	const [own, setOwn] = React.useState<RequestAnswers>(defaultAnswers ?? {});
	const answers = answersProp ?? own;
	const setAnswers = (next: RequestAnswers) => {
		if (answersProp === undefined) setOwn(next);
		onAnswersChange?.(next);
	};
	const answered = questions.filter((q) => isAnswered(answers[q.id])).length;
	const complete = answered === questions.length;

	const setAnswer = (id: string, answer: RequestAnswer) =>
		setAnswers({ ...answers, [id]: answer });

	if (state !== "open") {
		const stopped = outcome === "stopped";
		return (
			<RequestCard
				kind="question"
				title={title}
				headingLevel={headingLevel}
				state={state}
				className={className}
			>
				<RequestBody>
					<RequestOutcome
						state={state}
						summary={
							stopped
								? "You stopped this task"
								: reply
									? "You replied in the thread"
									: "You answered"
						}
						{...lifecycle}
					>
						{!stopped &&
							(reply ? (
								<p className="text-pretty">“{reply}”</p>
							) : (
								<AnswerList questions={questions} answers={answers} />
							))}
					</RequestOutcome>
					{(stopped || reply || state === "withdrawn") && (
						<RequestRecap
							label={
								questions.length === 1
									? "Show the question"
									: `Show the ${questions.length} questions`
							}
						>
							{children}
							<ul className="list-disc space-y-1 pl-5 text-muted-foreground">
								{questions.map((q) => (
									<li key={q.id}>{q.prompt}</li>
								))}
							</ul>
						</RequestRecap>
					)}
				</RequestBody>
			</RequestCard>
		);
	}

	return (
		<RequestCard
			kind="question"
			title={title}
			headingLevel={headingLevel}
			className={className}
		>
			<RequestBody className="space-y-5">
				{children}
				{questions.map((q, i) => (
					<QuestionField
						key={q.id}
						question={q}
						number={questions.length > 1 ? i + 1 : undefined}
						answer={answers[q.id] ?? emptyAnswer}
						onChange={(a) => setAnswer(q.id, a)}
					/>
				))}
			</RequestBody>
			<RequestActions>
				{onStop && <RequestStop onClick={onStop} />}
				<span
					className={cn(
						"flex items-center gap-2 text-xs text-muted-foreground",
						!onStop && "mr-auto",
					)}
				>
					{questions.length > 1 && (
						<span className="tabular-nums" aria-live="polite">
							{answered} of {questions.length} answered
						</span>
					)}
					<KbdGroup className="hidden sm:inline-flex" aria-hidden>
						<Kbd>⌘</Kbd>
						<Kbd>↵</Kbd>
					</KbdGroup>
				</span>
				<Button
					type="button"
					size="sm"
					data-slot="request-primary"
					disabled={!complete}
					onClick={() => onSubmit?.(answers)}
				>
					Send
				</Button>
			</RequestActions>
		</RequestCard>
	);
}

function QuestionField({
	question,
	number,
	answer,
	onChange,
}: {
	question: RequestQuestion;
	number?: number;
	answer: RequestAnswer;
	onChange: (answer: RequestAnswer) => void;
}) {
	const promptId = React.useId();
	const options = question.type === "text" ? [] : (question.options ?? []);
	const single = question.type === "single";
	const refs = React.useRef<(HTMLButtonElement | null)[]>([]);

	const toggle = (id: string) => {
		const picked = answer.optionIds.includes(id);
		const optionIds = single
			? picked
				? []
				: [id]
			: picked
				? answer.optionIds.filter((x) => x !== id)
				: [...answer.optionIds, id];
		onChange({ ...answer, optionIds });
	};

	// Radios share one tab stop: the picked option, or the first when none is.
	const tabStop = single
		? Math.max(
				0,
				options.findIndex((o) => answer.optionIds.includes(o.id)),
			)
		: -1;

	const onArrow = (e: React.KeyboardEvent, i: number) => {
		if (!single) return;
		const step =
			e.key === "ArrowDown" || e.key === "ArrowRight"
				? 1
				: e.key === "ArrowUp" || e.key === "ArrowLeft"
					? -1
					: 0;
		if (!step) return;
		e.preventDefault();
		const next = (i + step + options.length) % options.length;
		const option = options[next];
		if (!option) return;
		refs.current[next]?.focus();
		onChange({ ...answer, optionIds: [option.id] });
	};

	return (
		<div data-slot="request-question" className="space-y-2">
			<p id={promptId} className="leading-snug font-medium text-pretty">
				{number && (
					<span className="mr-1.5 text-muted-foreground tabular-nums">
						{number}.
					</span>
				)}
				{question.prompt}
				{question.type === "multi" && (
					<span className="ml-2 text-xs font-normal text-muted-foreground">
						Pick any that apply
					</span>
				)}
			</p>
			{options.length > 0 && (
				// biome-ignore lint/a11y/useAriaPropsSupportedByRole: The role is radiogroup or group at runtime, and both take aria-labelledby.
				<div
					role={single ? "radiogroup" : "group"}
					aria-labelledby={promptId}
					className="grid gap-1.5"
				>
					{options.map((o, i) => {
						const picked = answer.optionIds.includes(o.id);
						return (
							// biome-ignore lint/a11y/useAriaPropsSupportedByRole: The role is radio or checkbox at runtime, and both take aria-checked.
							<button
								key={o.id}
								ref={(el) => {
									refs.current[i] = el;
								}}
								type="button"
								role={single ? "radio" : "checkbox"}
								aria-checked={picked}
								tabIndex={single ? (i === tabStop ? 0 : -1) : 0}
								onClick={() => toggle(o.id)}
								onKeyDown={(e) => onArrow(e, i)}
								className={cn(
									"flex w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors outline-none hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
									picked && "border-primary bg-primary/5 hover:bg-primary/10",
								)}
							>
								<span
									aria-hidden
									className={cn(
										"mt-0.5 flex size-4 shrink-0 items-center justify-center border border-input",
										single ? "rounded-full" : "rounded-[4px]",
										picked &&
											"border-primary bg-primary text-primary-foreground",
									)}
								>
									{picked &&
										(single ? (
											<span className="size-1.5 rounded-full bg-current" />
										) : (
											<CheckIcon className="size-3" />
										))}
								</span>
								<span className="min-w-0 flex-1 space-y-0.5">
									<span className="block leading-snug">{o.label}</span>
									{o.description && (
										<span className="block text-xs text-muted-foreground">
											{o.description}
										</span>
									)}
								</span>
							</button>
						);
					})}
				</div>
			)}
			<Textarea
				value={answer.text}
				onChange={(e) => onChange({ ...answer, text: e.target.value })}
				rows={question.type === "text" ? 2 : 1}
				aria-label={`${question.prompt} ${options.length > 0 ? "Add context, or answer in your own words" : "Your answer"}`}
				placeholder={
					options.length > 0
						? "Add context, or answer in your own words"
						: "Type your answer"
				}
				className={cn("min-h-9", question.type === "text" && "min-h-16")}
			/>
		</div>
	);
}

/** What you answered, question by question. */
function AnswerList({
	questions,
	answers,
}: {
	questions: RequestQuestion[];
	answers: RequestAnswers;
}) {
	return (
		<dl className="space-y-2">
			{questions.map((q) => {
				const a = answers[q.id] ?? emptyAnswer;
				const picked = (q.options ?? [])
					.filter((o) => a.optionIds.includes(o.id))
					.map((o) => o.label);
				const text = a.text.trim();
				return (
					<div key={q.id} className="space-y-0.5">
						<dt className="text-xs text-muted-foreground">{q.prompt}</dt>
						<dd className="text-pretty">
							{picked.join(", ")}
							{picked.length > 0 && text && (
								<span className="text-muted-foreground"> · </span>
							)}
							{text && <span>“{text}”</span>}
							{picked.length === 0 && !text && (
								<span className="text-muted-foreground">No answer</span>
							)}
						</dd>
					</div>
				);
			})}
		</dl>
	);
}
