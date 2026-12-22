-- Workspace tahap 3 (22 Des 2026): Form Order PH publik, Pantau status, Timeline harian, Kabar di Beranda, Art Style Guidelines.
ALTER TABLE "Studio" ADD COLUMN "kodeFormWs" TEXT;
CREATE UNIQUE INDEX "Studio_kodeFormWs_key" ON "Studio"("kodeFormWs");
ALTER TABLE "KartuKerja" ADD COLUMN "kodePantau" TEXT;
ALTER TABLE "KartuKerja" ADD COLUMN "pelemparCircle" TEXT;
ALTER TABLE "KartuKerja" ADD COLUMN "picNama" TEXT;
ALTER TABLE "KartuKerja" ADD COLUMN "picKontak" TEXT;
CREATE UNIQUE INDEX "KartuKerja_kodePantau_key" ON "KartuKerja"("kodePantau");
ALTER TABLE "KartuJadwal" ADD COLUMN "urutan" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "KartuRiwayat" ADD COLUMN "jenis" TEXT;
ALTER TABLE "KartuRiwayat" ADD COLUMN "olehId" TEXT;
CREATE INDEX "KartuRiwayat_jenis_createdAt_idx" ON "KartuRiwayat"("jenis", "createdAt");

CREATE TABLE "GayaBagian" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "judul" TEXT NOT NULL,
    "isi" TEXT,
    "urutan" INTEGER NOT NULL DEFAULT 0,
    "trelloId" TEXT,
    "olehNama" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "GayaBagian_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "GayaGambar" (
    "id" TEXT NOT NULL,
    "bagianId" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "berkas" TEXT,
    "mime" TEXT,
    "url" TEXT,
    "catatan" TEXT,
    "urutan" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GayaGambar_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "GayaBagian_studioId_trelloId_key" ON "GayaBagian"("studioId", "trelloId");
CREATE INDEX "GayaBagian_studioId_idx" ON "GayaBagian"("studioId");
CREATE INDEX "GayaGambar_bagianId_idx" ON "GayaGambar"("bagianId");
ALTER TABLE "GayaGambar" ADD CONSTRAINT "GayaGambar_bagianId_fkey" FOREIGN KEY ("bagianId") REFERENCES "GayaBagian"("id") ON DELETE CASCADE ON UPDATE CASCADE;
