import type { AnswerQuestion, Question } from "@honeypot/server/api";
import { Badge, Button, Textarea } from "@primepaw/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { MessageCircleQuestionIcon } from "lucide-react";
import { useId, useState } from "react";
import { Link } from "react-router";
import { ApiRequestError, client, unwrap } from "@/lib/api";
import { chatKeys, questionKeys, runKeys } from "@/lib/queries";
import { ago } from "@/permissions/words";
import { FormError } from "@/projects/form-error";

/** What became of a question, in the owner's words. */
export function questionOutcome(question: Question): string {
	const { state } = question;
	switch (state.kind) {
		case "waiting":
			return "Waiting for you";
		case "withdrawn":
			return `Withdrawn · ${state.reason}`;
		case "cancelled":
			return state.delivered
				? `You cancelled it · ${question.agentName} carried on without an answer`
				: "You cancelled it";
		case "answered": {
			const said = [state.answer.option, state.answer.text]
				.filter((part) => part !== undefined)
				.join(" · ");
			return state.delivered
				? `You answered: ${said} · ${question.agentName} has it`
				: `You answered: ${said}`;
		}
	}
}

/**
 * One question an agent asked the owner. Its words come from the agent, which may have read text
 * from an issue, so they render as plain text. Picking never sends on its own.
 */
