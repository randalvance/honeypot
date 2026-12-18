import type { Agent, MemoryNote } from "@honeypot/server/api";
import { Button, Input, Textarea } from "@primepaw/ui";
import { useMutation } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Field } from "@/components/field";
import { client, unwrap } from "@/lib/api";
import { FormError } from "@/projects/form-error";

const memoryApi = client.api.agents[":agentId"].memory;

export function MemoryNotes({ agent }: { agent?: Agent }) {
	return (
		<section className="flex flex-col gap-3">
			<h3 className="font-heading text-lg font-semibold">Memory</h3>
			<p className="text-sm text-muted-foreground">
				Markdown notes the agent reads at the start of a run and can append to.
			</p>
			{agent ? (
				<>
					<ul aria-label="Memory notes" className="flex flex-col gap-2">
						{agent.memory.map((note) => (
							<NoteItem key={note.id} agent={agent} note={note} />
						))}
					</ul>
					<NoteForm agent={agent} labelPrefix="Note" action="Add note" />
				</>
			) : (
				<p className="text-sm">Save the agent to add notes.</p>
			)}
		</section>
	);
}

function NoteItem({ agent, note }: { agent: Agent; note: MemoryNote }) {
	const [editing, setEditing] = useState(false);
	const remove = useMutation({
		mutationFn: () =>
			unwrap(
				memoryApi[":noteId"].$delete({
					param: { agentId: agent.id, noteId: note.id },
				}),
			),
	});
	if (editing) {
		return (
			<li className="rounded-lg border p-3">
				<NoteForm
					agent={agent}
					note={note}
					labelPrefix={`Edit ${note.name}`}
					action="Save note"
					onDone={() => setEditing(false)}
				/>
			</li>
		);
	}
	return (
		<li className="flex flex-col gap-2 rounded-lg border p-3">
			<div className="flex items-start justify-between gap-3">
				<div>
					<p className="font-mono text-sm">
						memory/{agent.name.toLowerCase()}/{note.name}.md
					</p>
					<p className="text-sm text-muted-foreground">
						written by you · {new Date(note.updatedAt).toLocaleString()}
					</p>
				</div>
				<div className="flex gap-1">
					<Button
						variant="ghost"
						size="xs"
						aria-label={`Edit ${note.name}`}
						onClick={() => setEditing(true)}
					>
						Edit
					</Button>
					<Button
						variant="ghost"
						size="xs"
						aria-label={`Delete ${note.name}`}
						disabled={remove.isPending}
						onClick={() => remove.mutate()}
					>
						Delete
					</Button>
				</div>
			</div>
			<p className="whitespace-pre-wrap text-sm">{note.body}</p>
			<FormError error={remove.error} />
		</li>
	);
}

function NoteForm(props: {
	agent: Agent;
	note?: MemoryNote;
	labelPrefix: string;
	action: string;
	onDone?: () => void;
}) {
	const { agent, note, labelPrefix, action, onDone } = props;
	const [name, setName] = useState(note?.name ?? "");
	const [body, setBody] = useState(note?.body ?? "");
	const save = useMutation({
		mutationFn: () =>
			note
				? unwrap(
						memoryApi[":noteId"].$put({
							param: { agentId: agent.id, noteId: note.id },
							json: { name, body },
						}),
					)
				: unwrap(
						memoryApi.$post({
							param: { agentId: agent.id },
							json: { name, body },
						}),
					),
		onSuccess: () => {
			if (onDone) return onDone();
			setName("");
			setBody("");
		},
	});
	const submit = (event: FormEvent) => {
		event.preventDefault();
		save.mutate();
	};
	const prefix = labelPrefix.toLowerCase().replace(/\W+/g, "-");
	return (
		<form onSubmit={submit} className="flex flex-col gap-2">
			<Field id={`${prefix}-name`} label={`${labelPrefix} name`}>
				<Input
					id={`${prefix}-name`}
					placeholder="conventions"
					value={name}
					onChange={(e) => setName(e.target.value)}
				/>
			</Field>
			<Field id={`${prefix}-body`} label={`${labelPrefix} body`}>
				<Textarea
					id={`${prefix}-body`}
					value={body}
					onChange={(e) => setBody(e.target.value)}
				/>
			</Field>
			<div className="flex gap-2">
				<Button type="submit" disabled={save.isPending}>
					{action}
				</Button>
				{onDone && (
					<Button type="button" variant="ghost" onClick={onDone}>
						Cancel
					</Button>
				)}
			</div>
			<FormError error={save.error} />
		</form>
	);
}
