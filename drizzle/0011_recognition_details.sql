ALTER TABLE `food_photos` ADD `purpose` text DEFAULT 'journal' NOT NULL;--> statement-breakpoint
ALTER TABLE `food_photos` ADD `supplements` text;--> statement-breakpoint
ALTER TABLE `food_photos` ADD `reprocess` integer DEFAULT 0 NOT NULL;