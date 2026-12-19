import type {
	ActionKind,
	Level,
	LevelRow,
	PermissionRule,
	PermissionSubject,
} from "@honeypot/server/api";
import {
	Badge,
	Button,
	Input,
	NativeSelect,
	NativeSelectOption,
	Section,
} from "@primepaw/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Link } from "react-router";
import { client, unwrap } from "@/lib/api";
import { permissionKeys, permissionQueries } from "@/lib/queries";
import { DecisionList } from "@/permissions/decision-list";
import {
	ago,
	isMcp,
	kindWords,
	levelWords,
	orderSteps,
	ruleSentence,
	scopePhrase,
} from "@/permissions/words";
import { FormError } from "@/projects/form-error";

const levels: readonly Level[] = ["allow", "ask", "deny"];

/** An agent's permissions: the fixed limits, a level per kind of action, its saved rules, and the order they apply in. */
export function AgentPermissions({
	subject,
	name,
}: {
	subject: PermissionSubject;
	/** "Scout" or "The companion". */
	name: string;
}) {
	const queryClient = useQueryClient();
	const permissions = useQuery(permissionQueries.subject(subject));
	const recent = useQuery(permissionQueries.decisions({ subject, limit: 5 }));
	const [removed, setRemoved] = useState<PermissionRule | undefined>();
	const refresh = () =>
		queryClient.invalidateQueries({ queryKey: permissionKeys.all });
	const param = { subject };
	const setLevel = useMutation({
		mutationFn: (json: { key: string; level: Level | null }) =>
			unwrap(
				client.api.permissions.subjects[":subject"].levels.$put({
					param,
					json: json as never,
				}),
			),
		onSettled: refresh,
	});
	const reset = useMutation({
		mutationFn: () =>
			unwrap(
				client.api.permissions.subjects[":subject"].levels.reset.$post({
					param,
				}),
			),
		onSettled: refresh,
	});
	const addRule = useMutation({
		mutationFn: (
			rule: Pick<PermissionRule, "effect" | "kind" | "pattern"> &
				Partial<Pick<PermissionRule, "scope">>,
		) =>
			unwrap(
				client.api.permissions.subjects[":subject"].rules.$post({
					param,
					json: { scope: { kind: "all" }, ...rule } as never,
				}),
			),
		onSuccess: () => setRemoved(undefined),
		onSettled: refresh,
	});
	const removeRule = useMutation({
		mutationFn: (rule: PermissionRule) =>
			unwrap(
				client.api.permissions.subjects[":subject"].rules[":ruleId"].$delete({
					param: { subject, ruleId: rule.id },
				}),
			),
		onSuccess: (_data, rule) => setRemoved(rule),
		onSettled: refresh,
	});

	if (permissions.error) return <FormError error={permissions.error} />;
	if (!permissions.data) {
		return <p className="text-muted-foreground">Loading…</p>;
	}
	const rows = permissions.data.levels as LevelRow[];
	const rules = permissions.data.rules as PermissionRule[];
	const changed = rows.some(
		(row) => row.level !== row.start || Object.keys(row.tools).length > 0,
	);

	return (
		<div className="flex flex-col gap-4" data-testid="agent-permissions">
			<h2 className="font-heading text-xl font-semibold">Permissions</h2>
			<FormError
				error={
					setLevel.error ?? reset.error ?? addRule.error ?? removeRule.error
				}
			/>
			<Section
				title="Fixed limits"
				description="Always on. Nothing on this page, and no approval, can widen them."
				action={<Badge variant="outline">Fixed</Badge>}
			>
				<ul className="flex flex-col gap-1.5 text-sm">
					<li>
						In a run, {name} reads and writes its own worktree and nothing else.
					</li>
					<li>
						In a chat, it writes the chat's working folder and reads the folder
						of the repo the chat is on.
					</li>
					<li>Commands cannot reach the network.</li>
					<li className="text-muted-foreground">
						The operating system enforces this for every command, and each file
						tool call is checked. An action outside these folders is refused and
						never shown as a request. MCP servers are the exception: they run
						with their own access, outside the folders and the sandbox, so their
						tools have levels below.
					</li>
				</ul>
			</Section>

			<Section
				title="Levels"
				description={`What happens when ${name} wants to do each kind of thing.`}
				action={
					<Button
						type="button"
						variant="ghost"
						size="sm"
						disabled={!changed || reset.isPending}
						onClick={() => reset.mutate()}
					>
						Reset to starting levels
					</Button>
				}
			>
				<ul className="divide-y">
					{rows.map((row) => (
						<LevelItem
							key={row.kind}
							row={row}
							ruleCount={rules.filter((rule) => rule.kind === row.kind).length}
							onChange={(key, level) => setLevel.mutate({ key, level })}
						/>
					))}
				</ul>
				<p className="mt-3 text-xs text-muted-foreground">
					Every agent starts with: read files Allow, board tools Allow, git
					commit Allow, the network Deny, and everything else Ask. Ask stops the
					agent until you answer. It never becomes Allow by waiting. Moving a
					level to Deny also denies what is waiting. Moving it to Allow leaves
					waiting requests for you to answer.
				</p>
			</Section>

			<Section
				title="Saved rules"
				description={`Made with “Always allow”, or added here. They belong to ${name} only.`}
				action={<Badge variant="secondary">{rules.length}</Badge>}
			>
				{rules.length === 0 ? (
					<p className="text-sm text-muted-foreground">
						No rules yet. Choose “Always allow” on a request to save one.
					</p>
				) : (
					<ul className="divide-y" aria-label="Saved rules">
						{rules.map((rule) => {
							const level = rows.find((row) => row.kind === rule.kind)?.level;
							return (
								<li
									key={rule.id}
									className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0"
								>
									<Badge
										variant={
											rule.effect === "deny" ? "destructive" : "secondary"
										}
										className="mt-0.5"
									>
										{rule.effect === "deny" ? "Deny" : "Allow"}
									</Badge>
									<div className="flex min-w-0 flex-1 flex-col gap-0.5">
										<p className="text-sm text-pretty">
											{ruleSentence(rule, name, scopePhrase(rule.scope))}
										</p>
										<p className="font-mono text-xs break-all text-muted-foreground">
											{rule.pattern}
										</p>
										<p className="text-xs text-muted-foreground">
											Saved {ago(rule.createdAt)} ago
											{rule.requestId !== undefined && " from a request"}
										</p>
										{rule.effect === "allow" && level === "deny" && (
											<p className="text-xs text-warning-foreground">
												No effect while {kindWords(rule.kind).label} is set to
												Deny. Deny wins.
											</p>
										)}
									</div>
									<Button
										type="button"
										variant="ghost"
										size="sm"
										aria-label={`Remove the rule ${rule.pattern}`}
										disabled={removeRule.isPending}
										onClick={() => removeRule.mutate(rule)}
									>
										Remove
									</Button>
								</li>
							);
						})}
					</ul>
				)}
				{removed && (
					<p
						role="status"
						className="mt-3 flex flex-wrap items-center gap-2 text-sm"
					>
						Rule removed. {name} will ask again for{" "}
						<code className="font-mono">{removed.pattern}</code>.
						<Button
							type="button"
							variant="outline"
							size="sm"
							disabled={addRule.isPending}
							onClick={() =>
								addRule.mutate({
									effect: removed.effect,
									kind: removed.kind,
									pattern: removed.pattern,
									scope: removed.scope,
								})
							}
						>
							Undo
						</Button>
					</p>
				)}
				<AddRule
					kinds={rows.filter((row) => !row.fixed).map((row) => row.kind)}
					onAdd={(rule) => addRule.mutate(rule)}
				/>
			</Section>

			<Section
				title="When they disagree"
				description="Checked from the top. The first one that matches decides, so a deny always wins."
			>
				<ol className="flex flex-col gap-2 text-sm">
					{orderSteps.map((step, index) => (
						<li key={step.title} className="flex items-start gap-3">
							<span
								aria-hidden
								className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium tabular-nums"
							>
								{index + 1}
							</span>
							<span>
								<span className="font-medium">{step.title}.</span>{" "}
								<span className="text-muted-foreground">{step.body}</span>
							</span>
						</li>
					))}
				</ol>
			</Section>

			<Section
				title="Recent"
				description={`The last things ${name} was allowed or denied.`}
				action={
					<Link
						to="/inbox/history"
						className="shrink-0 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
					>
						All history
					</Link>
				}
			>
				{recent.data && recent.data.length > 0 ? (
					<DecisionList decisions={recent.data as never} compact />
				) : (
					<p className="text-sm text-muted-foreground">Nothing yet.</p>
				)}
			</Section>
		</div>
	);
}