export function QuestionCard({
	question,
	showOwner = false,
	onConflict,
	onStop,
}: {
	question: Question;
	showOwner?: boolean;
	/** Someone else answered first. The card is about to leave, so its page says so. */
	onConflict?: () => void;
	/** Stop task calls this instead of stopping the chat or cancelling the run. A factory's Stop also takes the task out of the factory. */
	onStop?: () => void;
}) {
	const queryClient = useQueryClient();
	const [picked, setPicked] = useState<string | undefined>();
	const [text, setText] = useState("");
	const promptId = useId();
	const open = question.state.kind === "waiting";
	const { owner, options } = question;

	const settled = (error: Error | null) => {
		void queryClient.invalidateQueries({ queryKey: questionKeys.all });
		void queryClient.invalidateQueries({
			queryKey:
				owner.kind === "chat"
					? chatKeys.detail(owner.chatId)
					: runKeys.detail(owner.runId),
		});
		if (error instanceof ApiRequestError && error.status === 409)
			onConflict?.();
	};
	const send = useMutation({
		mutationFn: (json: AnswerQuestion) =>
			unwrap(
				client.api.questions[":questionId"].answer.$post({
					param: { questionId: question.id },
					json,
				}),
			),
		onSettled: (_data, error) => settled(error),
	});
	const cancel = useMutation({
		mutationFn: () =>
			unwrap(
				client.api.questions[":questionId"].cancel.$post({
					param: { questionId: question.id },
				}),
			),
		onSettled: (_data, error) => settled(error),
	});
	const stop = useMutation({
		mutationFn: async () => {
			if (owner.kind === "chat") {
				await unwrap(
					client.api.chats[":chatId"].stop.$post({
						param: { chatId: owner.chatId },
					}),
				);
			} else {
				await unwrap(
					client.api.runs[":runId"].cancel.$post({
						param: { runId: owner.runId },
					}),
				);
			}
		},
		onSettled: (_data, error) => settled(error),
	});
	const busy = send.isPending || cancel.isPending || stop.isPending;
	const error = send.error ?? cancel.error ?? stop.error;
	const elsewhere = error instanceof ApiRequestError && error.status === 409;
	const written = question.allowText ? text.trim() : "";
	const ready = picked !== undefined || written !== "";

	return (
		<section
			aria-label={`Question from ${question.agentName}`}
			data-state={question.state.kind}
			className="flex flex-col rounded-xl border border-l-2 border-l-warning bg-card shadow-xs"
		>
			<header className="flex items-start gap-2.5 px-4 pt-3.5 pb-3">
				<MessageCircleQuestionIcon
					aria-hidden
					className="mt-0.5 size-4 shrink-0 text-info"
				/>
				<div className="flex min-w-0 flex-1 flex-col gap-0.5">
					<p className="flex flex-wrap items-center gap-x-2 text-xs font-medium text-muted-foreground">
						<span>Question · {question.agentName}</span>
						{open && <span>· asked {ago(question.createdAt)}</span>}
						{showOwner && (
							<Link
								to={
									owner.kind === "chat"
										? `/chat/${owner.chatId}`
										: `/runs/${owner.runId}`
								}
								className="ml-auto font-normal underline underline-offset-2 hover:text-foreground"
							>
								{owner.kind === "chat" ? "Chat" : "Run"}: {question.ownerLabel}
							</Link>
						)}
					</p>
					<h3
						id={promptId}
						className="text-sm font-medium text-pretty whitespace-pre-wrap"
					>
						{question.text}
					</h3>
					{question.context !== undefined && (
						<p className="text-sm text-pretty whitespace-pre-wrap text-muted-foreground">
							{question.context}
						</p>
					)}
				</div>
			</header>
			{!open ? (
				<p role="status" className="border-t px-4 py-3 text-sm">
					{questionOutcome(question)}
				</p>
			) : (
				<form
					className="flex flex-col"
					onSubmit={(event) => {
						event.preventDefault();
						if (!ready) return;
						send.mutate({
							...(picked === undefined ? {} : { option: picked }),
							...(written === "" ? {} : { text: written }),
						});
					}}
				>
					<div className="flex flex-col gap-2 px-4 pb-4">
						{options.length > 0 && (
							<div
								role="radiogroup"
								aria-labelledby={promptId}
								className="grid gap-1.5"
							>
								{options.map((option) => (
									<label
										key={option.label}
										className="flex w-full cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-sm transition-colors hover:bg-accent/50 has-checked:border-primary has-checked:bg-primary/5 has-focus-visible:border-ring has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
									>
										<input
											type="radio"
											name={promptId}
											value={option.label}
											checked={option.label === picked}
											onChange={() => setPicked(option.label)}
											className="mt-0.5 size-4 shrink-0 accent-primary outline-none"
										/>
										<span className="min-w-0 flex-1 space-y-0.5">
											<span className="block leading-snug">{option.label}</span>
											{option.description !== undefined && (
												<span className="block text-xs text-muted-foreground">
													{option.description}
												</span>
											)}
										</span>
										{option.recommended && (
											<Badge variant="secondary">Recommended</Badge>
										)}
									</label>
								))}
							</div>
						)}
						{question.allowText && (
							<Textarea
								value={text}
								onChange={(event) => setText(event.target.value)}
								rows={options.length > 0 ? 1 : 2}
								aria-label={
									options.length > 0
										? "Add to your answer, or answer in your own words"
										: "Your answer"
								}
								placeholder={
									options.length > 0
										? "Add to your answer, or answer in your own words"
										: "Type your answer"
								}
								className="min-h-9"
							/>
						)}
					</div>
					<footer className="flex flex-wrap items-center gap-2 border-t px-4 py-3">
						<Button
							type="button"
							variant="ghost"
							size="sm"
							disabled={busy}
							onClick={() => (onStop ? onStop() : stop.mutate())}
						>
							Stop task
						</Button>
						<Button
							type="button"
							variant="outline"
							size="sm"
							className="ml-auto"
							disabled={busy}
							onClick={() => cancel.mutate()}
						>
							Cancel question
						</Button>
						<Button type="submit" size="sm" disabled={!ready || busy}>
							Send answer
						</Button>
					</footer>
					<p className="px-4 pb-3 text-xs text-muted-foreground">
						{question.agentName} waits until you answer, however long that
						takes. Cancel question tells it no answer is coming, and it carries
						on with its best judgment.
					</p>
				</form>
			)}
			{!elsewhere && error && (
				<div className="px-4 pb-3">
					<FormError error={error} />
				</div>
			)}
		</section>
	);
}
