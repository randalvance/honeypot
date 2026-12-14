import { useEffect, useState } from "react";

import {
	type Plan,
	useDestinationCheck,
	useFolderCheck,
	useRepoCheck,
} from "@/components/add-workspace/shared";
import {
	defaultDestination,
	type RepoRef,
	suggestedName,
	titleCase,
} from "@/data/workspace-sources";

export type Source =
	| { kind: "repo"; ref: RepoRef | null }
	| { kind: "folder"; path: string | null };

export function useDraft(source: Source) {
	const ref = source.kind === "repo" ? source.ref : null;
	const path = source.kind === "folder" ? source.path : null;
	const [repoCheck, retryRepo] = useRepoCheck(ref);
	const [folderCheck] = useFolderCheck(path);
	const repo =
		source.kind === "repo" &&
		repoCheck.state === "done" &&
		repoCheck.value.status === "found"
			? repoCheck.value.repo
			: null;
	const folder =
		source.kind === "folder" &&
		folderCheck.state === "done" &&
		folderCheck.value.status === "found"
			? folderCheck.value.folder
			: null;

	const [name, setName] = useState("");
	const [dest, setDest] = useState("");
	const [branch, setBranch] = useState("");
	const [initGit, setInitGit] = useState(true);

	useEffect(() => {
		if (!repo) return;
		setName(titleCase(repo.name));
		setDest(defaultDestination(repo));
		setBranch(repo.defaultBranch);
	}, [repo]);
	useEffect(() => {
		if (folder) setName(suggestedName(folder));
	}, [folder]);

	const [destCheck] = useDestinationCheck(repo ? dest : null, repo);

	let plan: Plan | null = null;
	if (
		repo &&
		destCheck.state === "done" &&
		destCheck.value.status === "free" &&
		name.trim()
	)
		plan = { kind: "clone", repo, dest, branch, name };
	if (folder && name.trim()) plan = { kind: "folder", folder, name, initGit };

	return {
		repoCheck,
		retryRepo,
		folderCheck,
		repo,
		folder,
		name,
		setName,
		dest,
		setDest,
		branch,
		setBranch,
		initGit,
		setInitGit,
		destCheck,
		plan,
	};
}

export type Draft = ReturnType<typeof useDraft>;
