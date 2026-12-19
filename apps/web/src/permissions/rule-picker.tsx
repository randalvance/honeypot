import type { PermissionRequest, RuleScope } from "@honeypot/server/api";
import { Button, Checkbox, Input, Label } from "@primepaw/ui";
import { useId, useState } from "react";
import { kindWords, matches, ruleSentence } from "@/permissions/words";

interface ScopeOption {
	readonly id: string;
	readonly scope: RuleScope;
	readonly label: string;
	/** As the rule's sentence ends: "in this chat only". */
	readonly phrase: string;
}

function scopesOf(request: PermissionRequest): ScopeOption[] {
	const own: ScopeOption =
		request.owner.kind === "chat"
			? {
					id: "owner",
					scope: { kind: "chat", chatId: request.owner.chatId },
					label: "Only in this chat",
					phrase: "in this chat only",
				}
			: {
					id: "owner",
					scope: { kind: "run", runId: request.owner.runId },
					label: "Only in this run",
					phrase: "in this run only",
				};
	return [
		own,
		...(request.projectId === undefined
			? []
			: [
					{
						id: "project",
						scope: { kind: "project", projectId: request.projectId },
						label: "In this project",
						phrase: "in this project",
					} satisfies ScopeOption,
				]),
		{
			id: "all",
			scope: { kind: "all" },
			label: "Everywhere",
			phrase: "everywhere",
		},
	];
}

/**
 * "Always allow": the rule that would be saved, spelled out before it is saved.
 * It opens on a narrow rule, never the broadest, and a broad one has to be ticked.
 */
export function RulePicker({
	request,
	agentName,
	pending,
	onCancel,
	onSave,
}: {
	request: PermissionRequest;
	agentName: string;
	pending: boolean;
	onCancel: () => void;
	onSave: (rule: { pattern: string; scope: RuleScope }) => void;
}) {
	const choices = request.ruleChoices;
	const start = choices.find((choice) => choice.id === "narrow") ?? choices[0];
	const scopes = scopesOf(request);
	const [choice, setChoice] = useState<string>(start?.id ?? "custom");
	const [custom, setCustom] = useState(start?.pattern ?? "");
	const [scopeId, setScopeId] = useState(scopes[0]?.id ?? "all");
	const [confirmed, setConfirmed] = useState(false);
	const id = useId();

	const picked = choices.find((option) => option.id === choice);
	const pattern = (picked ? picked.pattern : custom).trim();
	const covers = pattern !== "" && matches(pattern, request.action.target);
	const broadest = choices.find((option) => option.broad);
	const broad = picked
		? picked.broad
		: pattern === "*" ||
			(broadest !== undefined && pattern === broadest.pattern);
	const scope = scopes.find((option) => option.id === scopeId) ?? scopes[0];
	const ready = covers && scope !== undefined && (!broad || confirmed);

	return (
		<form
			aria-labelledby={`${id}-heading`}
			className="flex flex-col gap-4"
			onSubmit={(event) => {
				event.preventDefault();
				if (ready && scope) onSave({ pattern, scope: scope.scope });
			}}
			onKeyDown={(event) => {
				if (event.key === "Escape") {
					event.stopPropagation();
					onCancel();
				}
			}}
		>
			<div className="flex flex-col gap-0.5">
				<p id={`${id}-heading`} className="text-sm font-medium">
					Save a rule for {agentName}
				</p>
				<p className="text-xs text-muted-foreground">
					Pick how much the rule covers. Nothing is saved until you press Save.
				</p>
			</div>

			<fieldset className="flex flex-col gap-1.5">
				<legend className="mb-1.5 text-xs font-medium text-muted-foreground">
					What the rule covers
				</legend>
				{[
					...choices.map((option) => ({
						value: option.id as string,
						label: option.label,
						detail: `${option.pattern}${option.broad ? " · broad" : ""}`,
					})),
					{
						value: "custom",
						label: "Write the pattern yourself",
						detail: "Use * for anything.",
					},
				].map((option) => (
					<label
						key={option.value}
						className="flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-sm has-checked:border-primary has-checked:bg-primary/5"
					>
						<input
							type="radio"
							name={`${id}-covers`}
							className="mt-1"
							checked={choice === option.value}
							onChange={() => {
								setChoice(option.value);
								setConfirmed(false);
								const next = choices.find((c) => c.id === option.value);
								if (next) setCustom(next.pattern);
							}}
						/>
						<span className="flex min-w-0 flex-col">
							<span>{option.label}</span>
							<span className="font-mono text-xs break-all text-muted-foreground">
								{option.detail}
							</span>
						</span>
					</label>
				))}
				{choice === "custom" && (
					<div className="flex flex-col gap-1">
						<Label htmlFor={`${id}-pattern`} className="sr-only">
							Pattern
						</Label>
						<Input
							id={`${id}-pattern`}
							value={custom}
							onChange={(event) => {
								setCustom(event.target.value);
								setConfirmed(false);
							}}
							className="h-8 font-mono text-[13px]"
							spellCheck={false}
						/>
						{!covers && (
							<p role="alert" className="text-xs text-destructive">
								This pattern doesn't cover the action you are being asked about,
								so saving it would not allow it.
							</p>
						)}
					</div>
				)}
			</fieldset>

			<fieldset className="flex flex-col gap-1.5">
				<legend className="mb-1.5 text-xs font-medium text-muted-foreground">
					Where the rule applies
				</legend>
				{scopes.map((option) => (
					<label
						key={option.id}
						className="flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm has-checked:border-primary has-checked:bg-primary/5"
					>
						<input
							type="radio"
							name={`${id}-where`}
							checked={scope?.id === option.id}
							onChange={() => setScopeId(option.id)}
						/>
						{option.label}
					</label>
				))}
			</fieldset>

			<div className="flex flex-col gap-1.5 rounded-lg border bg-muted/40 px-3 py-2.5">
				<p className="text-xs font-medium text-muted-foreground">
					The rule that will be saved
				</p>
				<p className="text-sm text-pretty" data-testid="rule-preview">
					{covers && scope
						? ruleSentence(
								{ effect: "allow", kind: request.action.kind, pattern },
								agentName,
								scope.phrase,
							)
						: "No rule yet."}
				</p>
				<p className="font-mono text-xs break-all">{pattern || "—"}</p>
				<p className="text-xs text-muted-foreground">
					{kindWords(request.action.kind).label}. Folder limits and any Deny
					still win over it.
				</p>
			</div>

			{broad && covers && (
				<div className="flex items-start gap-2.5 rounded-lg border border-warning/50 bg-warning/10 px-3 py-2.5 text-sm">
					<Checkbox
						id={`${id}-broad`}
						checked={confirmed}
						onCheckedChange={(value) => setConfirmed(value === true)}
						className="mt-0.5"
					/>
					<Label htmlFor={`${id}-broad`} className="font-normal text-pretty">
						This is a broad rule. It covers much more than what {agentName} is
						asking for now. Save it anyway.
					</Label>
				</div>
			)}

			<div className="flex flex-wrap justify-end gap-2">
				<Button type="button" variant="ghost" size="sm" onClick={onCancel}>
					Cancel
				</Button>
				<Button type="submit" size="sm" disabled={!ready || pending}>
					Save rule and allow
				</Button>
			</div>
		</form>
	);
}
