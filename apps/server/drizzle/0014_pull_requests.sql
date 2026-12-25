CREATE TABLE `pull_requests` (
	`run_id` text PRIMARY KEY NOT NULL,
	`state` text NOT NULL,
	`step` text,
	`message` text,
	`number` integer,
	`url` text,
	`at` text NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "pull_request_state_columns" CHECK((state = 'held' and step is null and message is null and number is null and url is null)
			or (state = 'failed' and step in ('push', 'open') and message is not null and number is null and url is null)
			or (state in ('open', 'closed', 'merged') and step is null and message is null and number is not null and url is not null))
);
--> statement-breakpoint
-- A factory run that finished before Honeypot opened pull requests waits for a person to ask for one.
INSERT INTO `pull_requests` (`run_id`, `state`, `at`)
SELECT `id`, 'held', `ended_at` FROM `runs`
WHERE `task_id` IS NOT NULL AND `state` = 'succeeded';
