ALTER TABLE "autopay" ADD COLUMN "stripe_setup_checkout_id" text;--> statement-breakpoint
ALTER TABLE "autopay" ADD COLUMN "stripe_account_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX "autopay_setup_checkout_uq" ON "autopay" USING btree ("stripe_setup_checkout_id");