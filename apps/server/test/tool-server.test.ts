import { expect, onTestFinished, test } from "vitest";
import { z } from "zod";
import { agentTool } from "../src/modules/runs/runtime.ts";
import { serveTools } from "../src/modules/runs/tool-server.ts";

async function served() {
	const calls: unknown[] = [];
	const server = await serveTools({
		instructions: "Report when you finish.",
		tools: [
			agentTool({
				name: "report_outcome",
				description: "Reports how the work ended.",
				input: { outcome: z.enum(["done", "failed"]), note: z.string() },
				run: (input) => {
					calls.push(input);
					return { output: "Recorded.", isError: false };
				},
			}),
		],
	});
	onTestFinished(() => server.close());
	const { url, headers = {} } = server.config;
	const rpc = async (
		method: string,
		params: object,
		auth: Record<string, string> = headers,
	) => {
		const response = await fetch(url, {
			method: "POST",
			headers: { "content-type": "application/json", ...auth },
			body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
		});
		return {
			status: response.status,
			body:
				response.status === 200
					? ((await response.json()) as { result: Record<string, unknown> })
					: undefined,
		};
	};
	return { server, calls, rpc };
}

test("Claude Code lists a session's tools and calls them, and the answer is the tool's result", async () => {
	const { server, calls, rpc } = await served();
	expect(server.config).toMatchObject({ type: "http", alwaysLoad: true });
	expect(new URL(server.config.url).hostname).toBe("127.0.0.1");

	const init = await rpc("initialize", { protocolVersion: "2025-06-18" });
	expect(init.body?.result).toMatchObject({
		protocolVersion: "2025-06-18",
		serverInfo: { name: "honeypot" },
		instructions: "Report when you finish.",
	});
	const listed = await rpc("tools/list", {});
	expect(listed.body?.result.tools).toMatchObject([
		{
			name: "report_outcome",
			inputSchema: {
				properties: { outcome: { enum: ["done", "failed"] } },
				required: ["outcome", "note"],
			},
		},
	]);

	const called = await rpc("tools/call", {
		name: "report_outcome",
		arguments: { outcome: "done", note: "All green." },
	});
	expect(called.body?.result).toEqual({
		content: [{ type: "text", text: "Recorded." }],
		isError: false,
	});
	expect(calls).toEqual([{ outcome: "done", note: "All green." }]);

	const refused = await rpc("tools/call", {
		name: "report_outcome",
		arguments: { outcome: "approved", note: "" },
	});
	expect(refused.body?.result.isError, "the tool's own check runs").toBe(true);
	expect(calls).toHaveLength(1);
});

test("a request without the session's token is refused and calls nothing", async () => {
	const { calls, rpc } = await served();
	const call = {
		name: "report_outcome",
		arguments: { outcome: "done", note: "Faked." },
	};
	expect((await rpc("tools/call", call, {})).status).toBe(401);
	expect(
		(await rpc("tools/call", call, { authorization: "Bearer guess" })).status,
	).toBe(401);
	expect(calls).toEqual([]);
});
