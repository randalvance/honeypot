import { Hono } from "hono";
import type { ApplyGlobalResponse } from "hono/client";
import type { Database } from "./db.ts";
import { eventsRoute } from "./events-route.ts";
import {
	ApiError,
	type ApiErrorBody,
	errorStatus,
	internalError,
	notFound,
} from "./http.ts";
import {
	agentsRoute,
	companionRoute,
	skillsRoute,
} from "./modules/agents/routes.ts";
import type { SkillsLibrary } from "./modules/agents/skills.ts";
import type { Agents } from "./modules/agents/store.ts";
import { boardsRoute, tasksRoute } from "./modules/boards/routes.ts";
import type { Boards } from "./modules/boards/store.ts";
import { chatsRoute } from "./modules/chat/routes.ts";
import type { Chats } from "./modules/chat/store.ts";
import { factoriesRoute } from "./modules/factories/routes.ts";
import type { Factories } from "./modules/factories/store.ts";
import { permissionsRoute } from "./modules/permissions/routes.ts";
import type { PermissionsStore } from "./modules/permissions/store.ts";
import { projectsRoute, repoSourcesRoute } from "./modules/projects/routes.ts";
import type { Projects } from "./modules/projects/store.ts";
import { pullRequestsRoute } from "./modules/pull-requests/routes.ts";
import type { PullRequests } from "./modules/pull-requests/store.ts";
import { questionsRoute } from "./modules/questions/routes.ts";
import type { QuestionsStore } from "./modules/questions/store.ts";
import { runsRoute } from "./modules/runs/routes.ts";
import type { Runs } from "./modules/runs/store.ts";
import { workflowsRoute } from "./modules/workflows/routes.ts";
import type { Workflows } from "./modules/workflows/store.ts";

export function createApp(
	db: Database,
	projects: Projects,
	agents: Agents,
	library: SkillsLibrary,
	runs: Runs,
	chats: Chats,
	boards: Boards,
	permissions: PermissionsStore,
	questions: QuestionsStore,
	factories: Factories,
	pullRequests: PullRequests,
	workflows: Workflows,
) {
	const app = new Hono().basePath("/api");
	app.notFound((c) => c.json(notFound("route"), errorStatus.not_found));
	app.onError((error, c) => {
		if (error instanceof ApiError) return c.json(error.body, error.status);
		console.error(error);
		return c.json(internalError, errorStatus.internal);
	});
	// One chain: Hono accumulates route types along it, and AppType is the web client's contract.
	return app
		.get("/health", (c) => c.json({ ok: true as const }, 200))
		.route("/events", eventsRoute(db))
		.route("/projects", projectsRoute(projects))
		.route("/repo-sources", repoSourcesRoute(projects))
		.route("/companion", companionRoute(agents))
		.route("/agents", agentsRoute(agents, permissions, runs))
		.route("/skills", skillsRoute(library))
		.route("/runs", runsRoute(runs))
		.route("/chats", chatsRoute(chats))
		.route("/boards", boardsRoute(boards))
		.route("/tasks", tasksRoute(boards))
		.route("/permissions", permissionsRoute(permissions))
		.route("/questions", questionsRoute(questions))
		.route("/factories", factoriesRoute(factories))
		.route("/pull-requests", pullRequestsRoute(pullRequests))
		.route("/workflows", workflowsRoute(workflows));
}

type ErrorResponses = {
	[S in (typeof errorStatus)[keyof typeof errorStatus]]: {
		json: ApiErrorBody;
	};
};

export type AppType = ApplyGlobalResponse<
	ReturnType<typeof createApp>,
	ErrorResponses
>;
