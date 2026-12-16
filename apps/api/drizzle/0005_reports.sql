CREATE TYPE "public"."report_language" AS ENUM('de', 'en', 'ru');--> statement-breakpoint
CREATE TYPE "public"."report_status" AS ENUM('queued', 'running', 'ready', 'failed');--> statement-breakpoint
CREATE TABLE "report_shares" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"workshop_id" uuid NOT NULL,
	"inspection_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"workshop_id" uuid NOT NULL,
	"inspection_id" uuid NOT NULL,
	"language" "report_language" NOT NULL,
	"status" "report_status" NOT NULL,
	"revision" integer,
	"pdf" "bytea",
	"snapshot" jsonb,
	"attempts" integer DEFAULT 0 NOT NULL,
	"error" text,
	"locked_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reports_workshop_id_inspection_id_pk" PRIMARY KEY("workshop_id","inspection_id")
);
--> statement-breakpoint
ALTER TABLE "reports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "report_shares" ADD CONSTRAINT "report_shares_workshop_id_inspection_id_reports_workshop_id_inspection_id_fk" FOREIGN KEY ("workshop_id","inspection_id") REFERENCES "public"."reports"("workshop_id","inspection_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_workshop_id_inspection_id_inspections_workshop_id_id_fk" FOREIGN KEY ("workshop_id","inspection_id") REFERENCES "public"."inspections"("workshop_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "report_shares_workshop_id_inspection_id_index" ON "report_shares" USING btree ("workshop_id","inspection_id");--> statement-breakpoint
CREATE INDEX "report_shares_expires_at_index" ON "report_shares" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "reports_status_index" ON "reports" USING btree ("status");--> statement-breakpoint
CREATE POLICY "workshop_isolation" ON "reports" AS PERMISSIVE FOR ALL TO public USING ("reports"."workshop_id" = nullif(current_setting('app.workshop_id', true), '')::uuid) WITH CHECK ("reports"."workshop_id" = nullif(current_setting('app.workshop_id', true), '')::uuid);