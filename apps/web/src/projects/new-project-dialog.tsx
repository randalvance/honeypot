import {
	Button,
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	Input,
} from "@primepaw/ui";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router";
import { Field } from "@/components/field";
import { client, unwrap } from "@/lib/api";
import { FormError } from "@/projects/form-error";
import { RepoSourceField, useRepoSource } from "@/projects/repo-source-field";
import { repoKey } from "@/projects/repos";

export function NewProjectDialog({ onClose }: { onClose: () => void }) {
	const navigate = useNavigate();
	const source = useRepoSource();
	const [typedName, setTypedName] = useState<string>();
	const repo = source.found?.repo;
	const name = typedName ?? (repo ? titleCase(repo.name) : "");
	const create = useMutation({
		mutationFn: (repos: [string]) =>
			unwrap(client.api.projects.$post({ json: { name, repos } })),
		onSuccess: ({ project }) => navigate(project.id),
	});
	const ready = repo !== undefined && name.trim() !== "" && !create.isPending;
	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="sm:max-w-lg">
				<form
					onSubmit={(event) => {
						event.preventDefault();
						if (ready) create.mutate([repoKey(repo)]);
					}}
					className="flex flex-col gap-4"
				>
					<DialogHeader>
						<DialogTitle>New project</DialogTitle>
						<DialogDescription>
							Name a GitHub repo, or a folder on the server's disk that holds a
							Git repo.
						</DialogDescription>
					</DialogHeader>
					<RepoSourceField id="new-project-repo" source={source} />
					{repo && (
						<Field id="new-project-name" label="Project name">
							<Input
								id="new-project-name"
								value={name}
								onChange={(e) => setTypedName(e.target.value)}
							/>
						</Field>
					)}
					<FormError error={create.error} />
					<DialogFooter>
						<Button type="submit" disabled={!ready}>
							Create project
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

function titleCase(name: string): string {
	return name
		.split(/[-_.\s]+/)
		.filter((word) => word !== "")
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(" ");
}
