-- 24 Des 2026: rapikan checklist standar Workspace.
-- 1) Hapus poin standar yang dobel di satu card (simpan yang sudah dicentang / yang paling awal).
-- 2) Card aktif yang belum punya checklist umum sama sekali diberi 9 poin standar.
BEGIN;
WITH std(teks) AS (VALUES ('SKETCH'),('REVISION SKETCH'),('FINISHING'),('DELIVERED'),('APPROVE'),('KESESUAIAN BRIEF'),('KERAPIAN SK / LA'),('PEMILIHAN WARNA SESUAI TEMA'),('RENDERING SESUAI ART STYLE'))
DELETE FROM "KartuCek" a USING "KartuCek" b
WHERE a."kartuId" = b."kartuId" AND a.teks = b.teks AND a.tahap IS NULL AND b.tahap IS NULL
  AND a.teks IN (SELECT teks FROM std)
  AND (b.selesai::int > a.selesai::int OR (b.selesai = a.selesai AND b.id < a.id));
INSERT INTO "KartuCek" (id, "kartuId", tahap, teks, selesai, urutan)
SELECT gen_random_uuid()::text, k.id, NULL, s.teks, false, s.n - 1
FROM "KartuKerja" k
CROSS JOIN (VALUES (1,'SKETCH'),(2,'REVISION SKETCH'),(3,'FINISHING'),(4,'DELIVERED'),(5,'APPROVE'),(6,'KESESUAIAN BRIEF'),(7,'KERAPIAN SK / LA'),(8,'PEMILIHAN WARNA SESUAI TEMA'),(9,'RENDERING SESUAI ART STYLE')) AS s(n, teks)
WHERE k."arsipPada" IS NULL
  AND NOT EXISTS (SELECT 1 FROM "KartuCek" c WHERE c."kartuId" = k.id AND (c.tahap IS NULL OR c.tahap NOT LIKE 'REV:%'));
COMMIT;
