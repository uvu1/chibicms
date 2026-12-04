CREATE TABLE `attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`job` text NOT NULL,
	`target` text NOT NULL,
	`status` text NOT NULL,
	`error` text,
	`artifact` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `dev_drafts` (
	`slug` text PRIMARY KEY NOT NULL,
	`revision` text NOT NULL,
	`source` text NOT NULL,
	`updated` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`due` integer NOT NULL,
	`targets` text NOT NULL,
	`revision` text,
	`state` text NOT NULL,
	`visibility` text NOT NULL,
	`fail` text
);
--> statement-breakpoint
CREATE TABLE `metrics` (
	`slug` text NOT NULL,
	`target` text NOT NULL,
	`day` text NOT NULL,
	`views` integer,
	`cumulative` integer,
	PRIMARY KEY(`slug`, `target`, `day`)
);
--> statement-breakpoint
CREATE TABLE `publications` (
	`slug` text NOT NULL,
	`target` text NOT NULL,
	`revision` text NOT NULL,
	`external` text NOT NULL,
	`meta` text NOT NULL,
	`time` integer NOT NULL,
	PRIMARY KEY(`slug`, `target`)
);
--> statement-breakpoint
CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`accountId` text NOT NULL,
	`providerId` text NOT NULL,
	`userId` text NOT NULL,
	`accessToken` text,
	`refreshToken` text,
	`idToken` text,
	`accessTokenExpiresAt` integer,
	`refreshTokenExpiresAt` integer,
	`scope` text,
	`password` text,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `account_userId_idx` ON `account` (`userId`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expiresAt` integer NOT NULL,
	`token` text NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL,
	`ipAddress` text,
	`userAgent` text,
	`userId` text NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE INDEX `session_userId_idx` ON `session` (`userId`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`emailVerified` integer NOT NULL,
	`image` text,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expiresAt` integer NOT NULL,
	`createdAt` integer NOT NULL,
	`updatedAt` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);