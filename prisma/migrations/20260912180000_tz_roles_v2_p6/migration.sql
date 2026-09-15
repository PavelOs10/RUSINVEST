-- P6 ТЗ v2.0: реестр сквозных автоматизаций (модуль 22).

CREATE TABLE "automation_links" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "source_type" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "meta" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "automation_links_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "automation_links_kind_source_type_source_id_target_type_target_id_key"
  ON "automation_links"("kind", "source_type", "source_id", "target_type", "target_id");

CREATE INDEX "automation_links_kind_created_at_idx" ON "automation_links"("kind", "created_at");
CREATE INDEX "automation_links_source_type_source_id_idx" ON "automation_links"("source_type", "source_id");
CREATE INDEX "automation_links_target_type_target_id_idx" ON "automation_links"("target_type", "target_id");
