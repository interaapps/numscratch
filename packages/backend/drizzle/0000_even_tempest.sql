CREATE TABLE `documents` (
	`owner_id` varchar(128) NOT NULL,
	`id` varchar(64) NOT NULL,
	`title` varchar(255) NOT NULL,
	`content` longtext NOT NULL,
	`created_at` bigint unsigned NOT NULL,
	`updated_at` bigint unsigned NOT NULL,
	`revision` varchar(64) NOT NULL,
	`deleted` boolean NOT NULL DEFAULT false,
	`server_sequence` bigint unsigned NOT NULL,
	CONSTRAINT `documents_owner_id_id_pk` PRIMARY KEY(`owner_id`,`id`)
);
--> statement-breakpoint
CREATE TABLE `sync_changes` (
	`sequence` bigint unsigned AUTO_INCREMENT NOT NULL,
	`owner_id` varchar(128) NOT NULL,
	`document_id` varchar(64) NOT NULL,
	`created_at` bigint unsigned NOT NULL,
	CONSTRAINT `sync_changes_sequence_pk` PRIMARY KEY(`sequence`)
);
--> statement-breakpoint
CREATE INDEX `documents_owner_sequence_idx` ON `documents` (`owner_id`,`server_sequence`);--> statement-breakpoint
CREATE INDEX `sync_changes_owner_sequence_idx` ON `sync_changes` (`owner_id`,`sequence`);