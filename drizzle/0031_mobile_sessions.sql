CREATE TABLE "mobile_rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"window_starts_at" timestamp with time zone NOT NULL,
	"blocked_until" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "mobile_rate_limits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "mobile_session_families" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"session_version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_reason" text
);
--> statement-breakpoint
ALTER TABLE "mobile_session_families" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "mobile_session_tokens" (
	"id" text PRIMARY KEY NOT NULL,
	"family_id" text NOT NULL,
	"user_id" text NOT NULL,
	"session_version" integer NOT NULL,
	"access_token_hash" text NOT NULL,
	"refresh_token_hash" text NOT NULL,
	"access_expires_at" timestamp with time zone NOT NULL,
	"refresh_expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mobile_session_tokens_access_token_hash_unique" UNIQUE("access_token_hash"),
	CONSTRAINT "mobile_session_tokens_refresh_token_hash_unique" UNIQUE("refresh_token_hash")
);
--> statement-breakpoint
ALTER TABLE "mobile_session_tokens" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "mobile_session_families" ADD CONSTRAINT "mobile_session_families_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mobile_session_tokens" ADD CONSTRAINT "mobile_session_tokens_family_id_mobile_session_families_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."mobile_session_families"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mobile_session_tokens" ADD CONSTRAINT "mobile_session_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mobile_session_families_user_idx" ON "mobile_session_families" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "mobile_session_tokens_family_idx" ON "mobile_session_tokens" USING btree ("family_id");--> statement-breakpoint
CREATE INDEX "mobile_session_tokens_user_idx" ON "mobile_session_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "mobile_session_tokens_refresh_exp_idx" ON "mobile_session_tokens" USING btree ("refresh_expires_at");--> statement-breakpoint
REVOKE ALL ON TABLE "public"."mobile_rate_limits" FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON TABLE "public"."mobile_session_families" FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON TABLE "public"."mobile_session_tokens" FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE
  table_name text;
  api_role text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'mobile_rate_limits',
    'mobile_session_families',
    'mobile_session_tokens'
  ] LOOP
    FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I', table_name, api_role);
      END IF;
    END LOOP;
  END LOOP;
END $$;