CREATE TABLE `agent_activities` (
	`id` text PRIMARY KEY NOT NULL,
	`agent_id` text NOT NULL,
	`activity_type` text NOT NULL,
	`pr_id` text,
	`task_id` text,
	`details` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`agent_id`) REFERENCES `agents`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`pr_id`) REFERENCES `pull_requests`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `ci_failures` (
	`id` text PRIMARY KEY NOT NULL,
	`pr_id` text NOT NULL,
	`check_name` text NOT NULL,
	`check_type` text NOT NULL,
	`status` text NOT NULL,
	`message` text NOT NULL,
	`raw_output` text,
	`fixable_type` text,
	`created_at` text NOT NULL,
	`resolved_at` text,
	FOREIGN KEY (`pr_id`) REFERENCES `pull_requests`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `coordinator_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`pr_id` text NOT NULL,
	`state` text NOT NULL,
	`failure_type` text,
	`assigned_agent_id` text,
	`retry_count` integer DEFAULT 0 NOT NULL,
	`max_retries` integer DEFAULT 3 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`resolved_at` text,
	FOREIGN KEY (`pr_id`) REFERENCES `pull_requests`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assigned_agent_id`) REFERENCES `agents`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `fix_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`failure_id` text NOT NULL,
	`agent_id` text NOT NULL,
	`attempt_number` integer NOT NULL,
	`strategy_type` text NOT NULL,
	`commands_executed` text,
	`files_changed` text,
	`success` integer NOT NULL,
	`error_message` text,
	`commit_sha` text,
	`started_at` text NOT NULL,
	`completed_at` text,
	FOREIGN KEY (`failure_id`) REFERENCES `ci_failures`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`agent_id`) REFERENCES `agents`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `git_providers` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`name` text NOT NULL,
	`api_base_url` text,
	`webhook_secret` text,
	`auth_config` text NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pr_approvals` (
	`id` text PRIMARY KEY NOT NULL,
	`pr_id` text NOT NULL,
	`reviewer` text NOT NULL,
	`reviewer_type` text,
	`action` text NOT NULL,
	`comment` text,
	`bypass_reason` text,
	`incident_id` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`pr_id`) REFERENCES `pull_requests`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `pr_changes` (
	`id` text PRIMARY KEY NOT NULL,
	`pr_id` text NOT NULL,
	`file_path` text NOT NULL,
	`change_type` text NOT NULL,
	`additions` integer DEFAULT 0 NOT NULL,
	`deletions` integer DEFAULT 0 NOT NULL,
	`patch` text,
	FOREIGN KEY (`pr_id`) REFERENCES `pull_requests`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `pull_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`pr_number` integer NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`branch` text NOT NULL,
	`base_branch` text DEFAULT 'main' NOT NULL,
	`author_agent_id` text,
	`status` text NOT NULL,
	`risk_level` text,
	`head_sha` text NOT NULL,
	`base_sha` text NOT NULL,
	`merge_commit_sha` text,
	`required_approvals` integer DEFAULT 1 NOT NULL,
	`current_approvals` integer DEFAULT 0 NOT NULL,
	`is_draft` integer DEFAULT false NOT NULL,
	`metadata` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`merged_at` text,
	`closed_at` text,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`provider_id`) REFERENCES `git_providers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author_agent_id`) REFERENCES `agents`(`id`) ON UPDATE no action ON DELETE no action
);
