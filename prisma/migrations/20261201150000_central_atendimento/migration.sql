-- AlterTable
ALTER TABLE "User" ADD COLUMN     "adminTheme" TEXT NOT NULL DEFAULT 'LIGHT';

-- AlterTable
ALTER TABLE "WaConversation" ADD COLUMN     "state" TEXT NOT NULL DEFAULT 'SILENT';

-- CreateIndex
CREATE INDEX "WaConversation_state_lastMessageAt_idx" ON "WaConversation"("state", "lastMessageAt");


-- Conversas que já existiam: resolvidas continuam resolvidas; as que têm resposta da pessoa ficam abertas
UPDATE "WaConversation" SET "state" = 'RESOLVED' WHERE "resolvedAt" IS NOT NULL;
UPDATE "WaConversation" SET "state" = 'OPEN' WHERE "resolvedAt" IS NULL AND "lastInboundAt" IS NOT NULL;
