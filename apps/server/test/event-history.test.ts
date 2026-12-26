import { expect, test } from "vitest";
import { type ServerEventType, StoredEvent } from "../src/events.ts";

const storedRows: { [Type in ServerEventType]: [unknown, ...unknown[]] } = {
	"server.started": [
		{ type: "server.started", seq: 1, at: "2026-11-07T05:17:03.075Z" },
	],
	"project.changed": [
		{
			type: "project.changed",
			projectId: "0b6f2a52-6a1e-4c55-9a2f-3d1c8e7b4a90",
			seq: 2,
			at: "2026-11-07T06:02:41.512Z",
		},
	],
	"companion.changed": [
		{ type: "companion.changed", seq: 3, at: "2026-11-08T02:14:09.330Z" },
	],
	"agent.changed": [
		{
			type: "agent.changed",
			agentId: "5d2c9e71-0f4a-4b8e-9c63-7a1e2b4f8d05",
			seq: 4,
			at: "2026-11-08T02:15:27.904Z",
		},
	],
	"run.changed": [
		{
			type: "run.changed",
			runId: "8e3f1a2b-7c4d-4e5f-9a6b-1c2d3e4f5a6b",
			seq: 5,
			at: "2026-11-18T09:41:12.207Z",
		},
	],
	"run.part": [
		{
			type: "run.part",
			runId: "8e3f1a2b-7c4d-4e5f-9a6b-1c2d3e4f5a6b",
			part: { kind: "text", text: "Updated README.md" },
			seq: 6,
			at: "2026-11-18T09:41:13.000Z",
		},
		{
			type: "run.part",
			runId: "8e3f1a2b-7c4d-4e5f-9a6b-1c2d3e4f5a6b",
			partId: 1,
			part: { kind: "text", text: "Updated README.md" },
			seq: 9,
			at: "2026-12-16T10:00:02.000Z",
		},
		{
			type: "run.part",
			runId: "8e3f1a2b-7c4d-4e5f-9a6b-1c2d3e4f5a6b",
			partId: 2,
			part: { kind: "text", text: "Reviewed the change" },
			visit: 1,
			seq: 40,
			at: "2026-12-25T10:00:02.000Z",
		},
	],
	"run.handoff": [
		{
			type: "run.handoff",
			runId: "8e3f1a2b-7c4d-4e5f-9a6b-1c2d3e4f5a6b",
			visit: 1,
			from: "review",
			outcome: "changes_requested",
			to: "implement",
			seq: 41,
			at: "2026-12-25T10:00:03.000Z",
		},
	],
	"chat.changed": [
		{
			type: "chat.changed",
			chatId: "4b1d7f90-3e2a-4c11-8d5e-9f0a1b2c3d4e",
			seq: 7,
			at: "2026-12-16T10:00:00.000Z",
		},
	],
	"chat.part": [
		{
			type: "chat.part",
			chatId: "4b1d7f90-3e2a-4c11-8d5e-9f0a1b2c3d4e",
			messageId: "7a2c8e10-5b4d-4f22-9e6f-0a1b2c3d4e5f",
			part: {
				kind: "tool_call",
				callId: "call-1",
				name: "Read",
				input: { cwd: "/tmp" },
			},
			seq: 8,
			at: "2026-12-16T10:00:01.000Z",
		},
	],
	"board.changed": [
		{
			type: "board.changed",
			boardId: "2f6d1c3a-9b7e-4d21-8a54-6c0e9f1b2d37",
			seq: 10,
			at: "2026-12-19T09:30:00.000Z",
		},
	],
	"tasks.synced": [
		{
			type: "tasks.synced",
			projectId: "0b6f2a52-6a1e-4c55-9a2f-3d1c8e7b4a90",
			seq: 11,
			at: "2026-12-19T09:30:01.000Z",
		},
	],
	"task.assigned": [
		{
			type: "task.assigned",
			taskId: "5d0c8a4e-2b7f-4e19-8c3a-9f6e1d2b7c40",
			projectId: "0b6f2a52-6a1e-4c55-9a2f-3d1c8e7b4a90",
			agentId: "7a1e3c9d-4f2b-4a68-b5d0-2c8e6f1a9b30",
			seq: 12,
			at: "2026-12-19T09:30:02.000Z",
		},
		{
			type: "task.assigned",
			taskId: "5d0c8a4e-2b7f-4e19-8c3a-9f6e1d2b7c40",
			projectId: "0b6f2a52-6a1e-4c55-9a2f-3d1c8e7b4a90",
			seq: 13,
			at: "2026-12-19T09:30:03.000Z",
		},
	],
	"permissions.changed": [
		{
			type: "permissions.changed",
			subject: "companion",
			seq: 14,
			at: "2026-12-20T09:30:00.000Z",
		},
		{
			type: "permissions.changed",
			subject: "7a1e3c9d-4f2b-4a68-b5d0-2c8e6f1a9b30",
			seq: 15,
			at: "2026-12-20T09:30:01.000Z",
		},
	],
	"permission.request.changed": [
		{
			type: "permission.request.changed",
			requestId: "3c9e7f1a-5b2d-4e80-9a16-7d4f2c8b0e51",
			chatId: "8e2b4d6f-1a3c-4b79-8d05-6f9a1c3e5b72",
			seq: 16,
			at: "2026-12-20T09:30:02.000Z",
		},
		{
			type: "permission.request.changed",
			requestId: "3c9e7f1a-5b2d-4e80-9a16-7d4f2c8b0e51",
			runId: "4a7c9e1b-3d5f-4a26-b8e0-1c3f5a7d9b24",
			seq: 17,
			at: "2026-12-20T09:30:03.000Z",
		},
	],
	"factory.changed": [
		{
			type: "factory.changed",
			factoryId: "6b1f3d5a-8c2e-4f97-a0b4-3e5c7a9d1f26",
			seq: 18,
			at: "2026-12-23T09:30:00.000Z",
		},
		{ type: "factory.changed", seq: 19, at: "2026-12-23T09:30:01.000Z" },
		{
			type: "factory.changed",
			factoryId: "6b1f3d5a-8c2e-4f97-a0b4-3e5c7a9d1f26",
			on: true,
			seq: 20,
			at: "2026-12-25T09:30:00.000Z",
		},
		{
			type: "factory.changed",
			paused: true,
			seq: 21,
			at: "2026-12-25T09:30:01.000Z",
		},
	],
	"pull_request.changed": [
		{
			type: "pull_request.changed",
			runId: "4a7c9e1b-3d5f-4a26-b8e0-1c3f5a7d9b24",
			seq: 22,
			at: "2026-12-26T09:30:00.000Z",
		},
	],
	"question.changed": [
		{
			type: "question.changed",
			questionId: "9d4b2f6e-1c8a-4e37-b5d0-2a6c8e4f1b93",
			runId: "4a7c9e1b-3d5f-4a26-b8e0-1c3f5a7d9b24",
			seq: 23,
			at: "2026-12-27T09:30:00.000Z",
		},
		{
			type: "question.changed",
			questionId: "9d4b2f6e-1c8a-4e37-b5d0-2a6c8e4f1b93",
			chatId: "8e2b4d6f-1a3c-4b79-8d05-6f9a1c3e5b72",
			seq: 24,
			at: "2026-12-27T09:30:01.000Z",
		},
	],
};

test("every event row ever stored still parses with today's schema", () => {
	for (const rows of Object.values(storedRows)) {
		for (const row of rows) {
			expect(
				StoredEvent.safeParse(row).success,
				`a stored ${JSON.stringify(row)} row must keep parsing`,
			).toBe(true);
		}
	}
});
