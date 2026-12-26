import type { StreamStatus } from "@honeypot/server/events";
import { Badge, Button } from "@primepaw/ui";
import { useQuery } from "@tanstack/react-query";
import { NavLink, Outlet } from "react-router";
import { permissionQueries, questionQueries } from "@/lib/queries";
import { useStreamStatus } from "@/lib/server-events";
import { sections } from "@/sections";

const statusLabel: Record<StreamStatus, string> = {
	connecting: "Connecting",
	live: "Live",
	reconnecting: "Reconnecting",
};

export function Shell() {
	const status = useStreamStatus();
	const requests = useQuery(permissionQueries.waiting()).data?.length ?? 0;
	const questions = useQuery(questionQueries.waiting()).data?.length ?? 0;
	const waiting = requests + questions;
	return (
		<div className="flex min-h-svh">
			<aside className="flex w-56 flex-col gap-4 border-r p-3">
				<div className="px-2.5 pt-1 font-heading font-semibold">Honeypot</div>
				<nav aria-label="Sections" className="flex flex-col gap-1">
					{sections.map(({ path, label }) => (
						<Button
							key={path}
							asChild
							variant="ghost"
							className="justify-start aria-[current=page]:bg-muted"
						>
							<NavLink to={path}>
								{label}
								{path === "inbox" && waiting > 0 && (
									<Badge
										className="ml-auto"
										aria-label={`${waiting} waiting for you`}
									>
										{waiting}
									</Badge>
								)}
							</NavLink>
						</Button>
					))}
				</nav>
			</aside>
			<div className="flex min-w-0 flex-1 flex-col">
				<header className="flex h-12 items-center justify-end border-b px-6">
					<Badge
						role="status"
						aria-label="Event stream"
						variant={status === "live" ? "default" : "secondary"}
					>
						{statusLabel[status]}
					</Badge>
				</header>
				<main className="flex-1 p-6">
					<Outlet />
				</main>
			</div>
		</div>
	);
}
