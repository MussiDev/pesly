CREATE TABLE "holding_price_snapshots" (
	"holding_id" uuid NOT NULL,
	"portfolio_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"snapshot_date" date NOT NULL,
	"currency" text NOT NULL,
	"quantity" bigint NOT NULL,
	"unit_price" bigint,
	"priced_at" timestamp with time zone,
	"taken_at" timestamp with time zone NOT NULL,
	CONSTRAINT "holding_price_snapshots_pkey" PRIMARY KEY("holding_id","snapshot_date"),
	CONSTRAINT "holding_price_snapshots_currency_check" CHECK ("holding_price_snapshots"."currency" in ('ARS', 'USD')),
	CONSTRAINT "holding_price_snapshots_quantity_check" CHECK ("holding_price_snapshots"."quantity" > 0 and "holding_price_snapshots"."quantity" <= 1000000000000000000),
	CONSTRAINT "holding_price_snapshots_price_check" CHECK (("holding_price_snapshots"."unit_price" is null and "holding_price_snapshots"."priced_at" is null) or ("holding_price_snapshots"."unit_price" is not null and "holding_price_snapshots"."priced_at" is not null and "holding_price_snapshots"."unit_price" > 0 and "holding_price_snapshots"."unit_price" <= 1000000000000))
);
--> statement-breakpoint
ALTER TABLE "holding_price_snapshots" ADD CONSTRAINT "holding_price_snapshots_portfolio_owner_fk" FOREIGN KEY ("portfolio_id","owner_id") REFERENCES "public"."portfolios"("id","owner_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "holding_price_snapshots_owner_date_idx" ON "holding_price_snapshots" USING btree ("owner_id","snapshot_date");--> statement-breakpoint
CREATE INDEX "holding_price_snapshots_portfolio_idx" ON "holding_price_snapshots" USING btree ("portfolio_id");