-- Workspace (22 Des 2026): baris Talent di brief card
ALTER TABLE "KartuKerja" ADD COLUMN "briefTalent" TEXT;
ALTER TABLE "KartuKerja" ADD COLUMN "palet" TEXT;
ALTER TABLE "KartuLampiran" ADD COLUMN "mime" TEXT;
ALTER TABLE "KartuLampiran" ADD COLUMN "ukuran" INTEGER;
ALTER TABLE "KartuLampiran" ADD COLUMN "urutan" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "KartuLampiran" ADD COLUMN "olehId" TEXT;
