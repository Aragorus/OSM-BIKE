CREATE TABLE `saved_routes` (
  `id` text PRIMARY KEY NOT NULL,
  `title` text NOT NULL,
  `author` text NOT NULL,
  `owner` text NOT NULL,
  `location` text NOT NULL,
  `created` integer NOT NULL,
  `duration` integer NOT NULL,
  `distance` real NOT NULL,
  `gain` real NOT NULL,
  `sample_count` integer NOT NULL,
  `points` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `saved_routes_location_created` ON `saved_routes` (`location`, `created`);
--> statement-breakpoint
CREATE INDEX `saved_routes_owner_created` ON `saved_routes` (`owner`, `created`);
