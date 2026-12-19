import { Hono } from "hono";
import { z } from "zod";
import { jsonBodyLimit, validate } from "../../http.ts";
import type { PermissionsStore } from "../permissions/store.ts";
import type { Runs } from "../runs/store.ts";
import {
	AgentId,
	AgentInput,
	CompanionInput,
	MemoryNoteId,
	NoteInput,
} from "./model.ts";
import type { SkillsLibrary } from "./skills.ts";
import type { Agents } from "./store.ts";

const AgentParam = z.object({ agentId: AgentId });
const NoteParam = z.object({ agentId: AgentId, noteId: MemoryNoteId });

export function companionRoute(agents: Agents) {
	return new Hono()
		.get("/", (c) => c.json({ companion: agents.companion() }, 200))
		.put("/", jsonBodyLimit, validate("json", CompanionInput), async (c) => {
			const { profile } = c.req.valid("json");
			return c.json({ companion: await agents.saveCompanion(profile) }, 200);
		});
}

export function agentsRoute(
	agents: Agents,
	permissions: Pick<PermissionsStore, "forget">,
	runs: Pick<Runs, "agentDeleted">,
) {
	return new Hono()
		.get("/", (c) => c.json({ agents: agents.listAgents() }, 200))
		.post("/", jsonBodyLimit, validate("json", AgentInput), async (c) =>
			c.json({ agent: await agents.createAgent(c.req.valid("json")) }, 201),
		)
		.get("/:agentId", validate("param", AgentParam), (c) =>
			c.json({ agent: agents.getAgent(c.req.valid("param").agentId) }, 200),
		)
		.put(
			"/:agentId",
			validate("param", AgentParam),
			jsonBodyLimit,
			validate("json", AgentInput),
			async (c) => {
				const { agentId } = c.req.valid("param");
				const agent = await agents.saveAgent(agentId, c.req.valid("json"));
				return c.json({ agent }, 200);
			},
		)
		.delete("/:agentId", validate("param", AgentParam), (c) => {
			const { agentId } = c.req.valid("param");
			agents.deleteAgent(agentId);
			runs.agentDeleted(agentId);
			permissions.forget(agentId);
			return c.body(null, 204);
		})
		.post(
			"/:agentId/memory",
			validate("param", AgentParam),
			jsonBodyLimit,
			validate("json", NoteInput),
			(c) => {
				const { agentId } = c.req.valid("param");
				return c.json(
					{ note: agents.addNote(agentId, c.req.valid("json")) },
					201,
				);
			},
		)
		.put(
			"/:agentId/memory/:noteId",
			validate("param", NoteParam),
			jsonBodyLimit,
			validate("json", NoteInput),
			(c) => {
				const { agentId, noteId } = c.req.valid("param");
				const note = agents.editNote(agentId, noteId, c.req.valid("json"));
				return c.json({ note }, 200);
			},
		)
		.delete("/:agentId/memory/:noteId", validate("param", NoteParam), (c) => {
			const { agentId, noteId } = c.req.valid("param");
			agents.deleteNote(agentId, noteId);
			return c.body(null, 204);
		});
}

export function skillsRoute(library: SkillsLibrary) {
	return new Hono().get("/", async (c) =>
		c.json({ skills: await library.list() }, 200),
	);
}
