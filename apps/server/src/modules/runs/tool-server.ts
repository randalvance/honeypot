import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import type { McpHttpServerConfig } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { type AgentToolSet, toolServerName } from "./runtime.ts";

export interface ToolServer {
	readonly config: McpHttpServerConfig;
	close(): void;
}

const JsonRpcRequest = z.object({
	jsonrpc: z.literal("2.0"),
	id: z.union([z.string(), z.number()]).optional(),
	method: z.string(),
	params: z.record(z.string(), z.unknown()).optional(),
});

/**
 * Serves one session's Honeypot tools as an MCP server over HTTP on loopback, for Claude Code to connect to at boot.
 * The sandbox closes the network to the agent's commands, loopback included, so only Claude Code reaches it,
 * and the token keeps out every other process on the machine.
 */
export async function serveTools(set: AgentToolSet): Promise<ToolServer> {
	const token = randomBytes(32).toString("hex");
	const tools = set.tools.map((entry) => ({
		name: entry.name,
		description: entry.description,
		inputSchema: z.toJSONSchema(z.object(entry.input)),
	}));

	const answer = async (
		method: string,
		params: Record<string, unknown>,
	): Promise<unknown> => {
		switch (method) {
			case "initialize":
				return {
					protocolVersion: params.protocolVersion,
					capabilities: { tools: {} },
					serverInfo: { name: toolServerName, version: "1" },
					instructions: set.instructions,
				};
			case "ping":
				return {};
			case "tools/list":
				return { tools };
			case "tools/call": {
				const entry = set.tools.find((tool) => tool.name === params.name);
				if (entry === undefined) {
					return {
						content: [{ type: "text", text: `no tool ${String(params.name)}` }],
						isError: true,
					};
				}
				const result = await entry.call(params.arguments ?? {});
				return {
					content: [{ type: "text", text: result.output }],
					isError: result.isError,
				};
			}
			default:
				return undefined;
		}
	};

	const server = createServer(async (request, response) => {
		if (request.headers.authorization !== `Bearer ${token}`) {
			response.writeHead(401).end();
			return;
		}
		// Honeypot sends nothing unasked, so there is no stream to open with GET.
		if (request.method !== "POST") {
			response.writeHead(405, { allow: "POST" }).end();
			return;
		}
		const parsed = JsonRpcRequest.safeParse(await readJson(request));
		if (!parsed.success) {
			response.writeHead(400).end();
			return;
		}
		const { id, method, params } = parsed.data;
		if (id === undefined) {
			response.writeHead(202).end();
			return;
		}
		const result = await answer(method, params ?? {});
		response.writeHead(200, { "content-type": "application/json" }).end(
			JSON.stringify(
				result === undefined
					? {
							jsonrpc: "2.0",
							id,
							error: { code: -32601, message: `no method ${method}` },
						}
					: { jsonrpc: "2.0", id, result },
			),
		);
	});
	await new Promise<void>((resolve, reject) => {
		server.once("error", reject);
		server.listen(0, "127.0.0.1", resolve);
	});
	const { port } = server.address() as AddressInfo;
	return {
		config: {
			type: "http",
			url: `http://127.0.0.1:${port}/mcp`,
			headers: { authorization: `Bearer ${token}` },
			alwaysLoad: true,
		},
		close() {
			server.close();
			server.closeAllConnections();
		},
	};
}

async function readJson(request: IncomingMessage): Promise<unknown> {
	let body = "";
	for await (const chunk of request) body += chunk;
	try {
		return JSON.parse(body);
	} catch {
		return undefined;
	}
}
