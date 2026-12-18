import { randomUUID } from "node:crypto";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import type { Database, Reader } from "../../db.ts";
import type { ServerEvent } from "../../events.ts";
import { ApiError, notFound } from "../../http.ts";
import {
	type Agent,
	AgentId,
	type AgentInput,
	AgentProfile,
	type AgentSummary,
	type Companion,
	emptyProfile,
	type MemoryNote,
	MemoryNoteId,
	type NoteInput,
} from "./model.ts";
import { agents, companion as companionTable, memoryNotes } from "./schema.ts";
import type { SkillsLibrary } from "./skills.ts";

/** Every agent method that misses its agent throws `not_found`. A write that changes nothing logs no event. */
export interface Agents {
	companion(): Companion;
	/** A skill missing from the library is `invalid_request` at `profile.skills.<i>`. */
	saveCompanion(profile: AgentProfile): Promise<Companion>;
	/** Ordered by name. */
	listAgents(): AgentSummary[];
	getAgent(id: AgentId): Agent;
	/** The same skill check as `saveCompanion`. A taken name, ignoring case, is a `conflict`. */
	createAgent(input: AgentInput): Promise<Agent>;
	/** Replaces the name and the profile, with the same checks as `createAgent`. */
	saveAgent(id: AgentId, input: AgentInput): Promise<Agent>;
	/** Idempotent. Deletes the agent's memory in the same commit. */
	deleteAgent(id: AgentId): void;
	/** A note name the agent already has, ignoring case, is a `conflict`. */
	addNote(id: AgentId, input: NoteInput): MemoryNote;
	editNote(id: AgentId, noteId: MemoryNoteId, input: NoteInput): MemoryNote;
	/** Idempotent for a missing note. */
	deleteNote(id: AgentId, noteId: MemoryNoteId): void;
}

