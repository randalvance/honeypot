CREATE TABLE `questions` (
	`id` text PRIMARY KEY NOT NULL,
	`agent_name` text NOT NULL,
	`owner_kind` text NOT NULL,
	`owner_id` text NOT NULL,
	`owner_label` text NOT NULL,
	`project_id` text,
	`call_id` text NOT NULL,
	`input` text NOT NULL,
	`text` text NOT NULL,
	`context` text,
	`options` text NOT NULL,
	`allow_text` integer NOT NULL,
	`state` text NOT NULL,
	`state_kind` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `questions_owner` ON `questions` (`owner_kind`,`owner_id`);--> statement-breakpoint
CREATE INDEX `questions_waiting` ON `questions` (`state_kind`) WHERE state_kind = 'waiting';