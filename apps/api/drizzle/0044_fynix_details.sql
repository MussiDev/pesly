CREATE TABLE "data_exports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"from_date" date NOT NULL,
	"to_date" date NOT NULL,
	"sections" text[] NOT NULL,
	"format" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "data_exports_range_check" CHECK ("data_exports"."from_date" <= "data_exports"."to_date"),
	CONSTRAINT "data_exports_format_check" CHECK ("data_exports"."format" in ('json', 'csv', 'xlsx')),
	CONSTRAINT "data_exports_sections_check" CHECK (cardinality("data_exports"."sections") between 1 and 10)
);
--> statement-breakpoint
CREATE TABLE "notification_preferences" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"recurring" boolean DEFAULT true NOT NULL,
	"cards" boolean DEFAULT true NOT NULL,
	"groups" boolean DEFAULT true NOT NULL,
	"active_from" smallint,
	"active_to" smallint,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_preferences_hours_check" CHECK (("notification_preferences"."active_from" is null and "notification_preferences"."active_to" is null) or ("notification_preferences"."active_from" is not null and "notification_preferences"."active_to" is not null and "notification_preferences"."active_from" between 0 and 1439 and "notification_preferences"."active_to" between 0 and 1439 and "notification_preferences"."active_from" <> "notification_preferences"."active_to"))
);
--> statement-breakpoint
ALTER TABLE "credit_cards" ADD COLUMN "last_four" text;--> statement-breakpoint
ALTER TABLE "credit_cards" ADD COLUMN "network" text;--> statement-breakpoint
ALTER TABLE "credit_cards" ADD COLUMN "credit_limit" bigint;--> statement-breakpoint
ALTER TABLE "goal_entries" ADD COLUMN "note" text;--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN "planned_amount" bigint;--> statement-breakpoint
ALTER TABLE "goals" ADD COLUMN "planned_day" smallint;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "user_agent" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "birth_date" date;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "country" text;--> statement-breakpoint
ALTER TABLE "data_exports" ADD CONSTRAINT "data_exports_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "data_exports_owner_created_idx" ON "data_exports" USING btree ("owner_id","created_at" DESC NULLS LAST,"id");--> statement-breakpoint
ALTER TABLE "credit_cards" ADD CONSTRAINT "credit_cards_last_four_check" CHECK ("credit_cards"."last_four" is null or "credit_cards"."last_four" ~ '^[0-9]{4}$');--> statement-breakpoint
ALTER TABLE "credit_cards" ADD CONSTRAINT "credit_cards_network_check" CHECK ("credit_cards"."network" is null or "credit_cards"."network" in ('visa', 'mastercard', 'amex', 'cabal', 'naranja', 'other'));--> statement-breakpoint
ALTER TABLE "credit_cards" ADD CONSTRAINT "credit_cards_credit_limit_check" CHECK ("credit_cards"."credit_limit" is null or "credit_cards"."credit_limit" between 1 and 1000000000000000);--> statement-breakpoint
ALTER TABLE "goal_entries" ADD CONSTRAINT "goal_entries_note_length_check" CHECK ("goal_entries"."note" is null or char_length("goal_entries"."note") between 1 and 80);--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_planned_amount_check" CHECK ("goals"."planned_amount" is null or "goals"."planned_amount" > 0);--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_planned_day_check" CHECK ("goals"."planned_day" is null or "goals"."planned_day" between 1 and 31);--> statement-breakpoint
ALTER TABLE "goals" ADD CONSTRAINT "goals_plan_complete_check" CHECK (("goals"."planned_amount" is null) = ("goals"."planned_day" is null));--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_agent_length_check" CHECK ("sessions"."user_agent" is null or char_length("sessions"."user_agent") <= 300);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_phone_check" CHECK ("users"."phone" is null or "users"."phone" ~ '^\+[1-9][0-9]{7,14}$');--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_country_check" CHECK ("users"."country" is null or "users"."country" ~ '^[A-Z]{2}$');