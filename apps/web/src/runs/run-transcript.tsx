import type { PermissionRequest, Run } from "@honeypot/server/api";
import { Shimmer } from "@primepaw/ui";
import { useQuery } from "@tanstack/react-query";
import { TranscriptParts } from "@/components/transcript-parts";
import { permissionQueries, runQueries } from "@/lib/queries";
import { useConflictNotice } from "@/permissions/conflict-notice";
import { RequestCard } from "@/permissions/request-card";
import { decisionNotes } from "@/permissions/words";
import { FormError } from "@/projects/form-error";

/** A run's transcript as it streams, and the request it waits on with its answer buttons. */
export function RunTranscript({
	run,
	onStop,
}: {
	run: Run;
	/** What the request's Stop task does instead of answering stop. */
	onStop?: () => void;
}) {
	const parts = useQuery(runQueries.parts(run.id));
	const requests = useQuery(permissionQueries.ofRun(run.id));
	const decisions = useQuery(
		permissionQueries.decisions({ runId: run.id, limit: 200 }),
	);
	const { notice, onConflict } = useConflictNotice();
	const isWaiting = run.state.kind === "waiting";
	const isRunning = run.state.kind === "running" || isWaiting;
	const waiting = (requests.data as PermissionRequest[] | undefined)?.find(
		(request) => request.state.kind === "waiting",
	);
	const transcriptParts = parts.data?.map((entry) => entry.part) ?? [];
	return (
		<>
			{notice}
			<FormError error={parts.error} />
			{transcriptParts.length > 0 ? (
				<TranscriptParts
					parts={transcriptParts}
					streaming={isRunning && !isWaiting}
					notes={decisionNotes(decisions.data ?? [])}
				/>
			) : isRunning ? (
				<Shimmer className="text-sm">Running…</Shimmer>
			) : (
				<p className="text-sm text-muted-foreground">
					No transcript parts recorded.
				</p>
			)}
			{waiting && (
				<RequestCard
					key={waiting.id}
					request={waiting}
					shortcut
					onConflict={onConflict}
					{...(onStop === undefined ? {} : { onStop })}
				/>
			)}
		</>
	);
}