function LevelItem({
	row,
	ruleCount,
	onChange,
}: {
	row: LevelRow;
	ruleCount: number;
	onChange: (key: string, level: Level | null) => void;
}) {
	const words = kindWords(row.kind);
	const id = useId();
	const [tool, setTool] = useState("");
	const tools = Object.entries(row.tools);
	return (
		<li className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
			<div className="flex flex-wrap items-center gap-x-4 gap-y-2">
				<div className="min-w-40 flex-1">
					<p id={id} className="text-sm font-medium">
						{words.label}
					</p>
					<p className="text-xs text-muted-foreground">
						{words.description}
						{row.level !== row.start && ` Starts at ${levelWords[row.start]}.`}
						{ruleCount > 0 &&
							` ${ruleCount} saved ${ruleCount === 1 ? "rule" : "rules"}.`}
					</p>
				</div>
				{row.fixed ? (
					<Badge variant="outline">{levelWords[row.level]} · fixed</Badge>
				) : (
					<fieldset
						aria-labelledby={id}
						className="inline-flex rounded-lg border bg-background p-0.5"
					>
						{levels.map((level) => (
							<label
								key={level}
								className="cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground has-checked:bg-accent has-checked:text-accent-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
							>
								<input
									type="radio"
									name={id}
									className="sr-only"
									checked={row.level === level}
									onChange={() =>
										onChange(row.kind, level === row.start ? null : level)
									}
								/>
								{levelWords[level]}
							</label>
						))}
					</fieldset>
				)}
			</div>
			{isMcp(row.kind) && (
				<div className="flex flex-col gap-1.5 pl-4">
					{tools.map(([name, level]) => (
						<div key={name} className="flex flex-wrap items-center gap-3">
							<p className="min-w-40 flex-1 font-mono text-xs">{name}</p>
							<NativeSelect
								size="sm"
								aria-label={`Level for ${name}`}
								value={level}
								onChange={(event) =>
									onChange(
										`${row.kind}/${name}`,
										event.target.value === "same"
											? null
											: (event.target.value as Level),
									)
								}
							>
								<NativeSelectOption value="same">
									Same as server ({levelWords[row.level]})
								</NativeSelectOption>
								<NativeSelectOption value="allow">Allow</NativeSelectOption>
								<NativeSelectOption value="ask">Ask</NativeSelectOption>
								<NativeSelectOption value="deny">Deny</NativeSelectOption>
							</NativeSelect>
						</div>
					))}
					<form
						className="flex flex-wrap items-center gap-2"
						onSubmit={(event) => {
							event.preventDefault();
							if (!tool.trim()) return;
							onChange(`${row.kind}/${tool.trim()}`, "deny");
							setTool("");
						}}
					>
						<Input
							aria-label={`A tool of ${words.label} to give its own level`}
							value={tool}
							onChange={(event) => setTool(event.target.value)}
							placeholder="tool name"
							spellCheck={false}
							className="h-7 w-48 font-mono text-xs"
						/>
						<Button
							type="submit"
							variant="outline"
							size="sm"
							disabled={!tool.trim()}
						>
							Deny this tool
						</Button>
					</form>
				</div>
			)}
		</li>
	);
}

