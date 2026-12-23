CREATE TABLE "auth_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"line_user_ref" uuid NOT NULL,
	"role" text NOT NULL,
	"coach_id" uuid NOT NULL,
	"student_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "auth_sessions_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "auth_sessions_role_check" CHECK (("auth_sessions"."role" = 'coach' AND "auth_sessions"."student_id" IS NULL) OR ("auth_sessions"."role" = 'student' AND "auth_sessions"."student_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "coaches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"line_user_ref" uuid NOT NULL,
	"name" text NOT NULL,
	"status" text NOT NULL,
	"default_duration_min" integer DEFAULT 60 NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "coaches_line_user_ref_unique" UNIQUE("line_user_ref"),
	CONSTRAINT "coaches_status_check" CHECK ("coaches"."status" IN ('approved', 'revoked'))
);
--> statement-breakpoint
CREATE TABLE "line_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"line_user_id" text NOT NULL,
	"display_name" text NOT NULL,
	"last_login_at" timestamp with time zone NOT NULL,
	"picture_url" text,
	"last_identity_type" text,
	"last_identity_id" uuid,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "line_users_line_user_id_unique" UNIQUE("line_user_id"),
	CONSTRAINT "line_users_last_identity_type_check" CHECK ("line_users"."last_identity_type" IN ('coach', 'student'))
);
--> statement-breakpoint
CREATE TABLE "login_tickets" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"line_user_ref" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "students" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"coach_id" uuid NOT NULL,
	"name" text NOT NULL,
	"private_note" text DEFAULT '' NOT NULL,
	"available_times" text DEFAULT '' NOT NULL,
	"status" text NOT NULL,
	"line_user_ref" uuid,
	"bound_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "students_coach_id_id_unique" UNIQUE("coach_id","id"),
	CONSTRAINT "students_status_check" CHECK ("students"."status" IN ('active', 'disabled'))
);
--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_line_user_ref_line_users_id_fk" FOREIGN KEY ("line_user_ref") REFERENCES "public"."line_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_coach_id_coaches_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."coaches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_student_fk" FOREIGN KEY ("coach_id","student_id") REFERENCES "public"."students"("coach_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coaches" ADD CONSTRAINT "coaches_line_user_ref_line_users_id_fk" FOREIGN KEY ("line_user_ref") REFERENCES "public"."line_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "login_tickets" ADD CONSTRAINT "login_tickets_line_user_ref_line_users_id_fk" FOREIGN KEY ("line_user_ref") REFERENCES "public"."line_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_coach_id_coaches_id_fk" FOREIGN KEY ("coach_id") REFERENCES "public"."coaches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_line_user_ref_line_users_id_fk" FOREIGN KEY ("line_user_ref") REFERENCES "public"."line_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "students_coach_id_line_user_ref_unique" ON "students" USING btree ("coach_id","line_user_ref") WHERE "students"."line_user_ref" IS NOT NULL;