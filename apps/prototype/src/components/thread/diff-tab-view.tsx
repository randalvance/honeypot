import { Button, DiffView } from "@primepaw/ui";
import { EyeIcon } from "lucide-react";
import { useEffect } from "react";

import type { FileRoot } from "@/data/files";
import { useFiles } from "@/data/files-store";
import { type DiffScope, diffKey } from "@/data/git";
import { useGit } from "@/data/git-store";

/** One file's changes, as the body of its tab. `root` is missing when the folder it was in has left the workspace. */
export function DiffTabView({
	threadId,
	root,
	scope,
	path,
}: {
	threadId: string;
	root: FileRoot | undefined;
	scope: DiffScope;
	path: string;
}) {
	const { diffs, loadDiff, layout, setLayout } = useGit();
	const { openFile } = useFiles();
	const segments = path.split("/");

	const diskId = root?.diskId;
	const state = diskId ? diffs[diffKey(diskId, scope, path)] : undefined;
	const known = Boolean(state);
	useEffect(() => {
		if (diskId && !known) loadDiff(diskId, scope, path);
	}, [diskId, scope, path, known, loadDiff]);

	if (!root)
		return (
			<DiffView
				className="h-full"
				path={segments}
				state="error"
				error="The folder this file was in has left the workspace."
			/>
		);

	const data = state?.data;
	// "Load anyway" keeps the tab busy until the lines arrive.
	const loadingLarge = state?.large && data?.content.type === "large";
	// After a deletion there is no file to go to. A deleted file in an old commit may well be back.
	const noFile =
		data?.change === "deleted" && scope !== "work"
			? false
			: data?.change === "deleted";

	return (
		<DiffView
			className="h-full"
			path={[root.name, ...segments]}
			previousPath={data?.previousPath}
			change={data?.change}
			comparison={data?.comparison}
			state={
				!state || state.status === "loading" || loadingLarge
					? "loading"
					: state.status === "ready"
						? "ready"
						: "error"
			}
			error={state?.error}
			onRetry={() => loadDiff(root.diskId, scope, path, { force: true })}
			content={data?.content}
			layout={layout}
			onLayoutChange={setLayout}
			onLoadLarge={() =>
				loadDiff(root.diskId, scope, path, { loadLarge: true })
			}
			actions={
				<Button
					variant="ghost"
					size="xs"
					disabled={noFile}
					onClick={() => openFile(threadId, { rootId: root.id, path }, "keep")}
				>
					<EyeIcon data-icon="inline-start" />
					View File
				</Button>
			}
		/>
	);
}
