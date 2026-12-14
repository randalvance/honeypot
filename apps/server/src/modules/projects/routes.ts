import { Hono } from "hono";
import { z } from "zod";
import { jsonBodyLimit, validate } from "../../http.ts";
import {
	ContextId,
	ContextInput,
	NewProject,
	ProjectId,
	ProjectPatch,
	RepoKey,
	RepoSource,
} from "./model.ts";
import type { Projects } from "./store.ts";

const ProjectParam = z.object({ projectId: ProjectId });
/** `key` is the repo's key, URL-encoded so a path's slashes stay in one segment. */
const RepoParam = z.object({ projectId: ProjectId, key: RepoKey });
const ContextParam = z.object({ projectId: ProjectId, contextId: ContextId });

const AttachRepo = z.object({ repo: RepoSource });
const InspectQuery = z.object({ source: RepoSource });

export function projectsRoute(projects: Projects) {
	return new Hono()
		.get("/", (c) => c.json({ projects: projects.list() }, 200))
		.post("/", jsonBodyLimit, validate("json", NewProject), async (c) =>
			c.json({ project: await projects.create(c.req.valid("json")) }, 201),
		)
		.get("/:projectId", validate("param", ProjectParam), (c) =>
			c.json({ project: projects.get(c.req.valid("param").projectId) }, 200),
		)
		.patch(
			"/:projectId",
			validate("param", ProjectParam),
			jsonBodyLimit,
			validate("json", ProjectPatch),
			(c) => {
				const { projectId } = c.req.valid("param");
				const { name } = c.req.valid("json");
				return c.json({ project: projects.rename(projectId, name) }, 200);
			},
		)
		.post(
			"/:projectId/repos",
			validate("param", ProjectParam),
			jsonBodyLimit,
			validate("json", AttachRepo),
			async (c) => {
				const { projectId } = c.req.valid("param");
				const { repo } = c.req.valid("json");
				return c.json(
					{ repo: await projects.attachRepo(projectId, repo) },
					200,
				);
			},
		)
		.delete("/:projectId/repos/:key", validate("param", RepoParam), (c) => {
			const { projectId, key } = c.req.valid("param");
			projects.detachRepo(projectId, key);
			return c.body(null, 204);
		})
		.post(
			"/:projectId/context",
			validate("param", ProjectParam),
			jsonBodyLimit,
			validate("json", ContextInput),
			(c) => {
				const { projectId } = c.req.valid("param");
				const entry = projects.addContext(projectId, c.req.valid("json"));
				return c.json({ entry }, 201);
			},
		)
		.put(
			"/:projectId/context/:contextId",
			validate("param", ContextParam),
			jsonBodyLimit,
			validate("json", ContextInput),
			(c) => {
				const { projectId, contextId } = c.req.valid("param");
				const entry = projects.editContext(
					projectId,
					contextId,
					c.req.valid("json"),
				);
				return c.json({ entry }, 200);
			},
		);
}

export function repoSourcesRoute(projects: Projects) {
	return new Hono().get("/", validate("query", InspectQuery), async (c) => {
		const { source } = c.req.valid("query");
		return c.json({ inspection: await projects.inspect(source) }, 200);
	});
}
