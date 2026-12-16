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
	"minion.changed": [
		{
			type: "minion.changed",
			minionId: "5d2c9e71-0f4a-4b8e-9c63-7a1e2b4f8d05",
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
