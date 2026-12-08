CREATE TABLE `daily_reviews` (
	`id` text PRIMARY KEY NOT NULL,
	`day` text NOT NULL,
	`data` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `daily_reviews_day` ON `daily_reviews` (`day`);--> statement-breakpoint
CREATE TABLE `days` (
	`date` text PRIMARY KEY NOT NULL,
	`data` text NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `weekly_reviews` (
	`id` text PRIMARY KEY NOT NULL,
	`week` text NOT NULL,
	`data` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `weekly_reviews_week` ON `weekly_reviews` (`week`);--> statement-breakpoint
CREATE TABLE `weights` (
	`date` text PRIMARY KEY NOT NULL,
	`id` text NOT NULL,
	`kg` real NOT NULL,
	`note` text NOT NULL
);