/** Add a rule by hand. A deny rule is how you carve an exception out of an Allow. */
function AddRule({
	kinds,
	onAdd,
}: {
	kinds: readonly ActionKind[];
	onAdd: (rule: Pick<PermissionRule, "effect" | "kind" | "pattern">) => void;
}) {
	const [open, setOpen] = useState(false);
	const [effect, setEffect] = useState<"allow" | "deny">("deny");
	const [kind, setKind] = useState<ActionKind>("command");
	const [pattern, setPattern] = useState("");
	if (!open) {
		return (
			<Button
				type="button"
				variant="outline"
				size="sm"
				className="mt-3"
				onClick={() => setOpen(true)}
			>
				Add a rule
			</Button>
		);
	}
	return (
		<form
			aria-label="Add a rule"
			className="mt-3 flex flex-col gap-2 rounded-lg border p-3"
			onSubmit={(event) => {
				event.preventDefault();
				if (!pattern.trim()) return;
				onAdd({ effect, kind, pattern: pattern.trim() });
				setPattern("");
				setOpen(false);
			}}
		>
			<div className="flex flex-wrap items-center gap-2">
				<NativeSelect
					size="sm"
					aria-label="Allow or deny"
					value={effect}
					onChange={(event) => setEffect(event.target.value as "allow")}
				>
					<NativeSelectOption value="deny">Deny</NativeSelectOption>
					<NativeSelectOption value="allow">Allow</NativeSelectOption>
				</NativeSelect>
				<NativeSelect
					size="sm"
					aria-label="Kind of action"
					value={kind}
					onChange={(event) => setKind(event.target.value as ActionKind)}
				>
					{kinds.map((option) => (
						<NativeSelectOption key={option} value={option}>
							{kindWords(option).label}
						</NativeSelectOption>
					))}
				</NativeSelect>
				<Input
					aria-label="Pattern"
					value={pattern}
					onChange={(event) => setPattern(event.target.value)}
					placeholder="rm -rf *"
					spellCheck={false}
					className="h-7 min-w-40 flex-1 font-mono text-[13px]"
				/>
			</div>
			<p className="text-xs text-muted-foreground">
				The pattern is matched against the command, the file path, or the tool
				name. Use * for anything. A command with several parts runs without
				asking only when a rule covers every part. The rule applies everywhere.
			</p>
			<div className="flex justify-end gap-2">
				<Button
					type="button"
					variant="ghost"
					size="sm"
					onClick={() => setOpen(false)}
				>
					Cancel
				</Button>
				<Button type="submit" size="sm" disabled={!pattern.trim()}>
					Add rule
				</Button>
			</div>
		</form>
	);
}
