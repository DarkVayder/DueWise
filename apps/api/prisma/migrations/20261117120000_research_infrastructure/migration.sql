-- CreateEnum
CREATE TYPE "InvestigationMode" AS ENUM ('INVESTIGATE', 'COMPARE', 'VERIFY');

-- CreateEnum
CREATE TYPE "InvestigationStatus" AS ENUM ('DRAFT', 'QUEUED', 'RUNNING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "ProviderMode" AS ENUM ('LIVE', 'DEMO');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "SearchQueryStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "SourceStatus" AS ENUM ('DISCOVERED', 'RETRIEVED', 'FAILED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "UsageOperation" AS ENUM ('SEARCH', 'SCRAPE');

-- CreateEnum
CREATE TYPE "UsageStatus" AS ENUM ('RESERVED', 'SUCCEEDED', 'FAILED', 'BLOCKED');

-- CreateTable
CREATE TABLE "Investigation" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT NOT NULL,
    "mode" "InvestigationMode" NOT NULL DEFAULT 'INVESTIGATE',
    "query" TEXT NOT NULL,
    "subjectUrl" TEXT,
    "region" TEXT,
    "language" TEXT,
    "status" "InvestigationStatus" NOT NULL DEFAULT 'DRAFT',
    "providerMode" "ProviderMode",
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "completedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Investigation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResearchJob" (
    "id" UUID NOT NULL,
    "investigationId" UUID NOT NULL,
    "requestedById" UUID NOT NULL,
    "providerMode" "ProviderMode" NOT NULL,
    "status" "JobStatus" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "stage" TEXT NOT NULL DEFAULT 'queued',
    "errorMessage" TEXT,
    "runAfter" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedAt" TIMESTAMPTZ(3),
    "lockedBy" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),

    CONSTRAINT "ResearchJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SearchQuery" (
    "id" UUID NOT NULL,
    "investigationId" UUID NOT NULL,
    "jobId" UUID,
    "query" TEXT NOT NULL,
    "location" TEXT,
    "provider" TEXT NOT NULL,
    "providerMode" "ProviderMode" NOT NULL,
    "status" "SearchQueryStatus" NOT NULL DEFAULT 'PENDING',
    "resultCount" INTEGER NOT NULL DEFAULT 0,
    "results" JSONB,
    "providerRequestId" TEXT,
    "reusedFromId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SearchQuery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Source" (
    "id" UUID NOT NULL,
    "investigationId" UUID NOT NULL,
    "searchQueryId" UUID,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "normalizedUrl" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "snippet" TEXT,
    "searchPosition" INTEGER,
    "status" "SourceStatus" NOT NULL DEFAULT 'DISCOVERED',
    "contentMarkdown" TEXT,
    "contentHash" TEXT,
    "contentLength" INTEGER NOT NULL DEFAULT 0,
    "contentTruncated" BOOLEAN NOT NULL DEFAULT false,
    "finalUrl" TEXT,
    "providerMode" "ProviderMode" NOT NULL,
    "reusedFromId" UUID,
    "failureReason" TEXT,
    "providerMetadata" JSONB,
    "retrievedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Source_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UsageRecord" (
    "id" UUID NOT NULL,
    "userId" UUID,
    "workspaceId" UUID,
    "investigationId" UUID,
    "provider" TEXT NOT NULL,
    "operation" "UsageOperation" NOT NULL,
    "units" INTEGER NOT NULL DEFAULT 1,
    "status" "UsageStatus" NOT NULL,
    "httpStatus" INTEGER,
    "detail" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UsageRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProviderState" (
    "provider" TEXT NOT NULL,
    "autoDisabled" BOOLEAN NOT NULL DEFAULT false,
    "disabledReason" TEXT,
    "disabledAt" TIMESTAMPTZ(3),
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ProviderState_pkey" PRIMARY KEY ("provider")
);

-- CreateIndex
CREATE INDEX "Investigation_workspaceId_createdAt_idx" ON "Investigation"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "Investigation_createdById_createdAt_idx" ON "Investigation"("createdById", "createdAt");

-- CreateIndex
CREATE INDEX "ResearchJob_status_runAfter_idx" ON "ResearchJob"("status", "runAfter");

-- CreateIndex
CREATE INDEX "ResearchJob_investigationId_createdAt_idx" ON "ResearchJob"("investigationId", "createdAt");

-- CreateIndex
CREATE INDEX "ResearchJob_requestedById_createdAt_idx" ON "ResearchJob"("requestedById", "createdAt");

-- CreateIndex
CREATE INDEX "SearchQuery_investigationId_idx" ON "SearchQuery"("investigationId");

-- CreateIndex
CREATE INDEX "SearchQuery_provider_providerMode_query_location_createdAt_idx" ON "SearchQuery"("provider", "providerMode", "query", "location", "createdAt");

-- CreateIndex
CREATE INDEX "Source_normalizedUrl_providerMode_retrievedAt_idx" ON "Source"("normalizedUrl", "providerMode", "retrievedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Source_investigationId_normalizedUrl_key" ON "Source"("investigationId", "normalizedUrl");

-- CreateIndex
CREATE INDEX "UsageRecord_provider_createdAt_idx" ON "UsageRecord"("provider", "createdAt");

-- CreateIndex
CREATE INDEX "UsageRecord_userId_createdAt_idx" ON "UsageRecord"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "UsageRecord_workspaceId_createdAt_idx" ON "UsageRecord"("workspaceId", "createdAt");

-- AddForeignKey
ALTER TABLE "Investigation" ADD CONSTRAINT "Investigation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Investigation" ADD CONSTRAINT "Investigation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResearchJob" ADD CONSTRAINT "ResearchJob_investigationId_fkey" FOREIGN KEY ("investigationId") REFERENCES "Investigation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResearchJob" ADD CONSTRAINT "ResearchJob_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SearchQuery" ADD CONSTRAINT "SearchQuery_investigationId_fkey" FOREIGN KEY ("investigationId") REFERENCES "Investigation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SearchQuery" ADD CONSTRAINT "SearchQuery_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "ResearchJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Source" ADD CONSTRAINT "Source_investigationId_fkey" FOREIGN KEY ("investigationId") REFERENCES "Investigation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Source" ADD CONSTRAINT "Source_searchQueryId_fkey" FOREIGN KEY ("searchQueryId") REFERENCES "SearchQuery"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsageRecord" ADD CONSTRAINT "UsageRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsageRecord" ADD CONSTRAINT "UsageRecord_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UsageRecord" ADD CONSTRAINT "UsageRecord_investigationId_fkey" FOREIGN KEY ("investigationId") REFERENCES "Investigation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

