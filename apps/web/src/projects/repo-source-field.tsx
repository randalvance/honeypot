import type { RepoInspection } from "@honeypot/server/api";
import { BranchRef, Icon, Input, Spinner } from "@primepaw/ui";
import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { Fragment, useEffect, useState } from "react";
import { Link } from "react-router";
import { Field } from "@/components/field";
import { repoSourceQueries } from "@/lib/queries";
import { FormError } from "@/projects/form-error";
import { repoKey } from "@/projects/repos";

type Preview =
	| { readonly kind: "empty" }
	| { readonly kind: "checking" }
	| { readonly kind: "failed"; readonly error: Error }
	| { readonly kind: "found"; readonly inspection: RepoInspection };

/** The text of one repo source field and what the server reads it as, checked once typing pauses. */
export function useRepoSource() {
	const [text, setText] = useState("");
	const source = text.trim();
	const settled = useSettled(source, 300);
	const query = useQuery({
		...repoSourceQueries.inspect(settled),
		enabled: settled !== "",
	});
	const preview = previewOf(source, settled, query);
	return {
		text,
		setText,
		preview,
		found: preview.kind === "found" ? preview.inspection : undefined,
	};
}

export type RepoSourceState = ReturnType<typeof useRepoSource>;

function previewOf(
	source: string,
	settled: string,
	query: UseQueryResult<RepoInspection, Error>,
): Preview {
	if (source === "") return { kind: "empty" };
	if (settled !== source) return { kind: "checking" };
	switch (query.status) {
		case "pending":
			return { kind: "checking" };
		case "error":
			return { kind: "failed", error: query.error };
		case "success":
			return { kind: "found", inspection: query.data };
	}
}

function useSettled<T>(value: T, delayMs: number): T {
	const [settled, setSettled] = useState(value);
	useEffect(() => {
		const timer = setTimeout(() => setSettled(value), delayMs);
		return () => clearTimeout(timer);
	}, [value, delayMs]);
	return settled;
}

export function RepoSourceField({
	id,
	source,
}: {
	id: string;
	source: RepoSourceState;
}) {
	return (
		<div className="flex flex-col gap-2">
			<Field id={id} label="GitHub repo or folder path">
				<Input
					id={id}
					value={source.text}
					onChange={(e) => source.setText(e.target.value)}
					placeholder="owner/name, a GitHub URL, or /path/to/folder"
					className="font-mono"
					spellCheck={false}
					autoComplete="off"
				/>
			</Field>
			<RepoPreview preview={source.preview} />
		</div>
	);
}

function RepoPreview({ preview }: { preview: Preview }) {
	switch (preview.kind) {
		case "empty":
			return null;
		case "checking":
			return (
				<p
					aria-busy="true"
					className="flex items-center gap-2 text-sm text-muted-foreground"
				>
					<Spinner /> Checking…
				</p>
			);
		case "failed":
			return <FormError error={preview.error} />;
		case "found":
			return <RepoSummary inspection={preview.inspection} />;
	}
}

function RepoSummary({ inspection }: { inspection: RepoInspection }) {
	const { repo, usedBy } = inspection;
	return (
		<section
			aria-label="Repo preview"
			className="flex flex-col gap-2 rounded-lg border p-3 text-sm"
		>
			<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
				<span className="flex min-w-0 items-center gap-2">
					<Icon
						name={repo.kind === "local" ? "folder" : "globe"}
						className="text-muted-foreground"
					/>
					<span className="truncate font-mono">{repoKey(repo)}</span>
				</span>
				<BranchRef name={repo.defaultBranch} />
			</div>
			{inspection.kind === "local" && inspection.uncommitted > 0 && (
				<p className="text-muted-foreground">
					{inspection.uncommitted} uncommitted{" "}
					{inspection.uncommitted === 1 ? "change" : "changes"}. Runs start from
					the last commit on {repo.defaultBranch}, so agents won't see them.
				</p>
			)}
			{usedBy.length > 0 && (
				<p>
					{usedBy.map((project, index) => (
						<Fragment key={project.id}>
							{separator(index, usedBy.length)}
							<Link
								to={`/projects/${project.id}`}
								className="font-medium underline underline-offset-3"
							>
								{project.name}
							</Link>
						</Fragment>
					))}{" "}
					already {usedBy.length === 1 ? "uses" : "use"} this repo.
				</p>
			)}
		</section>
	);
}

function separator(index: number, count: number): string {
	if (index === 0) return "";
	return index === count - 1 ? " and " : ", ";
}
