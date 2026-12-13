import { useCallback } from "react";

import { useStore } from "@/data/store";
import type { InboxItem, InboxSource } from "@/data/types";
import { href } from "@/lib/router";

export interface SourceInfo {
	/** Short name for a chip: "PAW-88 · Restore orders index". */
	short: string;
	/** What kind of place it is, for the "Open …" link. */
	noun: "thread" | "card" | "factory" | "server";
	/** Where to go to see it. Undefined once the source is gone. */
	href?: string;
}

/** Describes where an Inbox item came from, looking the source up in the store. */
export function useSourceInfo() {
	const { threads, factories, mcpServers } = useStore();
	return useCallback(
		(source: InboxSource, fallback?: string): SourceInfo => {
			switch (source.type) {
				case "thread": {
					const t = threads.find((x) => x.id === source.threadId);
					return {
						noun: "thread",
						short: t?.title ?? fallback ?? "Deleted thread",
						href: t && href({ name: "thread", id: t.id }),
					};
				}
				case "card": {
					const f = factories.items.find((x) => x.id === source.factoryId);
					const c = f?.cards.find((x) => x.id === source.cardId);
					return {
						noun: "card",
						short: c
							? [c.ticket, c.title].filter(Boolean).join(" · ")
							: (fallback ?? "A card that has left the board"),
						href:
							f && c
								? href({ name: "factories", id: f.id, cardId: c.id })
								: undefined,
					};
				}
				case "factory": {
					const f = factories.items.find((x) => x.id === source.factoryId);
					return {
						noun: "factory",
						short: f ? `${f.name} factory` : (fallback ?? "Deleted factory"),
						href: f && href({ name: "factories", id: f.id }),
					};
				}
				case "mcp": {
					const m = mcpServers.items.find((x) => x.id === source.mcpServerId);
					return {
						noun: "server",
						short: m ? `${m.name} MCP server` : (fallback ?? "Removed server"),
						href: m && href({ name: "mcp", id: m.id }),
					};
				}
			}
		},
		[threads, factories.items, mcpServers.items],
	);
}

/** "Orders API · PAW-88 · Restore orders index": the line under a row's title. */
export function useSourceLine() {
	const { workspaces } = useStore();
	const describe = useSourceInfo();
	return useCallback(
		(item: InboxItem) => {
			const ws = workspaces.items.find((w) => w.id === item.workspaceId);
			return [ws?.name, describe(item.source, item.sourceLabel).short]
				.filter(Boolean)
				.join(" · ");
		},
		[workspaces.items, describe],
	);
}
