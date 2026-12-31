CREATE TABLE `rider_presence` (
  `id` text PRIMARY KEY NOT NULL,
  `name` text NOT NULL,
  `state` text NOT NULL,
  `sequence` integer NOT NULL,
  `updated` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `rider_presence_updated` ON `rider_presence` (`updated`);
