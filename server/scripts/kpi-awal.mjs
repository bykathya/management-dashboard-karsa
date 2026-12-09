// Isi awal KPI Admin Karsa Circle (9 Des 2026), sesuai kerangka yang disetujui Kepala Circle.
// Membuat daftar indikator per studio dan memasang siapa yang punya KPI. Aman dijalankan ulang: daftar yang namanya
// sudah ada di studio itu tidak dibuat lagi, dan orang yang sudah punya KPI di studio itu tidak dipindah.
// Pakai: node scripts/kpi-awal.mjs            → hanya menampilkan rencana (tidak menulis)
//        node scripts/kpi-awal.mjs --jalan    → menulis ke database
import 'dotenv/config'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

const JALAN = process.argv.includes('--jalan')
const H = (teks, kelompok, x = {}) => ({ teks, kelompok, frekuensi: 'HARIAN', ...x })
const M = (teks, x = {}) => ({ teks, kelompok: null, frekuensi: 'MINGGUAN', ...x })
const ORDER_HARI = { otomatis: 'ORDER_HARI', nominal: 40 }
const ORDER_MINGGU = { otomatis: 'ORDER_MINGGU', nominal: 250 }

const ADMIN = {
  nama: 'Admin',
  indikator: [
    H('1–2 potential di VGen / Twitter', 'Order & klien'),
    H('Set brief di hari masuk order', 'Order & klien'),
    H('Update order', 'Order & klien'),
    H('Follow up klien lama / potential / warm leads min. 1', 'Order & klien'),
    H('New orders $40 per hari', 'Order & klien', ORDER_HARI),
    H('Reply 10 tweet', 'X (Twitter)'),
    H('Balas reply di post pribadi maks. 1 jam', 'X (Twitter)'),
    H('Balas DM maks. 2 jam', 'X (Twitter)'),
    H('Koneksi dengan 2 VTuber (reply/DM)', 'X (Twitter)'),
    H('Post tweet min. 1x sehari', 'X (Twitter)'),
    H('Riset 1 akun market / illustrator lain', 'Riset'),
    M('Post showcase/hasil karya 2x'),
    M('Post thread 1x'),
    M('Riset akun & market masing-masing 5'),
    M('Mendapat 1K impression min. 2 tweet'),
    M('Asseting PNGTuber+'),
    M('New orders $250', ORDER_MINGGU),
  ],
}
const adminPm = (grup) => ({
  nama: 'Admin + PM',
  indikator: [
    H('Bagikan timeline artist pagi (template pembagian timeline)', 'Project Manager'),
    H('Kirim update project ke grup "PM TO ADMIN"', 'Project Manager'),
    H('Follow up freelance jam 11.00', 'Project Manager'),
    H('Follow up freelance jam 16.00', 'Project Manager'),
    H('Follow up freelance jam 20.00', 'Project Manager'),
    H('Update fee lemparan freelance di Daily Sheet', 'Project Manager'),
    H(`React ✅ update order di grup "${grup}"`, 'Project Manager'),
    H('Laporan sore: DONE UPDATE & UPDATE LATER', 'Project Manager'),
    H('Update Trello & foldering sesuai format', 'Project Manager'),
    H('Set brief di hari masuk order', 'Admin'),
    H('Balas DM maks. 2 jam', 'Admin'),
    H('Follow up klien lama / potential min. 1', 'Admin'),
    H('New orders $40 per hari', 'Admin', ORDER_HARI),
    M('Tidak ada order lewat deadline minggu ini', { otomatis: 'TANPA_TELAT' }),
    M('Timeline semua artist terbagi tiap hari kerja'),
    M('Semua fee lemparan freelance tercatat'),
    M('Evaluasi timeline & kendala tim'),
    M('Post showcase/hasil karya 2x'),
    M('New orders $250', ORDER_MINGGU),
  ],
})
const SMS = {
  nama: 'Social Media Specialist + Admin Market',
  ketentuan: [
    'Checklist di bawah 80% tanpa alasan jelas dicatat sebagai catatan evaluasi, dan task wajib diselesaikan paling lambat keesokan harinya.',
    'Jika terjadi 2 kali dalam 1 minggu, dilakukan evaluasi bersama supervisor dan disusun rencana perbaikan.',
    'Jika tidak ada perbaikan, masuk masa pemantauan selama 1 minggu dengan target checklist minimal 90% setiap hari dan laporan progres harian ke supervisor.',
    'Jika target masa pemantauan tidak tercapai, dilakukan evaluasi formal yang berpengaruh pada penilaian kinerja.',
  ].join('\n'),
  indikator: [
    H('1–2 potential di VGen / Twitter', 'Order & klien'),
    H('Tangani dan catat semua inquiry, termasuk konten yang membawanya', 'Order & klien'),
    H('Set brief di hari masuk order', 'Order & klien'),
    H('Update order', 'Order & klien'),
    H('Follow up calon klien sesuai jadwal (klien lama, potential, warm leads min. 1)', 'Order & klien'),
    H('New orders $40 per hari', 'Order & klien', ORDER_HARI),
    H('Post min. 1x sehari sesuai content calendar, konten jualan ada CTA (pricelist, slot open, atau DM)', 'Karya & Traction'),
    H('Sebarkan konten ke Reddit atau Discord kalau relevan', 'Karya & Traction'),
    H('Kembangkan minimal 1 ide konten', 'Karya & Traction'),
    H('15 interaksi berkualitas, termasuk reply 10 tweet', 'Branding & Engagement'),
    H('Balas reply di post pribadi maks. 1 jam', 'Branding & Engagement'),
    H('Balas DM maks. 2 jam', 'Branding & Engagement'),
    H('Koneksi dengan 2 VTuber (reply/DM)', 'Branding & Engagement'),
    H('Pantau respons konten yang sudah terbit', 'Branding & Engagement'),
    H('Riset 1 akun market atau illustrator lain, catat 1 tren yang bisa jadi konten', 'Riset'),
    M('Susun content plan mingguan'),
    M('Post di X min. 5, termasuk 2 showcase atau hasil karya dan 1 thread'),
    M('Catat impresi tiap konten dan pertumbuhan follower, min. 2 tweet tembus 1K impression'),
    M('Min. 85 interaksi berkualitas dari postingan harian (reply dan DM audiens)'),
    M('Riset 5 akun dan 5 market, pantau 2 sampai 3 kompetitor, catat 3 insight untuk konten'),
    M('Evaluasi 3 konten terbaik beserta polanya, lalu tetapkan 2 benchmark strategi minggu depan'),
    M('Selesaikan weekly report setiap Sabtu'),
    M('New orders $250', ORDER_MINGGU),
  ],
}

