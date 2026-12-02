-- CreateTable
CREATE TABLE "PengaturanKurs" (
    "id" TEXT NOT NULL DEFAULT 'utama',
    "kurs" DOUBLE PRECISION NOT NULL,
    "diubahOleh" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PengaturanKurs_pkey" PRIMARY KEY ("id")
);
