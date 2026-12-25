CREATE TABLE `factory_step_agents` (
	`factory_id` text NOT NULL,
	`step_id` text NOT NULL,
	`agent_id` text NOT NULL,
	PRIMARY KEY(`factory_id`, `step_id`),
	FOREIGN KEY (`factory_id`) REFERENCES `factories`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`agent_id`) REFERENCES `agents`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `run_steps` (
	`run_id` text NOT NULL,
	`visit` integer NOT NULL,
	`step_id` text NOT NULL,
	`agent_id` text NOT NULL,
	`agent_name` text NOT NULL,
	`base` text,
	`started_at` text NOT NULL,
	`outcome` text,
	`note` text,
	`handoff_to` text,
	`head` text,
	`ended_at` text,
	PRIMARY KEY(`run_id`, `visit`),
	FOREIGN KEY (`run_id`) REFERENCES `runs`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "run_step_handoff_columns" CHECK((handoff_to is null and head is null and ended_at is null)
			or (handoff_to is not null and head is not null and ended_at is not null and outcome is not null and note is not null)),
	CONSTRAINT "run_step_report_columns" CHECK((outcome is null) = (note is null))
);
--> statement-breakpoint
CREATE TABLE `workflows` (
	`id` text PRIMARY KEY NOT NULL,
	`definition` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `factories` ADD `fix_rounds` integer DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE `run_parts` ADD `visit` integer;--> statement-breakpoint
ALTER TABLE `runs` ADD `workflow_id` text;--> statement-breakpoint
ALTER TABLE `runs` ADD `resumed_from` text;