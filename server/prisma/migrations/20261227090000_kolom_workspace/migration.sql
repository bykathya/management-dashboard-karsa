-- Kolom Workspace per studio (Karsa: kolom persis Trello) dan template card
ALTER TABLE "Studio" ADD COLUMN "kolomWs" JSONB;
ALTER TABLE "Studio" ADD COLUMN "templateWs" JSONB;
ALTER TABLE "KartuKerja" ADD COLUMN "kolom" TEXT;
