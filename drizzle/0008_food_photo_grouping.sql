ALTER TABLE `food_photos` ADD `grouping` text DEFAULT 'food' NOT NULL;
--> statement-breakpoint
UPDATE food_photos SET grouping = 'legacy' WHERE note IS NULL;
