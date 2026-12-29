ALTER TABLE "Studio" ADD COLUMN "nicheWs" JSONB;
ALTER TABLE "GayaBagian" ADD COLUMN "niche" TEXT NOT NULL DEFAULT 'ILUSTRASI';
ALTER TABLE "GayaGambar" ADD COLUMN "tanda" TEXT;
-- Guidelines studio musik yang sudah ada (Sound Guidelines) masuk niche MUSIK
UPDATE "GayaBagian" g SET "niche" = 'MUSIK' FROM "Studio" s WHERE s."id" = g."studioId" AND s."jenisWs" = 'MUSIK';
