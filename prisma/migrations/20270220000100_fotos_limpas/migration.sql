-- CreateTable
CREATE TABLE "PhotoLook" (
    "url" TEXT NOT NULL,
    "flyer" BOOLEAN,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PhotoLook_pkey" PRIMARY KEY ("url")
);
