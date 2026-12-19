CREATE TABLE `permission_decisions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`at` text NOT NULL,
	`subject` text NOT NULL,
	`agent_name` text NOT NULL,
	`owner_kind` text NOT NULL,
	`owner_id` text NOT NULL,
	`owner_label` text NOT NULL,
	`call_id` text NOT NULL,
	`tool` text NOT NULL,
	`action` text NOT NULL,
	`outcome` text NOT NULL,
	`by` text NOT NULL,
	`by_type` text NOT NULL,
	`request_id` text,
	`waited_ms` integer
);
--> statement-breakpoint
CREATE INDEX `permission_decisions_subject` ON `permission_decisions` (`subject`);--> statement-breakpoint
CREATE INDEX `permission_decisions_owner` ON `permission_decisions` (`owner_kind`,`owner_id`);--> statement-breakpoint
CREATE TABLE `permission_levels` (
	`subject` text NOT NULL,
	`key` text NOT NULL,
	`level` text NOT NULL,
	PRIMARY KEY(`subject`, `key`)
);
--> statement-breakpoint
CREATE TABLE `permission_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`subject` text NOT NULL,
	`agent_name` text NOT NULL,
	`owner_kind` text NOT NULL,
	`owner_id` text NOT NULL,
	`owner_label` text NOT NULL,
	`project_id` text,
	`call_id` text NOT NULL,
	`tool` text NOT NULL,
	`input` text NOT NULL,
	`action` text NOT NULL,
	`risky` integer NOT NULL,
	`rule_id` text,
	`state` text NOT NULL,
	`state_kind` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `permission_requests_owner` ON `permission_requests` (`owner_kind`,`owner_id`);--> statement-breakpoint
CREATE INDEX `permission_requests_waiting` ON `permission_requests` (`state_kind`) WHERE state_kind = 'waiting';--> statement-breakpoint
CREATE TABLE `permission_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`subject` text NOT NULL,
	`effect` text NOT NULL,
	`kind` text NOT NULL,
	`pattern` text NOT NULL,
	`scope` text NOT NULL,
	`created_at` text NOT NULL,
	`request_id` text
);
--> statement-breakpoint
CREATE INDEX `permission_rules_subject` ON `permission_rules` (`subject`);--> statement-breakpoint
ALTER TABLE `runs` ADD `claude_session_id` text;--> statement-breakpoint
ALTER TABLE `runs` ADD `waiting_since` text;