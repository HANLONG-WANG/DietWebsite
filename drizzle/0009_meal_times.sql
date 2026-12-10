ALTER TABLE `food_photos` ADD `meal_time` text;--> statement-breakpoint
ALTER TABLE `food_photos` ADD `time_source` text;--> statement-breakpoint
ALTER TABLE `food_photos` ADD `meal_group` text;
--> statement-breakpoint
UPDATE food_photos SET meal_time=strftime('%H:%M', created_at, '+9 hours'),
  time_source='upload', meal_group=id WHERE meal_time IS NULL;
--> statement-breakpoint
UPDATE days SET data=json_set(data,'$.entries',json((
  SELECT json_group_array(json(CASE WHEN p.id IS NULL OR json_type(e.value,'$.mealTime') IS NOT NULL
    THEN e.value ELSE json_set(e.value,'$.mealTime',json_object('time',p.meal_time,'source','upload'),'$.mealGroup',p.id) END))
  FROM json_each(days.data,'$.entries') e LEFT JOIN food_photos p
    ON p.id=substr(e.value->>'$.id',7,36) AND (e.value->>'$.id') LIKE 'photo-%' AND p.day=days.date
))) WHERE EXISTS (SELECT 1 FROM json_each(days.data,'$.entries') e JOIN food_photos p
  ON p.id=substr(e.value->>'$.id',7,36) AND (e.value->>'$.id') LIKE 'photo-%' AND p.day=days.date
  WHERE json_type(e.value,'$.mealTime') IS NULL);