// studio (nama) → [daftar, [nama orang]]
const RENCANA = [
  ['Karsa', [[ADMIN, ['Hendrian', 'Nabella']]]],
  ['Kitara', [[ADMIN, ['Afi']]]],
  ['LKID', [[ADMIN, ['Adhyasta']], [adminPm('LK WORKFLOW'), ['Aulia']]]],
  ['Sorai', [[adminPm('SORAI WORKFLOW'), ['Nurul']], [SMS, ['Aurel']]]],
  ['Printa Plazza', [[ADMIN, ['Alifia']]]],
]

console.log(JALAN ? 'MODE TULIS' : 'MODE RENCANA (tambahkan --jalan untuk menulis)')
for (const [namaStudio, isi] of RENCANA) {
  const studio = (await prisma.studio.findMany({ where: { nama: { contains: namaStudio, mode: 'insensitive' }, statusAktif: true }, select: { id: true, nama: true } })).find(s => s.nama.trim().toLowerCase() === namaStudio.toLowerCase())
  if (!studio) { console.log(`! Studio "${namaStudio}" tidak ditemukan, dilewati`); continue }
  const peran = await prisma.userRole.findMany({ where: { studioId: studio.id, roleType: { not: 'DIGNITY' }, user: { statusAktif: true } }, select: { user: { select: { id: true, nama: true } } } })
  for (const [d, orang] of isi) {
    let daftar = await prisma.kpiDaftar.findFirst({ where: { studioId: studio.id, nama: d.nama } })
    if (daftar) console.log(`= ${studio.nama}: daftar "${d.nama}" sudah ada`)
    else {
      console.log(`+ ${studio.nama}: daftar "${d.nama}" (${d.indikator.length} indikator${d.ketentuan ? ', dengan ketentuan evaluasi' : ''})`)
      if (JALAN) daftar = await prisma.kpiDaftar.create({ data: { studioId: studio.id, nama: d.nama, ketentuan: d.ketentuan ?? null, indikator: { create: d.indikator.map((x, i) => ({ ...x, urutan: i })) } } })
    }
    for (const nama of orang) {
      const cocok = [...new Map(peran.map(p => [p.user.id, p.user])).values()].filter(u => u.nama.toLowerCase().includes(nama.toLowerCase()))
      if (cocok.length !== 1) { console.log(`! ${studio.nama}: "${nama}" ${cocok.length ? 'lebih dari satu yang cocok' : 'tidak ditemukan'}, dilewati`); continue }
      const u = cocok[0]
      const sudah = await prisma.kpiAnggota.findUnique({ where: { userId_studioId: { userId: u.id, studioId: studio.id } } })
      if (sudah) { console.log(`= ${studio.nama}: ${u.nama} sudah punya KPI`); continue }
      console.log(`+ ${studio.nama}: ${u.nama} → ${d.nama}`)
      if (JALAN && daftar) await prisma.kpiAnggota.create({ data: { userId: u.id, studioId: studio.id, daftarId: daftar.id } })
    }
  }
}
await prisma.$disconnect()
