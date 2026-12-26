import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import type { APIRequestContext } from "@playwright/test";
import type { ChatId } from "../apps/server/src/api.ts";
import { stubChatGateFile } from "../apps/server/src/modules/runs/stub.ts";
import { expect, test } from "./fixtures.ts";

async function waitingCount(request: APIRequestContext): Promise<number> {
	const response = await request.get("/api/questions?waiting=true");
	return (await response.json()).questions.length;
}

test("the Inbox lists a question nobody is watching, shows the agent's words as text, sends the answer, and cancels the next", async ({
	page,
	request,
	honeypot,
}) => {
	const first = {
		question: "Name the events <b>now</b>?",
		context: "Every dashboard shows the names.",
		options: [
			{
				label: "object.action",
				description: "Same as the server's events.",
				recommended: true,
			},
			{ label: "ui_ prefix" },
		],
		allow_text: true,
	};
	const second = { question: "Which pages first?" };
	const created = await request.post("/api/chats", {
		data: {
			message: [
				"name the events",
				`tool ask_owner ${JSON.stringify(first)}`,
				`tool ask_owner ${JSON.stringify(second)}`,
			].join("\n"),
		},
	});
	expect(created.status()).toBe(201);
	const chatId = (await created.json()).chat.id as ChatId;
	await expect.poll(() => waitingCount(request)).toBe(1);

	await page.goto("/inbox");
	await expect(
		page
			.getByRole("navigation", { name: "Sections" })
			.getByLabel("1 waiting for you"),
	).toBeVisible();
	const list = page.getByRole("list", { name: "Waiting questions" });
	await expect(list.getByRole("listitem")).toHaveCount(1);
	const card = list.getByRole("region", { name: "Question from Companion" });
	await expect(
		card.getByRole("heading", { name: "Name the events <b>now</b>?" }),
	).toBeVisible();
	await expect(card.locator("b")).toHaveCount(0);
	await expect(card).toContainText("Every dashboard shows the names.");
	await expect(card).toContainText("Recommended");
	await expect(
		card.getByRole("link", { name: "Chat: name the events" }),
	).toHaveAttribute("href", `/chat/${chatId}`);

	await card.getByRole("radio", { name: /ui_ prefix/ }).check();
	await card
		.getByLabel("Add to your answer, or answer in your own words")
		.fill("Past tense, please.");
	await card.getByRole("button", { name: "Send answer" }).click();

	await expect
		.poll(async () => {
			const response = await request.get("/api/questions?waiting=true");
			return (await response.json()).questions[0]?.text;
		})
		.toBe("Which pages first?");
	const next = list.getByRole("region", { name: "Question from Companion" });
	await expect(next).toContainText("Which pages first?");
	await expect(next.getByRole("radio")).toHaveCount(0);
	await next.getByRole("button", { name: "Cancel question" }).click();
	await expect(page.getByText("Nothing is waiting for you.")).toBeVisible();

	const gate = stubChatGateFile(honeypot.gateDir, chatId);
	await expect.poll(() => existsSync(gate)).toBe(true);
	await rm(gate);
	await expect
		.poll(async () => {
			const response = await request.get(`/api/chats/${chatId}`);
			return (await response.json()).chat.status;
		})
		.toBe("idle");
	const chat = await (await request.get(`/api/chats/${chatId}`)).json();
	const results: string[] = chat.messages.flatMap(
		(message: { parts: { kind: string; output?: string }[] }) =>
			message.parts.flatMap((part) =>
				part.kind === "tool_result" ? [part.output ?? ""] : [],
			),
	);
	expect(results).toContain(
		"The owner answered your question.\nThey chose: ui_ prefix\nThey wrote: Past tense, please.",
	);
	expect(
		results.some((output) =>
			output.startsWith("The owner cancelled this question"),
		),
	).toBe(true);
	expect(
		results.join("\n"),
		"the agent's words are not sent back",
	).not.toContain("<b>now</b>");
});
