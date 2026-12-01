-- AlterTable
ALTER TABLE "WaMessage" ADD COLUMN     "mediaId" TEXT,
ADD COLUMN     "mediaKind" TEXT,
ADD COLUMN     "mediaMime" TEXT,
ADD COLUMN     "mediaName" TEXT,
ADD COLUMN     "mediaSize" INTEGER,
ADD COLUMN     "mediaStatus" TEXT,
ADD COLUMN     "mediaVoice" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "WaMedia" (
    "messageId" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "filename" TEXT,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WaMedia_pkey" PRIMARY KEY ("messageId")
);

-- CreateTable
CREATE TABLE "WaQuickReply" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "fileMime" TEXT,
    "fileName" TEXT,
    "fileSize" INTEGER,
    "fileData" BYTEA,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WaQuickReply_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WaQuickReply_sortOrder_createdAt_idx" ON "WaQuickReply"("sortOrder", "createdAt");

-- CreateIndex
CREATE INDEX "WaMessage_mediaStatus_createdAt_idx" ON "WaMessage"("mediaStatus", "createdAt");

-- AddForeignKey
ALTER TABLE "WaMedia" ADD CONSTRAINT "WaMedia_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "WaMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

