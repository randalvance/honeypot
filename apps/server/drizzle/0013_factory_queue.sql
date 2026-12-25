CREATE TABLE `factory_queue_ranks` (
	`task_id` text PRIMARY KEY NOT NULL,
	`assigned_seq` integer NOT NULL,
	`rank` real NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `factory_take_outs` (
	`run_id` text PRIMARY KEY NOT NULL,
	`at` text NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `factory_settings` ADD `paused` integer DEFAULT false NOT NULL;