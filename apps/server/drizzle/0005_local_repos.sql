PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_project_repos` (
	`project_id` text NOT NULL,
	`kind` text NOT NULL,
	`key` text NOT NULL,
	`default_branch` text NOT NULL,
	PRIMARY KEY(`project_id`, `key`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "project_repo_kind_key" CHECK((kind = 'github' and substr(key, 1, 1) <> '/') or (kind = 'local' and substr(key, 1, 1) = '/'))
);
--> statement-breakpoint
INSERT INTO `__new_project_repos`("project_id", "kind", "key", "default_branch") SELECT "project_id", 'github', "owner" || '/' || "name", "default_branch" FROM `project_repos`;--> statement-breakpoint
DROP TABLE `project_repos`;--> statement-breakpoint
ALTER TABLE `__new_project_repos` RENAME TO `project_repos`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE TABLE `__new_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`repo_kind` text NOT NULL,
	`repo_key` text NOT NULL,
	`repo_default_branch` text NOT NULL,
	`minion_id` text NOT NULL,
	`minion_name` text NOT NULL,
	`brief` text NOT NULL,
	`state` text NOT NULL,
	`head` text,
	`reason` text,
	`message` text,
	`started_at` text NOT NULL,
	`ended_at` text,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "run_state_columns" CHECK((state = 'running' and ended_at is null and head is null and reason is null and message is null)
			or (state = 'succeeded' and ended_at is not null and head is not null and reason is null and message is null)
			or (state = 'failed' and ended_at is not null and head is null and reason is not null and message is not null)),
	CONSTRAINT "run_repo_kind_key" CHECK((repo_kind = 'github' and substr(repo_key, 1, 1) <> '/') or (repo_kind = 'local' and substr(repo_key, 1, 1) = '/'))
);
--> statement-breakpoint
INSERT INTO `__new_runs`("id", "project_id", "repo_kind", "repo_key", "repo_default_branch", "minion_id", "minion_name", "brief", "state", "head", "reason", "message", "started_at", "ended_at") SELECT "id", "project_id", 'github', "repo_owner" || '/' || "repo_name", "repo_default_branch", "minion_id", "minion_name", "brief", "state", "head", "reason", "message", "started_at", "ended_at" FROM `runs`;--> statement-breakpoint
DROP TABLE `runs`;--> statement-breakpoint
ALTER TABLE `__new_runs` RENAME TO `runs`;--> statement-breakpoint
CREATE INDEX `runs_running` ON `runs` (`state`) WHERE state = 'running';