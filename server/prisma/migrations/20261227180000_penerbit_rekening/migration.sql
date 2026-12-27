-- Invoice PH bulanan (27 Des 2026): info transfer terstruktur + alamat studio di kop invoice
ALTER TABLE "PengaturanInvoice" ADD COLUMN "alamat" TEXT;
ALTER TABLE "PengaturanInvoice" ADD COLUMN "namaBank" TEXT;
ALTER TABLE "PengaturanInvoice" ADD COLUMN "nomorRekening" TEXT;
ALTER TABLE "PengaturanInvoice" ADD COLUMN "atasNama" TEXT;
