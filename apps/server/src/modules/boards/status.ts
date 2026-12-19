import {
	type IssueState,
	type StatusLabels,
	type TaskStatus,
	taskStatuses,
} from "./model.ts";

const furthestFirst = [...taskStatuses].reverse();

/**
 * The one place that says which column an issue is in on a board.
 * A closed issue is in `done` whatever its labels. Any other issue takes the furthest status that one of its
 * labels names on the board, and `backlog` when none does. A missing issue is read by the labels it last had.
 */
export function columnOf(
	task: {
		readonly issue: { readonly state: IssueState };
		readonly labels: readonly string[];
	},
	statusLabels: StatusLabels,
): { status: TaskStatus; statusLabels: string[] } {
	const named = (status: TaskStatus) => {
		const names = new Set(statusLabels[status].map((l) => l.toLowerCase()));
		return task.labels.filter((label) => names.has(label.toLowerCase()));
	};
	if (task.issue.state === "closed") {
		return { status: "done", statusLabels: named("done") };
	}
	for (const status of furthestFirst) {
		const labels = named(status);
		if (labels.length > 0) return { status, statusLabels: labels };
	}
	return { status: "backlog", statusLabels: [] };
}
