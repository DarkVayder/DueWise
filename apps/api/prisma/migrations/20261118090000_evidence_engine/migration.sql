-- CreateEnum
CREATE TYPE "FindingStatus" AS ENUM ('SUPPORTED', 'CONTRADICTED', 'PARTIALLY_SUPPORTED', 'INSUFFICIENT_EVIDENCE', 'CONFLICTING_EVIDENCE');

-- CreateEnum
CREATE TYPE "EvidenceRelationship" AS ENUM ('SUPPORTS', 'CONTRADICTS', 'MENTIONS');

-- AlterTable
ALTER TABLE "Source" ADD COLUMN     "relevanceScore" DOUBLE PRECISION,
ADD COLUMN     "sourceType" TEXT NOT NULL DEFAULT 'other';

-- CreateTable
CREATE TABLE "Finding" (
    "id" UUID NOT NULL,
    "investigationId" UUID NOT NULL,
    "fieldKey" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "claim" TEXT NOT NULL,
    "explanation" TEXT NOT NULL,
    "status" "FindingStatus" NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "category" TEXT NOT NULL,
    "value" JSONB,
    "extractedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Finding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FindingSource" (
    "id" UUID NOT NULL,
    "findingId" UUID NOT NULL,
    "sourceId" UUID NOT NULL,
    "relationship" "EvidenceRelationship" NOT NULL,
    "evidenceExcerpt" TEXT NOT NULL,
    "value" JSONB,

    CONSTRAINT "FindingSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Comparison" (
    "id" UUID NOT NULL,
    "investigationId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "options" JSONB NOT NULL,
    "criteria" JSONB NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Comparison_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Report" (
    "id" UUID NOT NULL,
    "investigationId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "content" JSONB NOT NULL,
    "markdown" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Report_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Finding_investigationId_status_idx" ON "Finding"("investigationId", "status");

-- CreateIndex
CREATE INDEX "FindingSource_findingId_idx" ON "FindingSource"("findingId");

-- CreateIndex
CREATE INDEX "FindingSource_sourceId_idx" ON "FindingSource"("sourceId");

-- CreateIndex
CREATE INDEX "Comparison_investigationId_createdAt_idx" ON "Comparison"("investigationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Report_investigationId_version_key" ON "Report"("investigationId", "version");

-- AddForeignKey
ALTER TABLE "Finding" ADD CONSTRAINT "Finding_investigationId_fkey" FOREIGN KEY ("investigationId") REFERENCES "Investigation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FindingSource" ADD CONSTRAINT "FindingSource_findingId_fkey" FOREIGN KEY ("findingId") REFERENCES "Finding"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FindingSource" ADD CONSTRAINT "FindingSource_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "Source"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Comparison" ADD CONSTRAINT "Comparison_investigationId_fkey" FOREIGN KEY ("investigationId") REFERENCES "Investigation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_investigationId_fkey" FOREIGN KEY ("investigationId") REFERENCES "Investigation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

