-- CreateTable
CREATE TABLE "FreelanceTautan" (
    "id" TEXT NOT NULL,
    "studioId" TEXT NOT NULL,
    "talentEksternalId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FreelanceTautan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FreelanceTautan_token_key" ON "FreelanceTautan"("token");

-- CreateIndex
CREATE UNIQUE INDEX "FreelanceTautan_studioId_talentEksternalId_key" ON "FreelanceTautan"("studioId", "talentEksternalId");
