CREATE TABLE `factories` (
	`id` text PRIMARY KEY NOT NULL,
	`board_id` text NOT NULL,
	`on` integer NOT NULL,
	`run_limit` integer NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`board_id`) REFERENCES `boards`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `factories_board` ON `factories` (`board_id`);--> statement-breakpoint
CREATE TABLE `factory_retries` (
	`run_id` text PRIMARY KEY NOT NULL,
	`at` text NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `factory_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`run_limit` integer NOT NULL,
	CONSTRAINT "factory_settings_one_row" CHECK("factory_settings"."id" = 1)
);
--> statement-breakpoint
ALTER TABLE `runs` ADD `task_id` text;--> statement-breakpoint
ALTER TABLE `runs` ADD `factory_id` text;--> statement-breakpoint
CREATE INDEX `runs_task` ON `runs` (`task_id`) WHERE task_id is not null;