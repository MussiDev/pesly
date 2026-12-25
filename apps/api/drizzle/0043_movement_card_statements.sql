CREATE TABLE "movement_card_statements" (
	"movement_id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid NOT NULL,
	"card_id" uuid NOT NULL,
	"period" text NOT NULL,
	"kind" text NOT NULL,
	CONSTRAINT "movement_card_statements_period_check" CHECK ("movement_card_statements"."period" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "movement_card_statements_kind_check" CHECK ("movement_card_statements"."kind" in ('purchase', 'refund', 'payment'))
);
--> statement-breakpoint
ALTER TABLE "card_statement_import_lines" ADD COLUMN "period" text;--> statement-breakpoint
ALTER TABLE "movement_card_statements" ADD CONSTRAINT "movement_card_statements_movement_owner_fk" FOREIGN KEY ("movement_id","owner_id") REFERENCES "public"."movements"("id","owner_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "movement_card_statements_owner_card_idx" ON "movement_card_statements" USING btree ("owner_id","card_id");--> statement-breakpoint
ALTER TABLE "card_statement_import_lines" ADD CONSTRAINT "card_statement_import_lines_period_check" CHECK ("card_statement_import_lines"."period" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');--> statement-breakpoint
-- The automatic debits already recorded know which statement they paid.
INSERT INTO "movement_card_statements" ("movement_id", "owner_id", "card_id", "period", "kind")
SELECT m."id", m."owner_id", d."card_id", d."period", 'payment'
FROM "card_automatic_debits" d
JOIN "movements" m ON m."id" = d."movement_id" AND m."owner_id" = d."owner_id"
WHERE d."status" = 'recorded'
ON CONFLICT ("movement_id") DO NOTHING;
