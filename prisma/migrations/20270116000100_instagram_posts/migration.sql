-- Posts do Instagram na página da loja (link colado ou conta conectada)
CREATE TABLE "InstagramPost" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'LINK',
    "kind" TEXT NOT NULL DEFAULT 'p',
    "shortcode" TEXT NOT NULL,
    "mediaId" TEXT,
    "imageUrl" TEXT,
    "caption" TEXT NOT NULL DEFAULT '',
    "postedAt" TIMESTAMP(3),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InstagramPost_pkey" PRIMARY KEY ("id")
);

-- Conta do Instagram ligada pela API oficial da Meta
CREATE TABLE "InstagramConnection" (
    "storeId" TEXT NOT NULL,
    "igUserId" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "accessToken" TEXT NOT NULL,
    "tokenExpiresAt" TIMESTAMP(3) NOT NULL,
    "lastSyncAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InstagramConnection_pkey" PRIMARY KEY ("storeId")
);

CREATE UNIQUE INDEX "InstagramPost_storeId_source_shortcode_key" ON "InstagramPost"("storeId", "source", "shortcode");
CREATE INDEX "InstagramPost_storeId_source_sortOrder_idx" ON "InstagramPost"("storeId", "source", "sortOrder");
CREATE INDEX "InstagramConnection_igUserId_idx" ON "InstagramConnection"("igUserId");
CREATE INDEX "InstagramConnection_tokenExpiresAt_idx" ON "InstagramConnection"("tokenExpiresAt");

ALTER TABLE "InstagramPost" ADD CONSTRAINT "InstagramPost_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InstagramConnection" ADD CONSTRAINT "InstagramConnection_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
