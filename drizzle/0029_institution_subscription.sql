ALTER TABLE "schools" ADD COLUMN "institution_customer_id" text;--> statement-breakpoint
ALTER TABLE "schools" ADD COLUMN "institution_subscription_id" text;--> statement-breakpoint
ALTER TABLE "schools" ADD COLUMN "institution_subscription_status" text;--> statement-breakpoint
ALTER TABLE "schools" ADD COLUMN "institution_checkout_id" text;--> statement-breakpoint
ALTER TABLE "schools" ADD CONSTRAINT "schools_institution_customer_id_unique" UNIQUE("institution_customer_id");--> statement-breakpoint
ALTER TABLE "schools" ADD CONSTRAINT "schools_institution_subscription_id_unique" UNIQUE("institution_subscription_id");