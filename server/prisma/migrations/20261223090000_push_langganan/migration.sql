-- CreateTable
CREATE TABLE "PushLangganan" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "perangkat" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushLangganan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PushLangganan_endpoint_key" ON "PushLangganan"("endpoint");

-- CreateIndex
CREATE INDEX "PushLangganan_userId_idx" ON "PushLangganan"("userId");

-- AddForeignKey
ALTER TABLE "PushLangganan" ADD CONSTRAINT "PushLangganan_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
