CREATE TABLE `food_photos` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`day` text NOT NULL,
	`meal` text NOT NULL,
	`images` text NOT NULL,
	`created_at` text NOT NULL,
	`completed_at` text
);