export function createAgents(deps: {
	readonly db: Database;
	readonly library: SkillsLibrary;
}): Agents {
	const { db, library } = deps;
	const changed = (agentId: AgentId): ServerEvent[] => [
		{ type: "agent.changed", agentId },
	];

	const requireSkills = async (profile: AgentProfile) => {
		const present = await Promise.all(profile.skills.map(library.has));
		const issues = profile.skills.flatMap((ref, index) =>
			present[index]
				? []
				: [
						{
							path: `profile.skills.${index}`,
							message: `skills/${ref} has no SKILL.md`,
						},
					],
		);
		if (issues.length > 0) {
			throw new ApiError({
				code: "invalid_request",
				message: "the skills library is missing a listed skill",
				issues,
			});
		}
	};

	const requireAgent = (read: Reader, id: AgentId) => {
		const row = read.select().from(agents).where(eq(agents.id, id)).get();
		if (!row) throw new ApiError(notFound("agent").error);
		return row;
	};

	// SQLite's lower() folds only ASCII, so the comparison runs here.
	const requireFreeName = (read: Reader, name: string, self?: AgentId) => {
		const folded = foldName(name);
		const taken = read
			.select({ name: agents.name })
			.from(agents)
			.where(self === undefined ? undefined : ne(agents.id, self))
			.all()
			.find((row) => foldName(row.name) === folded);
		if (taken) {
			throw new ApiError({
				code: "conflict",
				message: `an agent named ${taken.name} already exists`,
			});
		}
	};

	const requireFreeNoteName = (
		read: Reader,
		id: AgentId,
		name: string,
		self?: MemoryNoteId,
	) => {
		const taken = read
			.select({ name: memoryNotes.name })
			.from(memoryNotes)
			.where(
				and(
					eq(memoryNotes.agentId, id),
					eq(sql`lower(${memoryNotes.name})`, sql`lower(${name})`),
					self === undefined ? undefined : ne(memoryNotes.id, self),
				),
			)
			.get();
		if (taken) {
			throw new ApiError({
				code: "conflict",
				message: `the agent already has a note named ${taken.name}`,
			});
		}
	};

	const getAgent = (id: AgentId): Agent => {
		const row = requireAgent(db.read, id);
		return {
			id,
			name: row.name,
			profile: AgentProfile.parse(row.profile),
			memory: db.read
				.select({
					id: memoryNotes.id,
					name: memoryNotes.name,
					body: memoryNotes.body,
					updatedAt: memoryNotes.updatedAt,
				})
				.from(memoryNotes)
				.where(eq(memoryNotes.agentId, id))
				.orderBy(asc(sql`lower(${memoryNotes.name})`))
				.all(),
		};
	};

	return {
		companion() {
			const row = db.read.select().from(companionTable).get();
			return { profile: row ? AgentProfile.parse(row.profile) : emptyProfile };
		},

		async saveCompanion(profile) {
			await requireSkills(profile);
			return db.commit((tx) => {
				const row = tx.select().from(companionTable).get();
				const value = { profile };
				if (sameJson(row?.profile ?? emptyProfile, profile)) {
					return { value, events: [] };
				}
				tx.insert(companionTable)
					.values({ id: 1, profile })
					.onConflictDoUpdate({ target: companionTable.id, set: { profile } })
					.run();
				return { value, events: [{ type: "companion.changed" }] };
			});
		},

		listAgents() {
			return db.read
				.select({ id: agents.id, name: agents.name })
				.from(agents)
				.orderBy(asc(sql`lower(${agents.name})`))
				.all();
		},

		getAgent,

		async createAgent(input) {
			await requireSkills(input.profile);
			const id = AgentId.parse(randomUUID());
			db.commit((tx) => {
				requireFreeName(tx, input.name);
				tx.insert(agents)
					.values({ id, ...input })
					.run();
				return { value: undefined, events: changed(id) };
			});
			return getAgent(id);
		},

		async saveAgent(id, input) {
			requireAgent(db.read, id);
			await requireSkills(input.profile);
			db.commit((tx) => {
				const row = requireAgent(tx, id);
				if (row.name === input.name && sameJson(row.profile, input.profile)) {
					return { value: undefined, events: [] };
				}
				requireFreeName(tx, input.name, id);
				tx.update(agents).set(input).where(eq(agents.id, id)).run();
				return { value: undefined, events: changed(id) };
			});
			return getAgent(id);
		},

		deleteAgent(id) {
			db.commit((tx) => {
				tx.delete(memoryNotes).where(eq(memoryNotes.agentId, id)).run();
				const { changes } = tx.delete(agents).where(eq(agents.id, id)).run();
				return { value: undefined, events: changes > 0 ? changed(id) : [] };
			});
		},

		addNote(id, input) {
			return db.commit((tx) => {
				requireAgent(tx, id);
				requireFreeNoteName(tx, id, input.name);
				const note = {
					id: MemoryNoteId.parse(randomUUID()),
					...input,
					updatedAt: new Date().toISOString(),
				};
				tx.insert(memoryNotes)
					.values({ ...note, agentId: id })
					.run();
				return { value: note, events: changed(id) };
			});
		},

		editNote(id, noteId, input) {
			return db.commit((tx) => {
				requireAgent(tx, id);
				const where = and(
					eq(memoryNotes.id, noteId),
					eq(memoryNotes.agentId, id),
				);
				const row = tx.select().from(memoryNotes).where(where).get();
				if (!row) throw new ApiError(notFound("memory note").error);
				if (row.name === input.name && row.body === input.body) {
					const { agentId: _, ...note } = row;
					return { value: note, events: [] };
				}
				requireFreeNoteName(tx, id, input.name, noteId);
				const note = {
					id: noteId,
					...input,
					updatedAt: new Date().toISOString(),
				};
				tx.update(memoryNotes).set(note).where(where).run();
				return { value: note, events: changed(id) };
			});
		},

		deleteNote(id, noteId) {
			db.commit((tx) => {
				requireAgent(tx, id);
				const { changes } = tx
					.delete(memoryNotes)
					.where(and(eq(memoryNotes.id, noteId), eq(memoryNotes.agentId, id)))
					.run();
				return { value: undefined, events: changes > 0 ? changed(id) : [] };
			});
		},
	};
}

function foldName(name: string): string {
	return name.normalize("NFC").toLowerCase();
}

function sameJson(stored: unknown, next: unknown): boolean {
	return JSON.stringify(stored) === JSON.stringify(next);
}
