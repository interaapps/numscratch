CREATE TABLE `document_shares` (
	`token` varchar(64) NOT NULL,
	`owner_id` varchar(128) NOT NULL,
	`document_id` varchar(64) NOT NULL,
	`created_at` bigint unsigned NOT NULL,
	CONSTRAINT `document_shares_token_pk` PRIMARY KEY(`token`),
	CONSTRAINT `document_shares_owner_document_idx` UNIQUE(`owner_id`,`document_id`)
);
