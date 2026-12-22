import type { PermissionRequest } from "@honeypot/server/api";
import { NativeSelect, NativeSelectOption } from "@primepaw/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { type DecisionFilter, permissionQueries } from "@/lib/queries";
import { useConflictNotice } from "@/permissions/conflict-notice";
import { DecisionList } from "@/permissions/decision-list";
import { RequestCard } from "@/permissions/request-card";
import { FormError } from "@/projects/form-error";

/** Every request nobody answered yet, oldest first, wherever its chat or run is. */
export function InboxPage() {
	const waiting = useQuery(permissionQueries.waiting());
	const requests = (waiting.data ?? []) as PermissionRequest[];
	const { notice, onConflict } = useConflictNotice();
	return (
		<div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
			<div className="flex items-baseline justify-between gap-3">
				<h1 className="font-heading text-2xl font-semibold">Inbox</h1>
				<Link
					to="/inbox/history"
					className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground"
				>
					Permission history
				</Link>
			</div>
			<p className="text-sm text-muted-foreground">
				Agents that stopped to ask. Each one waits until you answer, and waiting
				never turns into Allow. An Allow here is sent after five seconds, so you
				can undo it. A Deny is sent at once.
			</p>
			{notice}
			<FormError error={waiting.error} />
			{waiting.data && requests.length === 0 && (
				<p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
					Nothing is waiting for you.
				</p>
			)}
			<ul aria-label="Waiting requests" className="flex flex-col gap-4">
				{requests.map((request, index) => (
					<li key={request.id}>
						<RequestCard
							request={request}
							undoAllow
							showOwner
							onConflict={onConflict}
							shortcut={index === 0}
						/>
					</li>
				))}
			</ul>
		</div>
	);
}

/** Everything agents were allowed or denied, asked or not. */
export function PermissionHistoryPage() {
	const [outcome, setOutcome] = useState("");
	const [decider, setDecider] = useState("");
	const filter: DecisionFilter = {
		...(outcome === "" ? {} : { outcome: outcome as "allowed" }),
		...(decider === "" ? {} : { decider: decider as "asked" }),
		limit: 200,
	};
	const decisions = useQuery(permissionQueries.decisions(filter));
	return (
		<div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
			<div className="flex items-baseline justify-between gap-3">
				<h1 className="font-heading text-2xl font-semibold">
					Permission history
				</h1>
				<Link
					to="/inbox"
					className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground"
				>
					Inbox
				</Link>
			</div>
			<p className="text-sm text-muted-foreground">
				Every action an agent was allowed or denied, newest first, with who or
				what decided. Most never asked: a level or a saved rule decided them.
			</p>
			<div className="flex flex-wrap gap-3">
				<NativeSelect
					aria-label="Outcome"
					value={outcome}
					onChange={(event) => setOutcome(event.target.value)}
				>
					<NativeSelectOption value="">Every outcome</NativeSelectOption>
					<NativeSelectOption value="allowed">Allowed</NativeSelectOption>
					<NativeSelectOption value="denied">Denied</NativeSelectOption>
					<NativeSelectOption value="cancelled">Cancelled</NativeSelectOption>
				</NativeSelect>
				<NativeSelect
					aria-label="Who decided"
					value={decider}
					onChange={(event) => setDecider(event.target.value)}
				>
					<NativeSelectOption value="">Asked or not</NativeSelectOption>
					<NativeSelectOption value="asked">You were asked</NativeSelectOption>
					<NativeSelectOption value="auto">No one was asked</NativeSelectOption>
				</NativeSelect>
			</div>
			<FormError error={decisions.error} />
			{decisions.data?.length === 0 ? (
				<p className="text-sm text-muted-foreground">Nothing yet.</p>
			) : (
				<DecisionList decisions={(decisions.data ?? []) as never} />
			)}
		</div>
	);
}
