import type { Agent, AgentId } from "@honeypot/server/api";
import { Button, Input } from "@primepaw/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router";
import { MemoryNotes } from "@/agents/memory-notes";
import {
	blankDraft,
	fromDraft,
	hasRepeatedName,
	Issues,
	issuesOf,
	ProfileFields,
	profilePaths,
	SaveError,
	toDraft,
} from "@/agents/profile-fields";
import { Field } from "@/components/field";
import { ApiRequestError, client, unwrap } from "@/lib/api";
import { agentQueries } from "@/lib/queries";
import { AgentPermissions } from "@/permissions/agent-permissions";
import { FormError } from "@/projects/form-error";

export function AgentPage() {
	const agentId = useParams().agentId as AgentId | undefined;
	if (!agentId) {
		return (
			<div className="flex flex-col gap-8">
				<AgentEditor />
				<MemoryNotes />
			</div>
		);
	}
	return <SavedAgent key={agentId} agentId={agentId} />;
}

function SavedAgent({ agentId }: { agentId: AgentId }) {
	const agent = useQuery(agentQueries.agents.detail(agentId));
	if (agent.error instanceof ApiRequestError && agent.error.status === 404) {
		return <Navigate to="/agents" replace />;
	}
	if (agent.error) return <FormError error={agent.error} />;
	if (!agent.data) return <p className="text-muted-foreground">Loading…</p>;
	return (
		<div className="flex flex-col gap-8">
			<AgentEditor agent={agent.data} />
			<AgentPermissions subject={agent.data.id} name={agent.data.name} />
			<MemoryNotes agent={agent.data} />
		</div>
	);
}

function AgentEditor({ agent }: { agent?: Agent }) {
	const navigate = useNavigate();
	const [name, setName] = useState(agent?.name ?? "");
	const [profile, setProfile] = useState(() =>
		agent ? toDraft(agent.profile) : blankDraft,
	);
	const save = useMutation({
		mutationFn: () => {
			const json = { name, profile: fromDraft(profile) };
			return agent
				? unwrap(
						client.api.agents[":agentId"].$put({
							param: { agentId: agent.id },
							json,
						}),
					)
				: unwrap(client.api.agents.$post({ json }));
		},
		onSuccess: ({ agent: saved }) => {
			if (!agent) return navigate(`/agents/${saved.id}`);
		},
	});
	const remove = useMutation({
		mutationFn: (id: AgentId) =>
			unwrap(client.api.agents[":agentId"].$delete({ param: { agentId: id } })),
		onSuccess: () => navigate("/agents"),
	});
	const issues = issuesOf(save.error);
	const submit = (event: FormEvent) => {
		event.preventDefault();
		if (!hasRepeatedName(profile)) save.mutate();
	};
	return (
		<form onSubmit={submit} className="flex flex-col gap-4">
			<div className="flex items-center justify-between gap-3">
				<h2 className="font-heading text-xl font-semibold">
					{agent?.name ?? "New agent"}
				</h2>
				<div className="flex gap-2">
					{agent && (
						<Button
							type="button"
							variant="destructive"
							disabled={remove.isPending}
							onClick={() => remove.mutate(agent.id)}
						>
							Delete agent
						</Button>
					)}
					<Button type="submit" disabled={save.isPending}>
						Save agent
					</Button>
				</div>
			</div>
			<FormError error={remove.error} />
			<Field id="agent-name" label="Name">
				<Input
					id="agent-name"
					value={name}
					onChange={(e) => setName(e.target.value)}
				/>
				<Issues issues={issues} at="name" />
			</Field>
			<ProfileFields
				id="agent"
				value={profile}
				onChange={setProfile}
				issues={issues}
			/>
			<SaveError
				error={save.error}
				shown={["name", ...profilePaths(profile)]}
			/>
		</form>
	);
}
