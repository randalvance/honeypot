import { Hono } from "hono";
import { z } from "zod";
import { validate } from "../../http.ts";
import { RunId } from "../runs/model.ts";
import type { PullRequests } from "./store.ts";

const RunParam = z.object({ runId: RunId });

export function pullRequestsRoute(pullRequests: PullRequests) {
	return new Hono().post("/:runId/open", validate("param", RunParam), (c) =>
		c.json({ pullRequest: pullRequests.open(c.req.valid("param").runId) }, 200),
	);
}
