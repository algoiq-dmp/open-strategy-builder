-- CreateTable
CREATE TABLE "AiStrategyAttachment" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "extractedText" TEXT NOT NULL,
    "charCount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiStrategyAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiStrategyAttachment_conversationId_idx" ON "AiStrategyAttachment"("conversationId");

-- AddForeignKey
ALTER TABLE "AiStrategyAttachment" ADD CONSTRAINT "AiStrategyAttachment_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AIStrategyConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
