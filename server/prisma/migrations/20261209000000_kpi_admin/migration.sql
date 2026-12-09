-- KPI Admin (Karsa, 9 Des 2026)
-- CreateTable
CREATE TABLE "KpiDaftar" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "ketentuan" TEXT,
    "ambang" INTEGER NOT NULL DEFAULT 80,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KpiDaftar_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KpiIndikator" (
    "id" TEXT NOT NULL,
    "daftarId" TEXT NOT NULL,
    "teks" TEXT NOT NULL,
    "kelompok" TEXT,
    "frekuensi" TEXT NOT NULL DEFAULT 'HARIAN',
    "otomatis" TEXT,
    "nominal" DOUBLE PRECISION,
    "urutan" INTEGER NOT NULL DEFAULT 0,
    "aktif" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "KpiIndikator_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KpiAnggota" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "daftarId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KpiAnggota_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KpiCentang" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "indikatorId" TEXT NOT NULL,
    "tanggal" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KpiCentang_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KpiCatatan" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "tanggal" DATE NOT NULL,
    "jenis" TEXT NOT NULL,
    "isi" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KpiCatatan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "KpiDaftar_studioId_idx" ON "KpiDaftar"("studioId");

-- CreateIndex
CREATE INDEX "KpiIndikator_daftarId_idx" ON "KpiIndikator"("daftarId");

-- CreateIndex
CREATE UNIQUE INDEX "KpiAnggota_userId_studioId_key" ON "KpiAnggota"("userId", "studioId");

-- CreateIndex
CREATE INDEX "KpiCentang_studioId_tanggal_idx" ON "KpiCentang"("studioId", "tanggal");

-- CreateIndex
CREATE UNIQUE INDEX "KpiCentang_userId_indikatorId_tanggal_key" ON "KpiCentang"("userId", "indikatorId", "tanggal");

-- CreateIndex
CREATE UNIQUE INDEX "KpiCatatan_userId_studioId_tanggal_jenis_key" ON "KpiCatatan"("userId", "studioId", "tanggal", "jenis");

-- AddForeignKey
ALTER TABLE "KpiIndikator" ADD CONSTRAINT "KpiIndikator_daftarId_fkey" FOREIGN KEY ("daftarId") REFERENCES "KpiDaftar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiAnggota" ADD CONSTRAINT "KpiAnggota_daftarId_fkey" FOREIGN KEY ("daftarId") REFERENCES "KpiDaftar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiCentang" ADD CONSTRAINT "KpiCentang_indikatorId_fkey" FOREIGN KEY ("indikatorId") REFERENCES "KpiIndikator"("id") ON DELETE CASCADE ON UPDATE CASCADE;
