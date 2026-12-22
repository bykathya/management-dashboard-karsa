// Isi SOP baru studio Karsa (22 Des 2026, dari dokumen "Struktur Tim, SOP & Sistem Bonus" Kepala Circle):
// bagian PRODUKSI = SOP Kerja Art Director & Producer. Satu panduan per sub-bagian, tag = nama SOP-nya.
// Aman dijalankan ulang: panduan dengan judul + tag yang sama tidak dibuat dua kali.
// Jalankan: cd server && node scripts/sop-karsa-produksi.mjs [namaStudio]   (bawaan: Karsa)
import { PrismaClient } from '@prisma/client'
const prisma = new PrismaClient()

const CATATAN = 'Angka patokan (loudness, format file, batas laporan 2 hari, penyimpanan 3 bulan, kode order) dapat disesuaikan dengan kebiasaan studio.'
const SOP = [
  ['Alur Produksi', 'Penerimaan Brief', 'Melengkapi SOP komunikasi klien, pengelolaan akun, NDA producer, serta aset & hak cipta yang sudah ada.', [
    'Producer hanya mulai mengerjakan order yang sudah dibagikan Koordinator dan tercatat di tracker.',
    'Baca brief sampai selesai sebelum mulai: genre, referensi, durasi, mood, kegunaan, dan deadline.',
    'Kalau ada yang tidak jelas, tanyakan ke Admin maksimal 1×24 jam setelah order diterima. Producer tidak menghubungi klien secara langsung.',
    'Art Director memberi arahan kreatif (referensi sound, struktur, instrumen) sebelum produksi dimulai.',
  ]],
  ['Alur Produksi', 'Tahapan Produksi', null, [
    'Draft/sketsa: ide utama, tempo, dan struktur dasar.',
    'Review internal: draft dicek Art Director sebelum dikirim ke klien.',
    'Pengembangan: aransemen lengkap sesuai masukan.',
    'Mixing & mastering.',
    'QC final oleh Art Director.',
    'Serah file ke Admin untuk dikirim ke klien.',
  ]],
  ['Alur Produksi', 'Laporan Progres', null, [
    'Perbarui status order di tracker setiap kali pindah tahap.',
    'Kalau ada risiko terlambat, laporkan ke Koordinator paling lambat 2 hari sebelum deadline.',
    'Revisi dari klien hanya diterima lewat Admin dan dicatat di tracker.',
  ]],
  ['Quality Control', 'Tanggung Jawab QC', null, [
    'Art Director memeriksa setiap karya sebelum diserahkan ke Admin.',
    'Karya yang belum lolos QC tidak boleh dikirim ke klien.',
  ]],
  ['Quality Control', 'Checklist QC', CATATAN, [
    'Sesuai brief: genre, mood, durasi, dan referensi.',
    'Tidak ada clipping, noise, klik, atau bagian yang terpotong.',
    'Keseimbangan mix: vokal/melodi utama jelas, low end tidak berlebihan.',
    'Loudness sesuai kegunaan (patokan streaming: sekitar -14 LUFS, true peak maksimal -1 dBTP).',
    'Awal dan akhir lagu rapi (fade, tidak ada sisa suara).',
    'Kalau berupa loop, lagu harus menyambung mulus tanpa jeda.',
    'Format dan penamaan file sesuai standar.',
  ]],
  ['Quality Control', 'Hasil QC', null, [
    'Lolos: Art Director menandai "Lolos QC" di tracker.',
    'Perlu perbaikan: Art Director menulis catatan perbaikan yang jelas. Producer memperbaiki maksimal 1×24 jam, atau sesuai kesepakatan bila deadline memungkinkan.',
  ]],
  ['Standar File', 'Format File', null, [
    'Master: WAV 48 kHz / 24-bit.',
    'Preview untuk klien: MP3 320 kbps.',
    'Stems (bila dipesan): WAV per instrumen, semua mulai dari titik waktu yang sama.',
  ]],
  ['Standar File', 'Penamaan File', null, [
    'Format: KARSA_[KodeOrder]_[NamaKlien]_[JudulLagu]_v[Nomor]',
    'Contoh: KARSA_KF023_Aveline_StreamOpening_v02.wav',
    'Nomor versi naik setiap ada revisi (v01, v02, v03).',
    'File final ditambah kata FINAL di akhir nama.',
  ]],
  ['Standar File', 'Penyimpanan File', null, [
    'Semua project dan file disimpan di folder bersama studio sesuai kode order.',
    'Struktur folder: Project / Bounce / Stems / Final.',
    'Project DAW wajib disimpan minimal 3 bulan setelah order selesai untuk kebutuhan revisi.',
    'Dilarang menyimpan file klien di akun atau perangkat pribadi di luar folder studio.',
  ]],
  ['Art Direction', 'Identitas Akun', null, [
    'Setiap akun (Ko-fi, VGen, Artistree, website) memiliki panduan visual sendiri: warna, font, gaya cover, dan nada bahasa.',
    'Semua aset visual baru wajib mengikuti panduan akun tersebut.',
  ]],
  ['Art Direction', 'Aset Visual', null, [
    'Art Director membuat atau mengarahkan: cover art, thumbnail, banner toko, template konten sosmed, dan video preview.',
    'Permintaan aset dari Admin masuk lewat tracker beserta deadline-nya.',
    'Aset diperbarui minimal setiap ada perubahan harga, paket, atau event promo.',
  ]],
  ['Art Direction', 'Portofolio', null, [
    'Perbarui portofolio dan showreel per genre minimal 1 kali per bulan.',
    'Karya klien hanya boleh dipakai untuk portofolio dengan izin klien.',
  ]],
  ['Art Direction', 'Pengembangan Tim', null, [
    'Art Director membuat dan memperbarui template project DAW, preset, dan SOP produksi.',
    'Memberi masukan rutin ke producer untuk meningkatkan kualitas dan kecepatan kerja.',
    'Mengusulkan paket layanan baru ke Koordinator.',
  ]],
]

const nama = (process.argv[2] ?? 'Karsa').trim().toLowerCase()
const studio = (await prisma.studio.findMany({ where: { statusAktif: true }, select: { id: true, nama: true } })).find(s => s.nama.trim().toLowerCase() === nama)
if (!studio) { console.error(`Studio "${nama}" tidak ditemukan`); process.exit(1) }
const ada = await prisma.sopPanduan.findMany({ where: { studioId: studio.id, kategori: 'PRODUKSI' }, select: { judul: true, tag: true } })
let urutan = ada.length, baru = 0
for (const [tag, judul, ket, poin] of SOP) {
  if (ada.some(x => x.judul === judul && x.tag === tag)) continue
  await prisma.sopPanduan.create({ data: { studioId: studio.id, kategori: 'PRODUKSI', tag, judul, ket, poin: poin.join('\n'), urutan: urutan++, olehNama: 'Kepala Circle' } })
  baru++
}
console.log(`SOP-OK ${studio.nama}: ${baru} panduan baru, ${ada.length} sudah ada`)
await prisma.$disconnect()
