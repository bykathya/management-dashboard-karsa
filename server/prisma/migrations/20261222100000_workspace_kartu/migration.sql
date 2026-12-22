-- Workspace PM & PH (22 Des 2026): papan card per studio (Sorai dulu).
ALTER TABLE "Studio" ADD COLUMN "fiturWorkspace" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "KartuKerja" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "orderId" TEXT,
    "judul" TEXT NOT NULL,
    "jenis" TEXT,
    "akunNama" TEXT,
    "pelemparNama" TEXT,
    "tahap" TEXT NOT NULL DEFAULT 'TODO',
    "tahapKerja" TEXT,
    "illustratorId" TEXT,
    "deadline" TIMESTAMP(3),
    "briefDetail" TEXT,
    "briefSize" TEXT,
    "briefSource" TEXT,
    "driveUrl" TEXT,
    "perluDicek" BOOLEAN NOT NULL DEFAULT false,
    "briefDiubahPada" TIMESTAMP(3),
    "urutan" INTEGER NOT NULL DEFAULT 0,
    "trelloId" TEXT,
    "trelloUrl" TEXT,
    "catatanImpor" TEXT,
    "selesaiPada" TIMESTAMP(3),
    "arsipPada" TIMESTAMP(3),
    "dibuatOleh" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "KartuKerja_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "KartuCek" (
    "id" TEXT NOT NULL,
    "kartuId" TEXT NOT NULL,
    "tahap" TEXT,
    "teks" TEXT NOT NULL,
    "selesai" BOOLEAN NOT NULL DEFAULT false,
    "urutan" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "KartuCek_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "KartuNote" (
    "id" TEXT NOT NULL,
    "kartuId" TEXT NOT NULL,
    "teks" TEXT NOT NULL,
    "olehNama" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "KartuNote_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "KartuRevisi" (
    "id" TEXT NOT NULL,
    "kartuId" TEXT NOT NULL,
    "tahap" TEXT NOT NULL,
    "ke" INTEGER NOT NULL,
    "notes" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'HARUS',
    "olehNama" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "selesaiPada" TIMESTAMP(3),
    CONSTRAINT "KartuRevisi_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "KartuJadwal" (
    "id" TEXT NOT NULL,
    "kartuId" TEXT NOT NULL,
    "tanggal" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "target" TEXT,
    CONSTRAINT "KartuJadwal_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "KartuRiwayat" (
    "id" TEXT NOT NULL,
    "kartuId" TEXT NOT NULL,
    "teks" TEXT NOT NULL,
    "olehNama" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "KartuRiwayat_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "KartuLampiran" (
    "id" TEXT NOT NULL,
    "kartuId" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "url" TEXT,
    "berkas" TEXT,
    "jenis" TEXT NOT NULL DEFAULT 'LAMPIRAN',
    "catatan" TEXT,
    "cover" BOOLEAN NOT NULL DEFAULT false,
    "revisiId" TEXT,
    "tahap" TEXT,
    "olehNama" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "KartuLampiran_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "KartuKerja_orderId_key" ON "KartuKerja"("orderId");
CREATE UNIQUE INDEX "KartuKerja_studioId_trelloId_key" ON "KartuKerja"("studioId", "trelloId");
CREATE INDEX "KartuKerja_studioId_tahap_idx" ON "KartuKerja"("studioId", "tahap");
CREATE INDEX "KartuKerja_studioId_arsipPada_idx" ON "KartuKerja"("studioId", "arsipPada");
CREATE INDEX "KartuCek_kartuId_idx" ON "KartuCek"("kartuId");
CREATE INDEX "KartuNote_kartuId_idx" ON "KartuNote"("kartuId");
CREATE INDEX "KartuRevisi_kartuId_idx" ON "KartuRevisi"("kartuId");
CREATE INDEX "KartuJadwal_kartuId_idx" ON "KartuJadwal"("kartuId");
CREATE INDEX "KartuJadwal_userId_tanggal_idx" ON "KartuJadwal"("userId", "tanggal");
CREATE INDEX "KartuRiwayat_kartuId_idx" ON "KartuRiwayat"("kartuId");
CREATE INDEX "KartuLampiran_kartuId_idx" ON "KartuLampiran"("kartuId");

ALTER TABLE "KartuCek" ADD CONSTRAINT "KartuCek_kartuId_fkey" FOREIGN KEY ("kartuId") REFERENCES "KartuKerja"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "KartuNote" ADD CONSTRAINT "KartuNote_kartuId_fkey" FOREIGN KEY ("kartuId") REFERENCES "KartuKerja"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "KartuRevisi" ADD CONSTRAINT "KartuRevisi_kartuId_fkey" FOREIGN KEY ("kartuId") REFERENCES "KartuKerja"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "KartuJadwal" ADD CONSTRAINT "KartuJadwal_kartuId_fkey" FOREIGN KEY ("kartuId") REFERENCES "KartuKerja"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "KartuRiwayat" ADD CONSTRAINT "KartuRiwayat_kartuId_fkey" FOREIGN KEY ("kartuId") REFERENCES "KartuKerja"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "KartuLampiran" ADD CONSTRAINT "KartuLampiran_kartuId_fkey" FOREIGN KEY ("kartuId") REFERENCES "KartuKerja"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "KartuKerja" ADD CONSTRAINT "KartuKerja_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "OrderProduksi"("id") ON DELETE SET NULL ON UPDATE CASCADE;
