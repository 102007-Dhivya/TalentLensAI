CREATE TABLE "matching_history" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "candidate_id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "match_percentage" DOUBLE PRECISION NOT NULL,
    "result" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "matching_history_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "skill_gap_history" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "candidate_id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "result" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "skill_gap_history_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "matching_history_user_id_created_at_idx"
    ON "matching_history"("user_id", "created_at");
CREATE INDEX "skill_gap_history_user_id_created_at_idx"
    ON "skill_gap_history"("user_id", "created_at");

ALTER TABLE "matching_history"
    ADD CONSTRAINT "matching_history_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "matching_history"
    ADD CONSTRAINT "matching_history_candidate_id_fkey"
    FOREIGN KEY ("candidate_id") REFERENCES "candidates"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "matching_history"
    ADD CONSTRAINT "matching_history_job_id_fkey"
    FOREIGN KEY ("job_id") REFERENCES "jobs"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "skill_gap_history"
    ADD CONSTRAINT "skill_gap_history_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "skill_gap_history"
    ADD CONSTRAINT "skill_gap_history_candidate_id_fkey"
    FOREIGN KEY ("candidate_id") REFERENCES "candidates"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "skill_gap_history"
    ADD CONSTRAINT "skill_gap_history_job_id_fkey"
    FOREIGN KEY ("job_id") REFERENCES "jobs"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
