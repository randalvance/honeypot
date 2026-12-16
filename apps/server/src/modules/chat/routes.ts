import { Hono } from "hono";
import { z } from "zod";
import { jsonBodyLimit, validate } from "../../http.ts";
import { ChatId, NewChat, SendChatMessage } from "./model.ts";
import type { Chats } from "./store.ts";

const ChatParam = z.object({ chatId: ChatId });

export function chatsRoute(chats: Chats) {
	return new Hono()
		.get("/", (c) => c.json({ chats: chats.list() }, 200))
		.post("/", jsonBodyLimit, validate("json", NewChat), (c) =>
			c.json(chats.create(c.req.valid("json")), 201),
		)
		.get("/:chatId", validate("param", ChatParam), (c) =>
			c.json(chats.get(c.req.valid("param").chatId), 200),
		)
		.post(
			"/:chatId/messages",
			validate("param", ChatParam),
			jsonBodyLimit,
			validate("json", SendChatMessage),
			(c) =>
				c.json(
					chats.send(c.req.valid("param").chatId, c.req.valid("json")),
					201,
				),
		)
		.post("/:chatId/stop", validate("param", ChatParam), (c) =>
			c.json({ chat: chats.stop(c.req.valid("param").chatId) }, 200),
		)
		.delete("/:chatId", validate("param", ChatParam), (c) => {
			chats.remove(c.req.valid("param").chatId);
			return c.body(null, 204);
		});
}
