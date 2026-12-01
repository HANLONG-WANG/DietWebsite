CREATE TABLE `photo_batches` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`job_id` text NOT NULL,
	`kind` text NOT NULL,
	`count` integer NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ride_text_chunks` (
	`id` text PRIMARY KEY NOT NULL,
	`body` text NOT NULL
);
