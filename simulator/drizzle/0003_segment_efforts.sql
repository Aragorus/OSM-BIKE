CREATE TABLE `segment_efforts` (
 `id` text PRIMARY KEY NOT NULL,
 `segment_id` text NOT NULL,
 `owner` text NOT NULL,
 `player` text NOT NULL,
 `rider_weight` real NOT NULL,
 `duration` real NOT NULL,
 `speed` real NOT NULL,
 `average_gradient` real NOT NULL,
 `average_power` real,
 `average_heart_rate` real,
 `created` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `segment_efforts_segment_time` ON `segment_efforts` (`segment_id`,`duration`,`created`);
--> statement-breakpoint
CREATE INDEX `segment_efforts_owner_created` ON `segment_efforts` (`owner`,`created`);
