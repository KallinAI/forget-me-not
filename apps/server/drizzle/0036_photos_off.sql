CREATE TABLE "photos_off" (
	"owner_id" text NOT NULL,
	"immich_id" uuid NOT NULL,
	"day" date NOT NULL,
	"was_on" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "photos_off_owner_id_immich_id_pk" PRIMARY KEY("owner_id","immich_id")
);
--> statement-breakpoint
ALTER TABLE "photos_off" ADD CONSTRAINT "photos_off_day_fk" FOREIGN KEY ("owner_id","day") REFERENCES "public"."days"("owner_id","day") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "photos_off_day_idx" ON "photos_off" USING btree ("owner_id","day");