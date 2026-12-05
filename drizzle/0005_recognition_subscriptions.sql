CREATE TABLE `recognition_subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`url` text NOT NULL,
	`secret` text NOT NULL,
	`previous_secret` text,
	`rotation_until` integer,
	`verified_at` integer NOT NULL,
	`expires_at` integer NOT NULL
);
