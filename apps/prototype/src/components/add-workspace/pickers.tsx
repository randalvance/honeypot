import {
	cn,
	FieldLabel,
	Input,
	NativeSelect,
	NativeSelectOption,
} from "@primepaw/ui";
import { GitBranchIcon, LockIcon } from "lucide-react";
import { useId } from "react";

import { ago, type RemoteRepo } from "@/data/workspace-sources";

export function RepoRow({
	repo,
	onPick,
	className,
}: {
	repo: RemoteRepo;
	onPick: () => void;
	className?: string;
}) {
	return (
		<button
			type="button"
			onClick={onPick}
			className={cn(
				"flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-accent/60",
				className,
			)}
		>
			<GitBranchIcon className="size-4 shrink-0 text-muted-foreground" />
			<span className="min-w-0 flex-1 truncate">
				<span className="text-muted-foreground">{repo.owner}/</span>
				{repo.name}
			</span>
			{repo.private && (
				<LockIcon
					aria-label="Private"
					className="size-3 text-muted-foreground"
				/>
			)}
			<span className="text-xs text-muted-foreground tabular-nums">
				{ago(repo.pushedAt)}
			</span>
		</button>
	);
}

export function NameField({
	value,
	onChange,
}: {
	value: string;
	onChange: (v: string) => void;
}) {
	const id = useId();
	return (
		<div className="space-y-1.5">
			<FieldLabel htmlFor={id}>Workspace name</FieldLabel>
			<Input id={id} value={value} onChange={(e) => onChange(e.target.value)} />
		</div>
	);
}

export function CloneFields({
	repo,
	dest,
	onDestChange,
	branch,
	onBranchChange,
}: {
	repo: RemoteRepo;
	dest: string;
	onDestChange: (v: string) => void;
	branch: string;
	onBranchChange: (v: string) => void;
}) {
	const destId = useId();
	const branchId = useId();
	return (
		<div className="grid gap-3 sm:grid-cols-[1fr_160px]">
			<div className="space-y-1.5">
				<FieldLabel htmlFor={destId}>Clone into</FieldLabel>
				<Input
					id={destId}
					value={dest}
					onChange={(e) => onDestChange(e.target.value)}
					className="font-mono text-[13px]"
					spellCheck={false}
				/>
			</div>
			<div className="space-y-1.5">
				<FieldLabel htmlFor={branchId}>Branch</FieldLabel>
				<NativeSelect
					id={branchId}
					value={branch}
					onChange={(e) => onBranchChange(e.target.value)}
					className="w-full"
				>
					{repo.branches.map((b) => (
						<NativeSelectOption key={b} value={b}>
							{b}
						</NativeSelectOption>
					))}
				</NativeSelect>
			</div>
		</div>
	);
}
