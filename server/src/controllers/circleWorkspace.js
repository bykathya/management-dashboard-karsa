// WORKSPACE PM & PH (22 Des 2026, konsep "Konsep PM & PH Sorai" disetujui pemilik). Papan card ala Trello per studio yang
// dinyalakan (Studio.fiturWorkspace). Pengelola (Koordinator, Secondline, Admin Market) mengatur semua card. Illustrator
// (anggota lain) melihat papan, membuka brief, dan mengerjakan card miliknya: centang checklist, kirim ke approval, kirim
// hasil revisi, Mark as Done. Tidak ada angka uang di modul ini. Progres order Daily Sheet ikut tahap card (orderId).
import prisma from '../prisma.js'
import { langkahKartu, TANDA_LANGKAH, jenisMusik } from '../utils/langkahMusik.js'
import { studioBolehDilihat, peranStudio } from './circle.js'
import { anggotaStudio } from '../utils/penugasanDb.js'
import { tahapProgres } from './circleDailySheet.js'
import { unlink } from 'fs/promises'
import path from 'path'
import fs from 'fs'
import { fileURLToPath } from 'url'
import { kartuKerjaDir, sumberDir, MAKS_GAMBAR, adalahAudio, MAKS_VIDEO } from '../middleware/upload.js'
import { randomBytes, createHmac, timingSafeEqual } from 'crypto'
import { kirimPush } from '../utils/webPush.js'
import { uraiPdf, uraiPdfGuide } from '../utils/uraiPdf.js'
import { pengelolaStudio } from '../utils/pengingatDb.js'
import { lingkupStudio, whereFreelancerTerlihat } from '../utils/freelancer.js'

const gagal = (res, kode, pesan) => res.status(kode).json({ success: false, message: pesan })
const wrap = (fn) => async (req, res) => { try { await fn(req, res) } catch (e) { console.error('[workspace]', e?.message); gagal(res, 500, 'Terjadi kesalahan, coba lagi') } }
const teks = (v, n) => { const t = String(v ?? '').trim(); return t ? t.slice(0, n) : null }
const tanggalSah = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s ?? '')) ? s : null)
const hariIniWib = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10)
const tautanSah = (v) => { const t = teks(v, 500); return t && /^https?:\/\//i.test(t) ? t : null }

export const TAHAP_KERJA = ['SKETCH', 'LINEART', 'BASE', 'RENDER']
export const TAHAP = ['TODO', ...TAHAP_KERJA, 'TUNGGU', 'REVISI', 'APPROVED', 'DONE']
export const NAMA_TAHAP = { TODO: 'To Do', SKETCH: 'Sketch', LINEART: 'Line Art', BASE: 'Base Color', RENDER: 'Rendering', TUNGGU: 'Waiting for Approval', REVISI: 'Revision', APPROVED: 'Final di-approve', DONE: 'Done' }
// ALUR OTOMATIS DENGAN TAHAP SENDIRI (29 Des 2026, Kepala Circle): tiap studio boleh mengganti nama tahap dan menyusun tahap kerjanya
// sendiri (tambah, hapus, urutan), tapi alurnya tetap otomatis: Mulai → tahap kerja 1 → Kirim → Approve → tahap kerja berikutnya → … →
// Final di-approve → Done. Tahap kerja baru memakai kunci acak (K…); card.tahap / tahapKerja / revisi.tahap / lampiran.tahap = kunci itu.
const STATUS_TETAP = ['TODO', 'TUNGGU', 'REVISI', 'APPROVED', 'DONE']
export const adalahKerja = (t) => !!t && !STATUS_TETAP.includes(t)
const ALUR_BAWAAN = { nama: Object.fromEntries(STATUS_TETAP.map(t => [t, NAMA_TAHAP[t]])), kerja: TAHAP_KERJA.map(t => ({ kunci: t, nama: NAMA_TAHAP[t] })), lama: {} }
function alurSah(v) {
  const x = v && typeof v === 'object' ? v : {}
  const nama = Object.fromEntries(STATUS_TETAP.map(t => [t, teks(x.nama?.[t], 40) ?? NAMA_TAHAP[t]]))
  const lihat = new Set(), kerja = []
  for (const c of Array.isArray(x.kerja) ? x.kerja.slice(0, 20) : []) {
    const kunci = String(c?.kunci ?? ''), n = teks(c?.nama, 40)
    if (!/^(SKETCH|LINEART|BASE|RENDER|K[a-z0-9]{6})$/.test(kunci) || !n || lihat.has(kunci)) continue
    lihat.add(kunci); kerja.push({ kunci, nama: n })
  }
  const lama = Object.fromEntries(Object.entries(x.lama ?? {}).filter(([k, n]) => /^K[a-z0-9]{6}$/.test(k) && typeof n === 'string').slice(0, 100).map(([k, n]) => [k, n.slice(0, 40)]))
  return kerja.length ? { nama, kerja, lama } : ALUR_BAWAAN
}
async function alurStudio(studioId) {
  const st = await prisma.studio.findUnique({ where: { id: studioId }, select: { tahapWs: true } })
  const al = alurSah(st?.tahapWs), urut = al.kerja.map(c => c.kunci)
  const peta = { ...NAMA_TAHAP, ...al.lama, ...al.nama, ...Object.fromEntries(al.kerja.map(c => [c.kunci, c.nama])) }
  return { ...al, urut, nm: (t) => peta[t] ?? t ?? '', kirim: { nama: peta, kerja: al.kerja } }
}
export const MAKS_REVISI = 4 // per tahap (keputusan pemilik 22 Des 2026)
const ARSIP_SETELAH_JAM = 24
const JENIS_AKSI = { mulai: 'MULAI', kirim: 'KIRIM', kirimRevisi: 'KIRIM', approve: 'APPROVE', revisi: 'REVISI', done: 'DONE', pindah: 'PINDAH' }

// Progres Daily Sheet dari tahap card
export const progresDariTahap = (t) => (t === 'DONE' ? 'DONE' : t === 'TODO' ? 'WAITLIST' : t === 'REVISI' ? 'REVISI' : 'WIP')

async function namaSaya(req) { return (await prisma.user.findUnique({ where: { id: req.user.id }, select: { nama: true } }))?.nama ?? null }

// Hak akses: { lihat, kelola }. Studio wajib menyalakan fiturWorkspace.
export async function akses(req, res, studioId) {
  if (!studioId) { gagal(res, 422, 'studioId wajib diisi'); return null }
  const st = await prisma.studio.findUnique({ where: { id: studioId }, select: { fiturWorkspace: true } })
  if (!st?.fiturWorkspace) { gagal(res, 404, 'Workspace belum aktif untuk studio ini'); return null }
  if (!(await studioBolehDilihat(req, studioId))) { gagal(res, 403, 'Bukan studio dalam wewenangmu'); return null }
  const p = await peranStudio(req, studioId)
  return { kelola: (p.manajer && !p.lihatSaja) || p.artDirector, lihatSaja: p.lihatSaja, artDirector: p.artDirector }
}
async function kartuDanAkses(req, res, id) {
  const k = await prisma.kartuKerja.findUnique({ where: { id }, include: { jadwal: true } })
  if (!k) { gagal(res, 404, 'Card tidak ditemukan'); return [] }
  const a = await akses(req, res, k.studioId); if (!a) return []
  return [k, a]
}
// Card milik illustrator: pemegang card, atau dijadwalkan untuknya hari ini / nanti
const semuaIlus = (k) => [k.illustratorId, ...(k.illustratorLain ?? [])].filter(Boolean)
// KOLOM SENDIRI (27 Des 2026, Karsa): studio boleh punya kolom persis Trello. Tiap kolom menunjuk satu tahap bawaan
// (TODO/…/DONE) supaya Daily Sheet, Archive, dan Timeline tetap jalan. Card menyimpan nama kolomnya di KartuKerja.kolom.
const kolomDari = (t) => (t === 'APPROVED' ? 'DONE' : t)
export function kolomSah(v) {
  if (!Array.isArray(v)) return null
  const lihat = new Set(), hasil = []
  for (const x of v.slice(0, 30)) {
    const nama = teks(x?.nama, 40); if (!nama || lihat.has(nama.toUpperCase())) continue
    lihat.add(nama.toUpperCase()); hasil.push({ nama, tahap: TAHAP.includes(x?.tahap) && x.tahap !== 'APPROVED' ? x.tahap : 'TODO' })
  }
  return hasil.length ? hasil : null
}
function templateSah(v) {
  if (!Array.isArray(v)) return null
  const hasil = v.slice(0, 50).map(x => ({ judul: teks(x?.judul, 200), jenis: teks(x?.jenis, 80), brief: teks(x?.brief, 6000) })).filter(x => x.judul)
  return hasil.length ? hasil : null
}
// Tampilan papan (29 Des 2026, masukan tim): warna latar kolom dan isi card, sama untuk semua orang di studio
const LATAR_WS = ['pink', 'biru', 'hijau', 'oranye', 'ungu']
function tampilSah(v) {
  const x = v && typeof v === 'object' ? v : {}
  return { latar: LATAR_WS.includes(x.latar) ? x.latar : null, cover: x.cover !== false, akun: x.akun !== false, orang: x.orang !== false, deadline: x.deadline !== false }
}
async function kolomStudio(studioId) {
  const st = await prisma.studio.findUnique({ where: { id: studioId }, select: { kolomWs: true, templateWs: true, jenisWs: true, tampilWs: true } })
  return { kolom: kolomSah(st?.kolomWs), template: templateSah(st?.templateWs) ?? [], musik: st?.jenisWs === 'MUSIK', tampil: tampilSah(st?.tampilWs) }
}
// Kolom bawaan (studio yang belum mengatur kolom sendiri): satu kolom per tahap; Final di-approve ikut kolom Done
export const KOLOM_BAWAAN = TAHAP.filter(t => t !== 'APPROVED').map(t => ({ nama: NAMA_TAHAP[t], tahap: t }))
// Kolom tempat card tampil: kolom tersimpan bila masih ada, kalau tidak kolom pertama yang tahapnya sama
export function kolomKartu(daftar, k) {
  if (!daftar) return null
  if (k.kolom && daftar.some(c => c.nama === k.kolom)) return k.kolom
  const t = kolomDari(k.tahap)
  const sama = daftar.filter(c => c.tahap === t)
  // card order PH (dari Form PH / Daily Sheet) masuk kolom yang namanya memuat "PH" bila ada
  return ((k.pelemparNama ? sama.find(c => /\bPH\b/i.test(c.nama)) : null) ?? sama.find(c => !/\bPH\b/i.test(c.nama)) ?? sama[0] ?? daftar.find(c => c.tahap !== 'DONE' && t !== 'DONE') ?? daftar[0]).nama
}
// 29 Des 2026 (Kepala Circle): di studio musik, card yang dilempar ke freelance punya papan sendiri dengan kolom ini,
// tidak tampil di Workspace, dan tidak bisa dilihat producer (hanya pengelola: admin, koordinator, Art Director)
export const KOLOM_FREELANCE = [{ nama: 'Brief', tahap: 'TODO' }, { nama: 'Dikerjakan freelance', tahap: 'RENDER' }, { nama: 'Waiting for Approval', tahap: 'TUNGGU' }, { nama: 'Revisi', tahap: 'REVISI' }, { nama: 'Done', tahap: 'DONE' }]
const adaFreelance = (k, fl) => !!k.freelanceId || (fl?.get(k.orderId)?.length ?? 0) > 0
const kolomUntuk = (ks, k, fl) => (ks.musik && adaFreelance(k, fl) ? KOLOM_FREELANCE : ks.kolom)
const milik = (k, userId, hari = hariIniWib()) => semuaIlus(k).includes(userId) || (k.jadwal ?? []).some(j => j.userId === userId && j.tanggal >= hari)

// Notifikasi HP/laptop (23 Des 2026). ke = 'pengelola' (Koordinator/Secondline/Admin Market studio) atau daftar userId. Tidak menunggu, tidak melempar.
// 'semua' = seluruh anggota studio; 'ilus' = pemegang card + yang dijadwalkan hari ini/nanti
function pushKartu(k, ke, judul, isi, kecuali = null) {
  ;(async () => {
    const ids = ke === 'pengelola' ? await pengelolaStudio(k.studioId)
      : ke === 'semua' ? [...(await anggotaStudio(k.studioId)).keys()]
      : ke === 'ilus' ? [...semuaIlus(k), ...(await prisma.kartuJadwal.findMany({ where: { kartuId: k.id, tanggal: { gte: hariIniWib() } }, select: { userId: true } })).map(j => j.userId)]
      : ke
    await kirimPush(ids.filter(x => x && x !== kecuali), { judul, isi, url: `/?kartu=${k.id}`, tag: `kartu-${k.id}` })
  })().catch(() => {})
}
const PUSH_AKSI = { kirim: ['pengelola', 'Hasil dikirim, perlu dicek'], kirimRevisi: ['pengelola', 'Hasil revisi dikirim, perlu dicek'], approve: ['ilus', 'Di-approve'], revisi: ['ilus', 'Perlu revisi'] }
// Geser manual: ke Tunggu approval = kabari pengelola; ke tahap lain = kabari illustrator
const pushPindah = (t) => t === 'TUNGGU' ? ['pengelola', 'Card menunggu approval'] : t === 'REVISI' ? ['ilus', 'Perlu revisi'] : ['ilus', 'Card dipindah']
// Cover card (23 Des 2026): cover pilihan admin → gambar hasil terbaru → gambar moodboard pertama
const LAMPIRAN_COVER = { berkas: { not: null }, OR: [{ cover: true }, { jenis: { in: ['HASIL', 'MOODBOARD'] } }] }
function pilihCover(l = []) {
  const ada = l.filter(x => x.berkas && !String(x.mime ?? '').startsWith('video/'))
  return (ada.find(x => x.cover) ?? ada.find(x => x.jenis === 'HASIL') ?? [...ada].filter(x => x.jenis === 'MOODBOARD').sort((a, b) => (a.urutan ?? 0) - (b.urutan ?? 0))[0])?.id ?? null
}
// Checklist standar semua card, PH maupun order market (24 Des 2026, keputusan Kepala Circle). Tanpa poin khusus per tahap.
export const CEK_STANDAR = ['SKETCH', 'REVISION SKETCH', 'FINISHING', 'DELIVERED', 'APPROVE', 'KESESUAIAN BRIEF', 'KERAPIAN SK / LA', 'PEMILIHAN WARNA SESUAI TEMA', 'RENDERING SESUAI ART STYLE']
const cekStandar = () => ({ create: CEK_STANDAR.map((teks, urutan) => ({ teks, tahap: null, urutan })) })
// Studio musik (28 Des 2026): card aktif tanpa checklist tahapan → dibuatkan dari jenisnya (lihat utils/langkahMusik.js)
async function pastikanLangkah(studioId, kartuId = null) {
  const kartu = await prisma.kartuKerja.findMany({ where: { studioId, arsipPada: null, ...(kartuId ? { id: kartuId } : {}), cek: { none: { tahap: TANDA_LANGKAH } } }, select: { id: true, jenis: true, jenisKerja: true } })
  const data = kartu.flatMap(k => langkahKartu(k).map((teks, urutan) => ({ kartuId: k.id, tahap: TANDA_LANGKAH, teks, urutan })))
  if (data.length) await prisma.kartuCek.createMany({ data })
}
async function catat(kartuId, teksRiwayat, olehNama, jenis = null, olehId = null) { await prisma.kartuRiwayat.create({ data: { kartuId, teks: teksRiwayat.slice(0, 300), olehNama, jenis, olehId } }) }

// Samakan progres order Daily Sheet dengan tahap card (bila card terhubung order)
async function sinkronOrder(k, tahapBaru) {
  if (!k.orderId) return
  const o = await prisma.orderProduksi.findUnique({ where: { id: k.orderId }, select: { id: true, studioId: true, status: true, progresSheet: true } })
  if (!o || o.status === 'BATAL') return
  const progres = progresDariTahap(tahapBaru)
  if (o.progresSheet === progres) return
  const { tahap, status } = await tahapProgres(o.studioId, progres)
  await prisma.orderProduksi.update({ where: { id: o.id }, data: { progresSheet: progres, status, tahapId: tahap?.id ?? null, subStatus: tahap?.nama ?? null, tanggalSelesai: progres === 'DONE' ? new Date() : null } })
}

// Card Done lebih dari 24 jam → masuk Archive (dijalankan saat papan dimuat)
async function arsipkan(studioId) {
  const batas = new Date(Date.now() - ARSIP_SETELAH_JAM * 3600000)
  await prisma.kartuKerja.updateMany({ where: { studioId, tahap: 'DONE', arsipPada: null, selesaiPada: { lte: batas } }, data: { arsipPada: new Date() } })
}

// Approve terakhir dalam 24 jam (untuk kolom Timeline Done di Tugas illustrator)
const approveTerakhir = (k) => {
  // Hanya approve atas hasil yang DIKIRIM di hari yang sama (WIB). Approve pagi atas kiriman kemarin tidak dihitung,
  // supaya card yang baru dijadwalkan hari ini untuk tahap berikutnya tidak langsung masuk Timeline Done.
  const batas = Date.now() - 24 * 3600000
  const tgl = (d) => new Date(new Date(d).getTime() + 7 * 3600000).toISOString().slice(0, 10)
  const rw = (k.riwayat ?? []).slice().sort((x, y) => new Date(y.createdAt) - new Date(x.createdAt))
  const r = rw.find(x => x.jenis === 'APPROVE' && new Date(x.createdAt).getTime() >= batas
    && rw.some(y => y.jenis === 'KIRIM' && new Date(y.createdAt) < new Date(x.createdAt) && tgl(y.createdAt) === tgl(x.createdAt)))
  return r ? r.createdAt : null
}

const ringkas = (k, tim) => {
  const revAktif = k.revisi.find(r => r.status !== 'SELESAI')
  const kunci = k.tahap === 'REVISI' && revAktif ? 'REV:' + revAktif.id : (k.tahapKerja ?? k.tahap)
  const cekTahap = k.cek.filter(c => c.tahap === kunci)
  const dasar = kunci.startsWith('REV:') ? cekTahap : k.cek.filter(c => !String(c.tahap ?? '').startsWith('REV:') && c.tahap !== TANDA_LANGKAH)
  const langkah = k.cek.filter(c => c.tahap === TANDA_LANGKAH).sort((x, y) => x.urutan - y.urutan)
  return {
    id: k.id, judul: k.judul, jenis: k.jenis, jenisKerja: k.jenisKerja ?? null, akunNama: k.akunNama, pelemparNama: k.pelemparNama, tahap: k.tahap, tahapKerja: k.tahapKerja, kolom: k.kolom ?? null,
    illustratorId: k.illustratorId, illustratorLain: k.illustratorLain ?? [], freelanceId: k.freelanceId ?? null, freelanceFee: k.freelanceFee ?? null, illustrator: semuaIlus(k).map(u => tim.get(u)).filter(Boolean).join(' & ') || null, deadline: k.deadline, perluDicek: k.perluDicek, briefDiubahPada: k.briefDiubahPada,
    cek: [dasar.filter(c => c.selesai).length, dasar.length], langkah: langkah.length ? { selesai: langkah.filter(c => c.selesai).length, jumlah: langkah.length, berikut: langkah.find(c => !c.selesai)?.teks ?? null } : null, revisiAktif: revAktif ? { ke: revAktif.ke, tahap: revAktif.tahap } : null,
    revisiSelesai: k.revisi.filter(r => r.status === 'SELESAI').length, jmlRevisi: k.revisi.length, lampiran: k._count?.lampiran ?? 0, cover: pilihCover(k.lampiran), orderId: k.orderId, catatanImpor: k.catatanImpor,
    jadwal: k.jadwal.map(j => ({ tanggal: j.tanggal, userId: j.userId, nama: tim.get(j.userId) ?? null, target: j.target, step: j.step ?? null })), approvePada: approveTerakhir(k), pindahPada: [...(k.riwayat ?? [])].filter(r => r.jenis === 'PINDAH').map(r => r.createdAt).sort((x, y) => new Date(y) - new Date(x))[0] ?? null, selesaiPada: k.selesaiPada, urutan: k.urutan, diubah: k.updatedAt,
  }
}

// GET /api/circle/ws?studioId
export const papan = wrap(async (req, res) => {
  const { studioId } = req.query
  const a = await akses(req, res, studioId); if (!a) return
  await arsipkan(studioId)
  if ((await kolomStudio(studioId)).musik) await pastikanLangkah(studioId)
  const [kartu, timMap, akun] = await Promise.all([
    prisma.kartuKerja.findMany({ where: { studioId, arsipPada: null }, orderBy: [{ urutan: 'asc' }, { createdAt: 'desc' }], include: { cek: true, revisi: true, jadwal: true, riwayat: { where: { jenis: { in: ['APPROVE', 'KIRIM', 'PINDAH'] }, createdAt: { gte: new Date(Date.now() - 48 * 3600000) } }, select: { jenis: true, createdAt: true } }, lampiran: { where: LAMPIRAN_COVER, orderBy: { createdAt: 'desc' }, select: { id: true, cover: true, berkas: true, jenis: true, urutan: true, mime: true } }, _count: { select: { lampiran: true } } } }),
    anggotaStudio(studioId),
    prisma.akunProduksi.findMany({ where: { studioId, NOT: { namaAkun: 'Order Internal' } }, select: { namaAkun: true }, orderBy: { namaAkun: 'asc' } }),
  ])
  const tim = [...timMap].map(([id, nama]) => ({ id, nama })).sort((x, y) => x.nama.localeCompare(y.nama, 'id'))
  const ks = await kolomStudio(studioId)
  const fl = await freelancePerOrder(kartu.map(k => k.orderId).filter(Boolean))
  const flNama = await namaFreelance(kartu.map(k => k.freelanceId).filter(Boolean))
  // Order Daily Sheet yang belum punya card (untuk menghubungkan card hasil impor Trello / card manual)
  const terhubung = new Set(kartu.map(k => k.orderId).filter(Boolean))
  const orderBebas = a.kelola ? (await prisma.orderProduksi.findMany({ where: { studioId, status: { not: 'BATAL' }, OR: [{ progresSheet: { not: 'DONE' } }, { progresSheet: null, status: { not: 'SELESAI' } }], kartuKerja: { is: null } }, select: { id: true, klien: true, kategori: true, judul: true, tanggalMasuk: true }, orderBy: { tanggalMasuk: 'desc' }, take: 200 }))
    .filter(o => !terhubung.has(o.id)).map(o => ({ id: o.id, label: `${o.klien} - ${o.kategori ?? o.judul}`, tanggal: o.tanggalMasuk })) : []
  const kartuBoleh = ks.musik && !a.kelola ? kartu.filter(k => !adaFreelance(k, fl)) : kartu
  return res.json({ success: true, data: { kelola: a.kelola, saya: req.user.id, hariIni: hariIniWib(), tim, orderBebas, akun: [...new Set(akun.map(x => x.namaAkun))], maksRevisi: MAKS_REVISI, musik: ks.musik, kolomFl: ks.musik ? KOLOM_FREELANCE : null, kolomWs: ks.kolom, templateWs: a.kelola ? ks.template : [], tampilWs: ks.tampil, alur: (await alurStudio(studioId)).kirim,
    kartu: kartuBoleh.map(k => ({ ...ringkas(k, timMap), kolom: kolomKartu(kolomUntuk(ks, k, fl), k), milikSaya: milik(k, req.user.id), freelance: gabungFl(fl.get(k.orderId), k, flNama) })) } })
})

// GET /api/circle/ws/kartu/:id
export const detail = wrap(async (req, res) => {
  const [k0, a] = await kartuDanAkses(req, res, req.params.id); if (!k0) return
  // Card lama tanpa checklist diisi sekali lewat skrip server/scripts/cek-standar.sql (bukan saat dibuka: bisa dobel karena dibuka beberapa kali bersamaan)
  const k = await prisma.kartuKerja.findUnique({ where: { id: k0.id }, include: {
    cek: { orderBy: [{ urutan: 'asc' }] }, notes: { orderBy: { createdAt: 'desc' } }, revisi: { orderBy: { createdAt: 'desc' } }, jadwal: { orderBy: { tanggal: 'asc' } },
    riwayat: { orderBy: { createdAt: 'desc' }, take: 40 }, lampiran: { orderBy: [{ urutan: 'asc' }, { createdAt: 'desc' }], select: { id: true, nama: true, url: true, jenis: true, catatan: true, cover: true, diBrief: true, revisiId: true, tahap: true, olehNama: true, olehId: true, createdAt: true, berkas: true, urutan: true, mime: true } }, _count: { select: { lampiran: true } } } })
  const tim = await anggotaStudio(k.studioId)
  const flDetail = gabungFl((await freelancePerOrder(k.orderId ? [k.orderId] : [])).get(k.orderId), k, await namaFreelance(k.freelanceId ? [k.freelanceId] : []))
  const ks = await kolomStudio(k.studioId)
  const flCard = ks.musik && flDetail.length > 0
  if (flCard && !a.kelola) return gagal(res, 403, 'Card freelance hanya bisa dibuka admin dan koordinator')
  const kolomIni = flCard ? KOLOM_FREELANCE : ks.kolom
  return res.json({ success: true, data: { ...ringkas(k, tim), kolom: kolomKartu(kolomIni, k), kolomWs: kolomIni, papanFreelance: flCard, arsip: !!k.arsipPada, alur: (await alurStudio(k.studioId)).kirim, musik: ks.musik, freelance: flDetail, kelola: a.kelola, milikSaya: milik(k, req.user.id),
    hargaPh: a.kelola ? k.hargaPh : null, // uang hanya untuk pengelola unit
    briefDetail: k.briefDetail, briefSize: k.briefSize, briefSource: k.briefSource, briefTalent: k.briefTalent, palet: k.palet ? k.palet.split(',') : [], driveUrl: k.driveUrl, trelloUrl: k.trelloUrl,
    cekDaftar: k.cek, notes: k.notes, revisiDaftar: k.revisi, riwayat: k.riwayat,
    lampiranDaftar: k.lampiran.map(({ berkas, ...l }) => ({ ...l, adaBerkas: !!berkas })) } })
})

// Harga Rupiah: '1.500.000' / 'Rp1500000' → 1500000; kosong → null; tidak sah → false
function hargaSah(v) {
  if (v === null || v === undefined || String(v).trim() === '') return null
  const n = Number(String(v).replace(/[^\d]/g, ''))
  return Number.isSafeInteger(n) && n > 0 && n <= 2_000_000_000 ? n : false
}

function isiKartu(b, lama = {}) {
  const d = {}
  if (b.judul !== undefined) { const v = teks(b.judul, 200); if (!v) return { galat: 'Judul card wajib diisi' }; d.judul = v }
  else if (!lama.id) return { galat: 'Judul card wajib diisi' }
  for (const [k, n] of [['jenis', 80], ['akunNama', 80], ['briefDetail', 6000], ['briefSize', 200], ['briefSource', 300], ['briefTalent', 300]]) if (b[k] !== undefined) d[k] = teks(b[k], n)
  // 26 Des 2026: card PH lama (dari Trello) belum punya studio pelempar → admin boleh mengisinya SEKALI (setelah itu tetap, karena dipakai Daily Sheet & invoice)
  if (b.pelemparNama !== undefined && lama.id && !lama.pelemparNama) { const v = teks(b.pelemparNama, 120); if (v) d.pelemparNama = v }
  if (b.hargaPh !== undefined) { const h = hargaSah(b.hargaPh); if (h === false) return { galat: 'Harga harus angka Rupiah yang sah' }; d.hargaPh = h }
  if (b.driveUrl !== undefined) { if (b.driveUrl && !tautanSah(b.driveUrl)) return { galat: 'Link Drive harus diawali http:// atau https://' }; d.driveUrl = tautanSah(b.driveUrl) }
  if (b.deadline !== undefined) { const t = b.deadline ? tanggalSah(b.deadline) : null; if (b.deadline && !t) return { galat: 'Deadline tidak sah' }; d.deadline = t ? new Date(t + 'T00:00:00.000Z') : null }
  return { data: d }
}

// Illustrator tambahan: anggota studio, tidak dobel dengan utama, maks 5
function ilusLain(v, tim, utama) { return [...new Set((Array.isArray(v) ? v : []).map(String))].filter(u => tim.has(u) && u !== utama).slice(0, 5) }
async function namaIlus(studioId, ids) { const tim = await anggotaStudio(studioId); return ids.map(u => tim.get(u)).filter(Boolean).join(' & ') || 'illustrator' }
// POST /api/circle/ws/kartu { studioId, judul, jenis, akunNama, illustratorId, deadline, tahap, briefDetail, cek: [teks] }
export const tambah = wrap(async (req, res) => {
  const { studioId } = req.body ?? {}
  const a = await akses(req, res, studioId); if (!a) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator yang bisa membuat card')
  const v = isiKartu(req.body); if (v.galat) return gagal(res, 422, v.galat)
  let tahap = req.body.tahap === 'TODO' || (await alurStudio(studioId)).urut.includes(req.body.tahap) ? req.body.tahap : 'TODO', kolom = null
  const ks = await kolomStudio(studioId)
  if (ks.kolom && req.body.kolom) { const c = ks.kolom.find(x => x.nama === req.body.kolom); if (!c) return gagal(res, 422, 'Kolom tidak dikenal'); kolom = c.nama; tahap = c.tahap }
  const tim = await anggotaStudio(studioId)
  const illustratorId = req.body.illustratorId && tim.has(req.body.illustratorId) ? req.body.illustratorId : null
  const illustratorLain = ilusLain(req.body.illustratorLain, tim, illustratorId)
  const cekTeks = (Array.isArray(req.body.cek) ? req.body.cek : []).map(x => teks(x, 200)).filter(Boolean).slice(0, 40)
  const nama = await namaSaya(req)
  const k = await prisma.kartuKerja.create({ data: { ...v.data, studioId, tahap, kolom, selesaiPada: tahap === 'DONE' ? new Date() : null, illustratorId, illustratorLain, dibuatOleh: nama,
    cek: cekTeks.length ? { create: cekTeks.map((t, i) => ({ teks: t, tahap: null, urutan: i })) } : cekStandar() } })
  await catat(k.id, 'Card dibuat', nama, 'BARU', req.user.id)
  if (ks.musik) await pastikanLangkah(studioId, k.id)
  pushKartu(k, 'semua', 'Card baru', k.judul, req.user.id)
  return res.status(201).json({ success: true, data: { id: k.id } })
})

// PUT /api/circle/ws/kartu/:id — ubah judul/brief/deadline/illustrator/akun (pengelola)
export const ubah = wrap(async (req, res) => {
  const [k, a] = await kartuDanAkses(req, res, req.params.id); if (!k) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator yang bisa mengubah card')
  const v = isiKartu(req.body ?? {}, k); if (v.galat) return gagal(res, 422, v.galat)
  const d = v.data
  if (req.body.illustratorId !== undefined) {
    const tim = await anggotaStudio(k.studioId)
    if (req.body.illustratorId && !tim.has(req.body.illustratorId)) return gagal(res, 422, 'Illustrator harus anggota studio ini')
    d.illustratorId = req.body.illustratorId || null
  }
  if (req.body.illustratorLain !== undefined) d.illustratorLain = ilusLain(req.body.illustratorLain, await anggotaStudio(k.studioId), d.illustratorId !== undefined ? d.illustratorId : k.illustratorId)
  if (req.body.perluDicek === false) d.perluDicek = false
  if (req.body.palet !== undefined) {
    const w = (Array.isArray(req.body.palet) ? req.body.palet : []).map(x => String(x).trim().toLowerCase()).filter(x => /^#[0-9a-f]{6}$/.test(x)).slice(0, 8)
    d.palet = w.length ? w.join(',') : null
  }
  if (req.body.orderId !== undefined) { // hubungkan / lepas order Daily Sheet
    if (req.body.orderId) {
      const o = await prisma.orderProduksi.findUnique({ where: { id: req.body.orderId }, select: { studioId: true, status: true, kartuKerja: { select: { id: true } } } })
      if (!o || o.studioId !== k.studioId || o.status === 'BATAL') return gagal(res, 422, 'Order tidak ditemukan di studio ini')
      if (o.kartuKerja && o.kartuKerja.id !== k.id) return gagal(res, 409, 'Order itu sudah punya card lain')
    }
    d.orderId = req.body.orderId || null
  }
  const briefBerubah = ['briefDetail', 'briefSize', 'briefSource', 'briefTalent', 'deadline'].some(x => d[x] !== undefined && String(d[x] ?? '') !== String(k[x] ?? ''))
  if (briefBerubah) d.briefDiubahPada = new Date()
  await prisma.kartuKerja.update({ where: { id: k.id }, data: d })
  // Jenis kerjaan (28 Des 2026): dipilih saat melempar ke freelance di studio musik → tahapan diganti mengikuti pilihan
  if (['MUSIK', 'ILUSTRASI', ''].includes(req.body.jenisKerja) && (req.body.jenisKerja || null) !== (k.jenisKerja ?? null)) {
    await prisma.kartuKerja.update({ where: { id: k.id }, data: { jenisKerja: req.body.jenisKerja || null } })
    await prisma.kartuCek.deleteMany({ where: { kartuId: k.id, tahap: TANDA_LANGKAH } })
    if ((await kolomStudio(k.studioId)).musik) await pastikanLangkah(k.studioId, k.id)
    await catat(k.id, `Jenis kerjaan: ${req.body.jenisKerja === 'ILUSTRASI' ? 'Ilustrasi' : 'Musik'}`, await namaSaya(req))
  } else if (d.jenis !== undefined && d.jenis !== k.jenis && (await kolomStudio(k.studioId)).musik) {
    // Jenis berubah: tahapan diganti mengikuti jenis baru, kecuali sudah ada tahap yang dicentang
    if (!(await prisma.kartuCek.count({ where: { kartuId: k.id, tahap: TANDA_LANGKAH, selesai: true } }))) await prisma.kartuCek.deleteMany({ where: { kartuId: k.id, tahap: TANDA_LANGKAH } })
    await pastikanLangkah(k.studioId, k.id)
  }
  const ilusBaru = [d.illustratorId !== undefined ? d.illustratorId : k.illustratorId, ...(d.illustratorLain ?? k.illustratorLain ?? [])].filter(Boolean)
  const ilusBerubah = ilusBaru.join() !== semuaIlus(k).join()
  if (ilusBerubah && ilusBaru.length) pushKartu(k, 'semua', 'Card dibagikan', `${d.judul ?? k.judul}: dikerjakan ${await namaIlus(k.studioId, ilusBaru)}`, req.user.id)
  await catat(k.id, req.body.perluDicek === false ? 'Order dicek admin' : briefBerubah ? 'Brief diubah' : 'Card diubah', await namaSaya(req), briefBerubah ? 'BRIEF' : ilusBerubah ? 'BARU' : null, req.user.id)
  return res.json({ success: true })
})

// DELETE /api/circle/ws/kartu/:id — hanya card yang belum terhubung order (mis. isian form yang iseng)
export const hapus = wrap(async (req, res) => {
  const [k, a] = await kartuDanAkses(req, res, req.params.id); if (!k) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator yang bisa menghapus card')
  // 23 Des 2026 (permintaan admin): card yang terhubung order Daily Sheet boleh dihapus; order di Daily Sheet tetap ada
  const berkas = await prisma.kartuLampiran.findMany({ where: { kartuId: k.id, berkas: { not: null } }, select: { berkas: true, jenis: true } })
  await prisma.kartuKerja.delete({ where: { id: k.id } })
  for (const l of berkas) await unlink(lokasiBerkas(l)).catch(() => {})
  return res.json({ success: true })
})

// POST /api/circle/ws/kartu/:id/aksi { aksi, tahap?, notes? }
export const aksi = wrap(async (req, res) => {
  const [k, a] = await kartuDanAkses(req, res, req.params.id); if (!k) return
  const al = await alurStudio(k.studioId), W = al.urut, nm = al.nm
  const pemilik = milik(k, req.user.id) && !a.lihatSaja
  const nama = await namaSaya(req)
  // 29 Des 2026 (masukan tim): card Archive bisa dikembalikan ke papan → aksi 'kembalikan' memakai alur 'pindah'
  const pulih = req.body?.aksi === 'kembalikan'
  if (pulih) {
    if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator yang bisa mengembalikan card dari Archive')
    if (!k.arsipPada) return gagal(res, 409, 'Card ini tidak ada di Archive')
  } else if (k.arsipPada && req.body?.aksi === 'pindah') return gagal(res, 409, 'Card ada di Archive. Kembalikan dulu ke papan.')
  const lepasArsip = pulih ? { arsipPada: null } : {}
  // 2 Jan 2027 (Kepala Circle): card yang dipindah tampil paling atas di kolom tujuannya
  const keAtas = async () => ({ urutan: ((await prisma.kartuKerja.aggregate({ where: { studioId: k.studioId, arsipPada: null }, _min: { urutan: true } }))._min.urutan ?? 0) - 1 })
  const ubahTahap = async (tahap, tahapKerja, pesan, tambahan = {}, balas = {}) => {
    await prisma.kartuKerja.update({ where: { id: k.id }, data: { tahap, tahapKerja, kolom: null, ...tambahan, ...lepasArsip, ...(await keAtas()) } })
    if (pulih) await catat(k.id, 'Dikembalikan dari Archive', nama, 'PINDAH', req.user.id)
    await sinkronOrder(k, tahap); await catat(k.id, pesan, nama, JENIS_AKSI[req.body?.aksi] ?? null, req.user.id)
    const pa = req.body?.aksi === 'pindah' ? pushPindah(tahap) : PUSH_AKSI[req.body?.aksi]
    if (pa) pushKartu(k, pa[0], pa[1], `${k.judul}: ${pesan}`, req.user.id)
    return res.json({ success: true, data: { tahap, ...balas } })
  }
  const adaHasil = (where) => prisma.kartuLampiran.count({ where: { kartuId: k.id, jenis: 'HASIL', berkas: { not: null }, ...where } })
  const cekTahap = async (t) => prisma.kartuCek.findMany({ where: { kartuId: k.id, tahap: t } })
  switch (req.body?.aksi) {
    case 'mulai': {
      if (!pemilik && !a.kelola) return gagal(res, 403, 'Card ini bukan tugasmu')
      if (k.tahap !== 'TODO') return gagal(res, 409, 'Card sudah dimulai')
      return ubahTahap(W[0], null, 'Mulai dikerjakan')
    }
    case 'kirim': { // illustrator kirim hasil tahap ke admin
      if (!pemilik && !a.kelola) return gagal(res, 403, 'Card ini bukan tugasmu')
      if (!adalahKerja(k.tahap)) return gagal(res, 409, 'Card tidak sedang di tahap kerja')
      // 24 Des 2026: checklist standar mencakup seluruh proses, jadi kirim tidak menunggu checklist; cukup gambar hasil
      if (!(await adaHasil({ tahap: k.tahap, revisiId: null }))) return gagal(res, 422, `Unggah minimal 1 gambar hasil ${nm(k.tahap)} dulu`)
      const drive = tautanSah(req.body.driveUrl)
      if (req.body.driveUrl && !drive) return gagal(res, 422, 'Link Drive harus diawali http:// atau https://')
      return ubahTahap('TUNGGU', k.tahap, `Hasil ${nm(k.tahap)} dikirim untuk approval`, drive ? { driveUrl: drive } : {})
    }
    case 'kirimRevisi': {
      if (!pemilik && !a.kelola) return gagal(res, 403, 'Card ini bukan tugasmu')
      if (k.tahap !== 'REVISI') return gagal(res, 409, 'Card tidak sedang direvisi')
      const rev = await prisma.kartuRevisi.findFirst({ where: { kartuId: k.id, status: 'HARUS' }, orderBy: { createdAt: 'desc' } })
      if (rev) {
        const kurang = (await cekTahap('REV:' + rev.id)).filter(c => !c.selesai).length
        if (kurang) return gagal(res, 422, `Centang ${kurang} poin revisi lagi sebelum kirim`)
        if (!(await adaHasil({ revisiId: rev.id }))) return gagal(res, 422, 'Unggah minimal 1 gambar hasil revisi dulu')
        await prisma.kartuRevisi.update({ where: { id: rev.id }, data: { status: 'DIKIRIM' } })
      }
      return ubahTahap('TUNGGU', k.tahapKerja, `Hasil revisi ${nm(k.tahapKerja)} dikirim`)
    }
    case 'approve': {
      if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator yang bisa approve')
      if (k.tahap !== 'TUNGGU') return gagal(res, 409, 'Card tidak sedang menunggu approval')
      await prisma.kartuRevisi.updateMany({ where: { kartuId: k.id, tahap: k.tahapKerja, status: { not: 'SELESAI' } }, data: { status: 'SELESAI', selesaiPada: new Date() } })
      const i = W.indexOf(k.tahapKerja)
      if (i < 0 || i === W.length - 1) return ubahTahap('APPROVED', null, `${nm('APPROVED')}`)
      return ubahTahap(W[i + 1], null, `${nm(k.tahapKerja)} di-approve, lanjut ${nm(W[i + 1])}`)
    }
    case 'revisi': {
      if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator yang bisa minta revisi')
      const tahapSkr = k.tahap === 'TUNGGU' ? k.tahapKerja : adalahKerja(k.tahap) ? k.tahap : k.tahap === 'APPROVED' ? W[W.length - 1] : null
      if (!tahapSkr) return gagal(res, 409, 'Revisi hanya untuk card yang sedang dikerjakan atau menunggu approval')
      // Admin boleh memilih tahap yang direvisi: tahap sekarang atau tahap sebelumnya
      const tahapRev = W.includes(req.body.tahap) && W.indexOf(req.body.tahap) <= W.indexOf(tahapSkr) ? req.body.tahap : tahapSkr
      const notes = teks(req.body.notes, 3000); if (!notes) return gagal(res, 422, 'Tulis notes revisinya dulu')
      const ke = (await prisma.kartuRevisi.count({ where: { kartuId: k.id, tahap: tahapRev } })) + 1
      if (ke > MAKS_REVISI) return gagal(res, 409, `Batas ${MAKS_REVISI} revisi untuk tahap ${nm(tahapRev)} sudah habis`)
      const rev = await prisma.kartuRevisi.create({ data: { kartuId: k.id, tahap: tahapRev, ke, notes, olehNama: nama } })
      const cekRev = (Array.isArray(req.body.cek) ? req.body.cek : []).map(x => teks(x, 200)).filter(Boolean).slice(0, 20)
      if (cekRev.length) await prisma.kartuCek.createMany({ data: cekRev.map((t, j) => ({ kartuId: k.id, tahap: 'REV:' + rev.id, teks: t, urutan: j })) })
      return ubahTahap('REVISI', tahapRev, `Minta revisi ${nm(tahapRev)} ke-${ke}`, {}, { revisiId: rev.id })
    }
    case 'done': {
      if (!pemilik && !a.kelola) return gagal(res, 403, 'Card ini bukan tugasmu')
      if (k.tahap !== 'APPROVED') return gagal(res, 409, 'Mark as Done hanya setelah final di-approve')
      return ubahTahap('DONE', null, 'Mark as Done', { selesaiPada: new Date() })
    }
    case 'kembalikan':
    case 'pindah': { // admin geser manual
      if (req.body.kolom !== undefined) { // studio dengan kolom sendiri: seperti Trello, pengelola dan pemegang card boleh menggeser
        const ks = await kolomStudio(k.studioId)
        const daftarK = kolomUntuk(ks, k, await freelancePerOrder(k.orderId ? [k.orderId] : []))
        const c = daftarK?.find(x => x.nama === req.body.kolom); if (!c) return gagal(res, 422, 'Kolom tidak dikenal')
        if (!a.kelola && !pemilik) return gagal(res, 403, 'Card ini bukan tugasmu')
        if (daftarK !== ks.kolom && !a.kelola) return gagal(res, 403, 'Card freelance hanya diatur admin dan koordinator')
        if (pulih && c.tahap === 'DONE') return gagal(res, 422, 'Pilih kolom yang belum selesai')
        if (kolomKartu(daftarK, k) === c.nama) return res.json({ success: true, data: { tahap: k.tahap } })
        const tk = c.tahap === 'TUNGGU' || c.tahap === 'REVISI' ? (k.tahapKerja ?? 'RENDER') : null
        const selesaiPada = c.tahap === 'DONE' ? (k.tahap === 'DONE' ? k.selesaiPada : new Date()) : null
        if (c.tahap === k.tahap) { // tahap sama (mis. QUEUE HENDRI → QUEUE SANDI): cukup ganti kolom
          await prisma.kartuKerja.update({ where: { id: k.id }, data: { kolom: c.nama, ...lepasArsip, ...(await keAtas()) } })
          if (pulih) await catat(k.id, 'Dikembalikan dari Archive', nama, 'PINDAH', req.user.id)
          await catat(k.id, `Dipindah ke ${c.nama}`, nama, 'PINDAH', req.user.id)
          return res.json({ success: true, data: { tahap: k.tahap } })
        }
        // 29 Des 2026 (Kepala Circle, studio kolom bebas): admin memindah ke kolom REVISI wajib menulis catatan → tercatat di Riwayat revisi
        if (c.tahap === 'REVISI' && a.kelola) {
          const notes = teks(req.body.notes, 3000); if (!notes) return gagal(res, 422, 'Tulis catatan revisinya dulu')
          await prisma.kartuRevisi.updateMany({ where: { kartuId: k.id, status: 'HARUS' }, data: { status: 'DIKIRIM' } })
          const ke = (await prisma.kartuRevisi.count({ where: { kartuId: k.id } })) + 1
          const rev = await prisma.kartuRevisi.create({ data: { kartuId: k.id, tahap: tk, ke, notes, olehNama: nama } })
          const cekRev = (Array.isArray(req.body.cek) ? req.body.cek : []).map(x => teks(x, 200)).filter(Boolean).slice(0, 20)
          if (cekRev.length) await prisma.kartuCek.createMany({ data: cekRev.map((t, j) => ({ kartuId: k.id, tahap: 'REV:' + rev.id, teks: t, urutan: j })) })
          return ubahTahap('REVISI', tk, `Revisi ke-${ke}: dipindah ke ${c.nama}`, { kolom: c.nama, selesaiPada: null }, { revisiId: rev.id })
        }
        if (k.tahap === 'REVISI') await prisma.kartuRevisi.updateMany({ where: { kartuId: k.id, status: 'HARUS' }, data: c.tahap === 'DONE' ? { status: 'SELESAI', selesaiPada: new Date() } : { status: 'DIKIRIM' } })
        if (c.tahap === 'DONE') await prisma.kartuRevisi.updateMany({ where: { kartuId: k.id, status: { not: 'SELESAI' } }, data: { status: 'SELESAI', selesaiPada: new Date() } })
        return ubahTahap(c.tahap, tk, `Dipindah ke ${c.nama}`, { kolom: c.nama, selesaiPada })
      }
      if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator yang bisa memindah card')
      const t = req.body.tahap; if (!STATUS_TETAP.includes(t) && !W.includes(t)) return gagal(res, 422, 'Tahap tidak dikenal')
      if (pulih && (t === 'DONE' || t === 'APPROVED')) return gagal(res, 422, 'Pilih tahap yang belum selesai')
      if (t === k.tahap) return res.json({ success: true, data: { tahap: t } })
      const tk = t === 'TUNGGU' || t === 'REVISI' ? (k.tahapKerja ?? (adalahKerja(k.tahap) ? k.tahap : W[0])) : null
      return ubahTahap(t, tk, `Dipindah ke ${nm(t)}`, t === 'DONE' ? { selesaiPada: new Date() } : { selesaiPada: null })
    }
    default: return gagal(res, 422, 'Aksi tidak dikenal')
  }
})

// Checklist
// POST /api/circle/ws/kartu/:id/cek { teks, tahap }
export const tambahCek = wrap(async (req, res) => {
  const [k, a] = await kartuDanAkses(req, res, req.params.id); if (!k) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator yang bisa menambah checklist')
  const t = teks(req.body?.teks, 200); if (!t) return gagal(res, 422, 'Isi checklist kosong')
  const tahap = String(req.body.tahap ?? '').startsWith('REV:') ? String(req.body.tahap).slice(0, 60) : null // checklist umum (24 Des 2026)
  const urutan = await prisma.kartuCek.count({ where: { kartuId: k.id, tahap } })
  const c = await prisma.kartuCek.create({ data: { kartuId: k.id, tahap, teks: t, urutan } })
  return res.status(201).json({ success: true, data: { id: c.id } })
})
// PUT /api/circle/ws/cek/:id { selesai }
export const centang = wrap(async (req, res) => {
  const c = await prisma.kartuCek.findUnique({ where: { id: req.params.id } }); if (!c) return gagal(res, 404, 'Checklist tidak ditemukan')
  const [k, a] = await kartuDanAkses(req, res, c.kartuId); if (!k) return
  if (!a.kelola && !(milik(k, req.user.id) && !a.lihatSaja)) return gagal(res, 403, 'Card ini bukan tugasmu')
  await prisma.kartuCek.update({ where: { id: c.id }, data: { selesai: !!req.body?.selesai } })
  return res.json({ success: true })
})
// DELETE /api/circle/ws/cek/:id
export const hapusCek = wrap(async (req, res) => {
  const c = await prisma.kartuCek.findUnique({ where: { id: req.params.id } }); if (!c) return gagal(res, 404, 'Checklist tidak ditemukan')
  const [k, a] = await kartuDanAkses(req, res, c.kartuId); if (!k) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator yang bisa menghapus checklist')
  await prisma.kartuCek.delete({ where: { id: c.id } })
  return res.json({ success: true })
})

// POST /api/circle/ws/kartu/:id/notes { teks, kabari }
export const tambahNotes = wrap(async (req, res) => {
  const [k, a] = await kartuDanAkses(req, res, req.params.id); if (!k) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator yang bisa menambah notes')
  const t = teks(req.body?.teks, 3000); if (!t) return gagal(res, 422, 'Notes kosong')
  const nama = await namaSaya(req)
  await prisma.kartuNote.create({ data: { kartuId: k.id, teks: t, olehNama: nama } })
  if (req.body.kabari !== false) await prisma.kartuKerja.update({ where: { id: k.id }, data: { briefDiubahPada: new Date() } })
  await catat(k.id, `Notes baru: ${t.slice(0, 120)}`, nama, req.body.kabari !== false ? 'NOTES' : null, req.user.id)
  return res.status(201).json({ success: true })
})

// PUT /api/circle/ws/kartu/:id/jadwal { jadwal: [{ tanggal, userId, target }] } — ganti semua
export const aturJadwal = wrap(async (req, res) => {
  const [k, a] = await kartuDanAkses(req, res, req.params.id); if (!k) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator yang bisa mengatur jadwal')
  const tim = await anggotaStudio(k.studioId)
  const baris = []
  for (const j of (Array.isArray(req.body?.jadwal) ? req.body.jadwal : []).slice(0, 60)) {
    const tanggal = tanggalSah(j?.tanggal); if (!tanggal) return gagal(res, 422, 'Tanggal jadwal tidak sah')
    if (!tim.has(j.userId)) return gagal(res, 422, 'Illustrator harus anggota studio ini')
    baris.push({ kartuId: k.id, tanggal, userId: j.userId, target: teks(j.target, 200) })
  }
  await prisma.$transaction([prisma.kartuJadwal.deleteMany({ where: { kartuId: k.id } }), prisma.kartuJadwal.createMany({ data: baris })])
  await catat(k.id, 'Jadwal per hari diubah', await namaSaya(req), 'JADWAL', req.user.id)
  return res.json({ success: true })
})

// Card otomatis dari order Daily Sheet (dipanggil tambahOrder). Tanpa error bila studio belum menyalakan Workspace.
export async function kartuDariOrder(order, { talentIds = [], olehNama = null } = {}) {
  try {
    const st = await prisma.studio.findUnique({ where: { id: order.studioId }, select: { fiturWorkspace: true, jenisWs: true } })
    if (!st?.fiturWorkspace) return
    if (await prisma.kartuKerja.findFirst({ where: { orderId: order.id }, select: { id: true } })) return // sudah punya card
    // 29 Des 2026 (Kepala Circle): studio musik, order yang dikerjakan freelance → card masuk papan Freelance; jenis kerjaan ditebak dari nama produk
    const adaFl = st.jenisWs === 'MUSIK' && (await prisma.assignmentProduksi.count({ where: { orderId: order.id, talentEksternalId: { not: null }, berhentiPada: null } })) > 0
    const jenisKerja = adaFl && !jenisMusik(order.kategori ?? order.judul) ? 'ILUSTRASI' : null
    const akun = order.akunId ? await prisma.akunProduksi.findUnique({ where: { id: order.akunId }, select: { namaAkun: true } }) : null
    const ph = akun?.namaAkun === 'Order Internal'
    const tahap = order.progresSheet === 'DONE' ? 'DONE' : order.progresSheet === 'WIP' ? (await alurStudio(order.studioId)).urut[0] : 'TODO'
    const k = await prisma.kartuKerja.create({ data: {
      studioId: order.studioId, orderId: order.id, judul: `${order.klien}${ph ? ' (PH)' : ''} - ${order.kategori ?? order.judul}`.slice(0, 200), jenis: order.kategori ?? null,
      akunNama: ph ? null : akun?.namaAkun ?? null, pelemparNama: order.pelemparNama ?? null, tahap, illustratorId: talentIds[0] ?? null, illustratorLain: talentIds.slice(1, 6),
      deadline: order.deadline ?? null, briefDetail: order.catatan ?? null, dibuatOleh: olehNama, selesaiPada: tahap === 'DONE' ? new Date() : null, jenisKerja, cek: cekStandar() } })
    await catat(k.id, adaFl ? `Card dibuat dari Daily Sheet (freelance${jenisKerja ? ', ilustrasi' : ''})` : 'Card dibuat dari Daily Sheet', olehNama, 'BARU', null)
    if (st.jenisWs === 'MUSIK') await pastikanLangkah(order.studioId, k.id)
    pushKartu(k, adaFl ? 'pengelola' : 'semua', adaFl ? 'Card freelance baru dari Daily Sheet' : 'Card baru dari Daily Sheet', k.judul)
  } catch (e) { console.error('[workspace] kartuDariOrder', e?.message) }
}

// IMPOR TRELLO (22 Des 2026): file export JSON dibaca di browser admin, dikirim per batch (maks 150 card).
// Idempoten per trelloId: card yang sudah pernah diimpor dilewati.
// POST /api/circle/ws/impor { studioId, kartu: [{ trelloId, trelloUrl, judul, jenis, akunNama, tahap, tahapKerja, illustrator, deadline, brief, cek:[{teks,selesai}], lampiran:[{nama,url}], arsip, selesaiPada, catatan }] }
export const impor = wrap(async (req, res) => {
  const { studioId } = req.body ?? {}
  const a = await akses(req, res, studioId); if (!a) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator yang bisa mengimpor')
  const daftar = Array.isArray(req.body.kartu) ? req.body.kartu.slice(0, 150) : []
  // 27 Des 2026 (Karsa): "samakan" = kolom & posisi card persis Trello. Kolom dan template disimpan ke studio.
  const samakan = req.body.samakan === true
  if (samakan && req.body.kolomWs !== undefined) {
    const kol = kolomSah(req.body.kolomWs); if (!kol) return gagal(res, 422, 'Daftar kolom Trello kosong')
    await prisma.studio.update({ where: { id: studioId }, data: { kolomWs: kol, ...(req.body.templateWs !== undefined ? { templateWs: templateSah(req.body.templateWs) ?? [] } : {}) } })
  }
  const kolomWs = samakan ? (await kolomStudio(studioId)).kolom : null
  if (samakan && !kolomWs) return gagal(res, 422, 'Kolom Trello belum tersimpan')
  const tim = await anggotaStudio(studioId)
  const orangSah = (v) => (v && tim.has(String(v)) ? String(v) : null)
  const cariOrang = (n) => { const q = String(n ?? '').toLowerCase().trim(); if (!q) return null; for (const [id, nama] of tim) if (nama.toLowerCase().split(/\s+/).includes(q) || nama.toLowerCase().startsWith(q)) return id; return null }
  const sudah = new Set((await prisma.kartuKerja.findMany({ where: { studioId, trelloId: { in: daftar.map(x => String(x?.trelloId ?? '')).filter(Boolean) } }, select: { trelloId: true } })).map(x => x.trelloId))
  const nama = await namaSaya(req)
  let baru = 0, lewat = 0, diperbarui = 0
  for (const x of daftar) {
    const trelloId = teks(x?.trelloId, 40); const judul = teks(x?.judul, 200)
    if (!trelloId || !judul) { lewat++; continue }
    const kol = kolomWs ? kolomWs.find(c => c.nama === x.kolom) : null
    if (samakan && !kol) { lewat++; continue }
    if (samakan && sudah.has(trelloId)) { // samakan dengan Trello: nama, kolom, urutan, jenis; producer diisi bila card belum punya
      const lama = await prisma.kartuKerja.findUnique({ where: { studioId_trelloId: { studioId, trelloId } }, select: { id: true, tahap: true, selesaiPada: true, illustratorId: true } })
      if (!lama) { lewat++; continue }
      const tglS = x.selesaiPada ? new Date(x.selesaiPada) : null
      const ilus = orangSah(x.illustratorId)
      await prisma.kartuKerja.update({ where: { id: lama.id }, data: {
        judul, jenis: teks(x.jenis, 80), kolom: kol.nama, tahap: kol.tahap, tahapKerja: kol.tahap === 'TUNGGU' || kol.tahap === 'REVISI' ? 'RENDER' : null, urutan: Number.isInteger(x.urutan) ? x.urutan : 0,
        selesaiPada: kol.tahap === 'DONE' ? (lama.tahap === 'DONE' && lama.selesaiPada ? lama.selesaiPada : tglS && !isNaN(tglS) ? tglS : new Date()) : null,
        arsipPada: kol.tahap === 'DONE' ? undefined : null, catatanImpor: null,
        ...(!lama.illustratorId && ilus ? { illustratorId: ilus, illustratorLain: (Array.isArray(x.illustratorLain) ? x.illustratorLain : []).map(orangSah).filter(u => u && u !== ilus).slice(0, 5) } : {}),
      } })
      diperbarui++; continue
    }
    if (sudah.has(trelloId)) { // impor ulang: rapikan brief & checklist card yang belum diubah sejak diimpor
      const lama = await prisma.kartuKerja.findUnique({ where: { studioId_trelloId: { studioId, trelloId } }, select: { id: true, briefDetail: true, briefSize: true, cek: { select: { tahap: true } } } })
      if (lama && x.briefMentah && lama.briefDetail === teks(x.briefMentah, 6000) && !lama.briefSize) {
        await prisma.kartuKerja.update({ where: { id: lama.id }, data: { briefDetail: teks(x.brief, 6000), briefSize: teks(x.size, 200), briefSource: teks(x.source, 300), briefTalent: teks(x.talent, 300) } })
        if (lama.cek.every(c => c.tahap == null)) {
          await prisma.kartuCek.deleteMany({ where: { kartuId: lama.id } })
          await prisma.kartuCek.createMany({ data: (Array.isArray(x.cek) ? x.cek : []).slice(0, 60).map((c, i) => ({ kartuId: lama.id, teks: teks(c?.teks, 200) ?? '-', selesai: !!c?.selesai, tahap: TAHAP_KERJA.includes(c?.tahap) ? c.tahap : null, urutan: i })) })
        }
        diperbarui++
      } else lewat++
      continue
    }
    const tahap = kol ? kol.tahap : TAHAP.includes(x.tahap) ? x.tahap : 'TODO'
    const tgl = (v) => { const d = v ? new Date(v) : null; return d && !isNaN(d) ? d : null }
    const selesai = tahap === 'DONE' ? (tgl(x.selesaiPada) ?? new Date()) : null
    await prisma.kartuKerja.create({ data: {
      studioId, trelloId, trelloUrl: tautanSah(x.trelloUrl), judul, jenis: teks(x.jenis, 80), akunNama: teks(x.akunNama, 80), tahap, kolom: kol?.nama ?? null, urutan: kol && Number.isInteger(x.urutan) ? x.urutan : 0,
      tahapKerja: kol ? (tahap === 'TUNGGU' || tahap === 'REVISI' ? 'RENDER' : null) : TAHAP_KERJA.includes(x.tahapKerja) ? x.tahapKerja : null,
      illustratorId: kol ? orangSah(x.illustratorId) : cariOrang(x.illustrator), illustratorLain: kol ? (Array.isArray(x.illustratorLain) ? x.illustratorLain : []).map(orangSah).filter(u => u && u !== orangSah(x.illustratorId)).slice(0, 5) : [], deadline: tgl(x.deadline),
      briefDetail: teks(x.brief, 6000), briefSize: teks(x.size, 200), briefSource: teks(x.source, 300), briefTalent: teks(x.talent, 300), catatanImpor: teks(x.catatan, 200), selesaiPada: selesai, arsipPada: x.arsip ? (selesai ?? new Date()) : null, dibuatOleh: nama,
      cek: { create: (Array.isArray(x.cek) ? x.cek : []).slice(0, 60).map((c, i) => ({ teks: teks(c?.teks, 200) ?? '-', selesai: !!c?.selesai, tahap: TAHAP_KERJA.includes(c?.tahap) ? c.tahap : null, urutan: i })) },
      lampiran: { create: (Array.isArray(x.lampiran) ? x.lampiran : []).slice(0, 200).map(l => ({ nama: teks(l?.nama, 200) ?? 'lampiran', url: tautanSah(l?.url), olehNama: 'Trello' })).filter(l => l.url) },
      riwayat: { create: [{ teks: 'Dipindah dari Trello', olehNama: nama }] },
    } })
    baru++
  }
  return res.json({ success: true, data: { baru, lewat, diperbarui } })
})

// ── Gambar card (22 Des 2026, keputusan pemilik: semua gambar workflow disimpan di web, source file di Drive) ──────────
// jenis: LAMPIRAN (attachment admin) | MOODBOARD (referensi klien) | HASIL (hasil illustrator per tahap / per revisi) | REVISI (coretan admin)
const JENIS_GAMBAR = ['LAMPIRAN', 'MOODBOARD', 'HASIL', 'REVISI']
const buangBerkas = async (files) => { for (const f of files ?? []) await unlink(f.path).catch(() => {}) }
// POST /api/circle/ws/kartu/:id/lampiran (multipart: gambar[], jenis, tahap?, revisiId?, catatan?)
export const unggah = wrap(async (req, res) => {
  const files = req.files ?? []
  const k = await prisma.kartuKerja.findUnique({ where: { id: req.params.id }, include: { jadwal: true } })
  if (!k) { await buangBerkas(files); return gagal(res, 404, 'Card tidak ditemukan') }
  const a = await akses(req, res, k.studioId); if (!a) { await buangBerkas(files); return }
  if (!files.length) return gagal(res, 422, 'Pilih gambar dulu')
  // 24 Des 2026: file 0 byte (mis. file iCloud yang belum terunduh di iPad) ditolak supaya tidak jadi gambar rusak
  if (files.some(f => !f.size)) { await buangBerkas(files); return gagal(res, 422, 'Ada file yang kosong. Kalau file dari iCloud, simpan dulu ke iPad lalu pilih ulang.') }
  const jenis = JENIS_GAMBAR.includes(req.body?.jenis) ? req.body.jenis : 'LAMPIRAN'
  // 27 Des 2026: audio (MP3/WAV) hanya untuk studio musik, sebagai hasil kerja atau attachment; gambar maks 20 MB (28 Des)
  if (files.some(f => adalahAudio(f.mimetype))) {
    if (!(await kolomStudio(k.studioId)).musik || !['HASIL', 'LAMPIRAN'].includes(jenis)) { await buangBerkas(files); return gagal(res, 422, 'Audio hanya bisa diunggah di studio musik') }
  }
  if (files.some(f => !adalahAudio(f.mimetype) && f.size > MAKS_GAMBAR)) { await buangBerkas(files); return gagal(res, 413, 'Gambar maksimal 20 MB') }
  const pemilik = milik(k, req.user.id) && !a.lihatSaja
  if (jenis === 'HASIL' ? !(a.kelola || pemilik) : !a.kelola) { await buangBerkas(files); return gagal(res, 403, jenis === 'HASIL' ? 'Card ini bukan tugasmu' : 'Hanya admin dan koordinator yang bisa mengunggah gambar ini') }
  let revisiId = null
  if (req.body?.revisiId) {
    const r = await prisma.kartuRevisi.findUnique({ where: { id: String(req.body.revisiId) }, select: { kartuId: true } })
    if (!r || r.kartuId !== k.id) { await buangBerkas(files); return gagal(res, 422, 'Revisi tidak ditemukan di card ini') }
    revisiId = String(req.body.revisiId)
  }
  const tahap = adalahKerja(req.body?.tahap) && /^[A-Za-z0-9]{3,10}$/.test(req.body.tahap) ? req.body.tahap : (adalahKerja(k.tahap) ? k.tahap : k.tahapKerja ?? null)
  const nama = await namaSaya(req)
  const urutanAwal = await prisma.kartuLampiran.count({ where: { kartuId: k.id, jenis } })
  const dibuat = []
  for (const [i, f] of files.entries()) {
    dibuat.push(await prisma.kartuLampiran.create({ data: { kartuId: k.id, nama: String(f.originalname ?? 'gambar').slice(0, 200), berkas: f.filename, mime: f.mimetype, ukuran: f.size, jenis, tahap, revisiId, catatan: teks(req.body?.catatan, 300), diBrief: req.body?.diBrief === '1' && (jenis === 'MOODBOARD' || (jenis === 'LAMPIRAN' && adalahAudio(f.mimetype))), urutan: urutanAwal + i, olehId: req.user.id, olehNama: nama } }))
  }
  // Gambar terbaru dari illustrator otomatis jadi cover (audio tidak)
  const gambarBaru = dibuat.filter(x => !adalahAudio(x.mime))
  if (jenis === 'HASIL' && gambarBaru.length) {
    await prisma.kartuLampiran.updateMany({ where: { kartuId: k.id, cover: true }, data: { cover: false } })
    await prisma.kartuLampiran.update({ where: { id: gambarBaru[gambarBaru.length - 1].id }, data: { cover: true } })
  }
  await catat(k.id, `${files.length} ${files.every(f => adalahAudio(f.mimetype)) ? 'audio' : 'gambar'} ${jenis === 'HASIL' ? 'hasil' : jenis === 'MOODBOARD' ? 'moodboard' : jenis === 'REVISI' ? 'coretan revisi' : 'attachment'} diunggah`, nama)
  return res.status(201).json({ success: true, data: { ids: dibuat.map(x => x.id) } })
})
const lokasiBerkas = (l) => path.join(l.jenis === 'SUMBER' ? sumberDir : kartuKerjaDir, path.basename(l.berkas))
async function lampiranDanAkses(req, res) {
  const l = await prisma.kartuLampiran.findUnique({ where: { id: req.params.id }, include: { kartu: { include: { jadwal: true } } } })
  if (!l) { gagal(res, 404, 'Gambar tidak ditemukan'); return [] }
  const a = await akses(req, res, l.kartu.studioId); if (!a) return []
  return [l, a]
}
// GET /api/circle/ws/lampiran/:id/berkas — hanya anggota studio yang boleh melihat
export const lihatGambar = wrap(async (req, res) => {
  const [l] = await lampiranDanAkses(req, res); if (!l) return
  if (!l.berkas) return gagal(res, 404, 'Gambar ini berupa tautan')
  if (l.jenis === 'SUMBER') return gagal(res, 400, 'Source file diunduh lewat tombol Unduh')
  res.setHeader('Content-Type', l.mime ?? 'application/octet-stream'); res.setHeader('Cache-Control', 'private, max-age=3600'); res.setHeader('X-Content-Type-Options', 'nosniff')
  return res.sendFile(path.join(kartuKerjaDir, path.basename(l.berkas)))
})
// PUT /api/circle/ws/lampiran/:id { cover?, catatan?, urutan? }
export const ubahGambar = wrap(async (req, res) => {
  const [l, a] = await lampiranDanAkses(req, res); if (!l) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator yang bisa mengubah gambar')
  const d = {}
  if (req.body?.catatan !== undefined) d.catatan = teks(req.body.catatan, 300)
  if (typeof req.body?.diBrief === 'boolean') { if (!(l.jenis === 'MOODBOARD' || (l.jenis === 'LAMPIRAN' && adalahAudio(l.mime)))) return gagal(res, 422, 'Hanya gambar moodboard atau audio yang bisa tampil di brief'); d.diBrief = req.body.diBrief }
  if (req.body?.urutan !== undefined && Number.isInteger(req.body.urutan)) d.urutan = Math.max(0, Math.min(999, req.body.urutan))
  if (req.body?.cover === true) {
    if (!l.berkas) return gagal(res, 422, 'Hanya gambar yang diunggah di web yang bisa jadi cover')
    await prisma.kartuLampiran.updateMany({ where: { kartuId: l.kartuId, cover: true }, data: { cover: false } }); d.cover = true
  }
  await prisma.kartuLampiran.update({ where: { id: l.id }, data: d })
  return res.json({ success: true })
})
// DELETE /api/circle/ws/lampiran/:id — admin, atau illustrator menghapus gambar hasil miliknya sendiri
export const hapusGambar = wrap(async (req, res) => {
  const [l, a] = await lampiranDanAkses(req, res); if (!l) return
  if (!a.kelola && !(['HASIL', 'SUMBER'].includes(l.jenis) && l.olehId === req.user.id)) return gagal(res, 403, 'Kamu tidak bisa menghapus file ini')
  await prisma.kartuLampiran.delete({ where: { id: l.id } })
  if (l.berkas) await unlink(lokasiBerkas(l)).catch(() => {})
  return res.json({ success: true })
})

// ── TAHAP 3 (22 Des 2026) ──────────────────────────────────────────────────────────────────────────────────────────
const kodeAcak = () => randomBytes(9).toString('base64url')
const kemarin = (t) => { const d = new Date(t + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10) }
const besokTgl = (t) => { const d = new Date(t + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10) }

// TIMELINE HARI INI: admin menyusun target per illustrator untuk satu tanggal (disimpan sebagai jadwal per hari card)
// GET /api/circle/ws/timeline?studioId&tanggal
export const timeline = wrap(async (req, res) => {
  const { studioId } = req.query
  const a = await akses(req, res, studioId); if (!a) return
  const tanggal = tanggalSah(req.query.tanggal) ?? hariIniWib()
  const musikAwal = (await kolomStudio(studioId)).musik // card yang selesai hari itu tetap tampil (laporan sore, hanya studio musik)
  const [kartu, timMap] = await Promise.all([
    prisma.kartuKerja.findMany({ where: { studioId, OR: [{ arsipPada: null, tahap: { notIn: ['DONE'] } }, ...(musikAwal ? [{ jadwal: { some: { tanggal } } }] : [])] }, select: { id: true, judul: true, tahap: true, tahapKerja: true, illustratorId: true, illustratorLain: true, deadline: true, jenis: true, jenisKerja: true,
      orderId: true, freelanceId: true, cek: { where: { tahap: TANDA_LANGKAH }, select: { teks: true, selesai: true } }, riwayat: { where: { jenis: { in: ['KIRIM', 'APPROVE', 'PINDAH'] }, createdAt: { gte: new Date(`${tanggal}T00:00:00+07:00`), lt: new Date(`${besokTgl(tanggal)}T00:00:00+07:00`) } }, select: { jenis: true } }, jadwal: { where: { tanggal: { in: [kemarin(tanggal), tanggal, besokTgl(tanggal)] } }, select: { tanggal: true, userId: true, target: true, step: true, urutan: true } } }, orderBy: [{ deadline: 'asc' }, { createdAt: 'asc' }] }),
    anggotaStudio(studioId),
  ])
  const tim = [...timMap].map(([id, nama]) => ({ id, nama })).sort((x, y) => x.nama.localeCompare(y.nama, 'id'))
  const ks = await kolomStudio(studioId)
  const flT = ks.musik ? await freelancePerOrder(kartu.map(k => k.orderId).filter(Boolean)) : null
  const kartuT = ks.musik ? kartu.filter(k => !adaFreelance(k, flT)) : kartu // card freelance tidak masuk timeline tim (29 Des 2026)
  return res.json({ success: true, data: { kelola: a.kelola, tanggal, tim, musik: ks.musik, alur: (await alurStudio(studioId)).kirim, kartu: kartuT.map(k => ({ id: k.id, judul: k.judul, tahap: k.tahap, tahapKerja: k.tahapKerja, kolom: kolomKartu(ks.kolom, k), illustratorId: k.illustratorId, illustratorLain: k.illustratorLain, deadline: k.deadline,
    // step (28 Des 2026, studio musik): tahap yang dikerjakan hari itu. selesai = terlaksana (untuk laporan sore di pesan WA):
    // step dicentang di Tahapan produksi, atau card dikirim/di-approve/selesai di hari itu
    jadwal: k.jadwal.filter(j => j.tanggal === tanggal).map(j => ({ ...j, selesai: !!(j.step && k.cek.some(c => c.selesai && c.teks === j.step)) || ['APPROVED', 'DONE'].includes(k.tahap) || k.riwayat.some(r => r.jenis === 'KIRIM' || r.jenis === 'APPROVE') || (ks.musik && k.tahap === 'TUNGGU' && k.riwayat.some(r => r.jenis === 'PINDAH')) })),
    ...(ks.musik ? { langkah: langkahKartu(k), lain: k.jadwal.filter(j => j.tanggal !== tanggal).map(j => ({ tanggal: j.tanggal, nama: timMap.get(j.userId) ?? null, step: j.step, target: j.target })) } : {}) })) } })
})
// PUT /api/circle/ws/timeline { studioId, tanggal, baris: [{ kartuId, userId, target, urutan }] } — ganti semua jadwal tanggal itu
export const simpanTimeline = wrap(async (req, res) => {
  const { studioId } = req.body ?? {}
  const a = await akses(req, res, studioId); if (!a) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator yang bisa menyusun timeline')
  const tanggal = tanggalSah(req.body.tanggal); if (!tanggal) return gagal(res, 422, 'Tanggal tidak sah')
  const tim = await anggotaStudio(studioId)
  const kartuIds = new Set((await prisma.kartuKerja.findMany({ where: { studioId, arsipPada: null }, select: { id: true } })).map(k => k.id))
  const baris = []
  for (const [i, b] of (Array.isArray(req.body.baris) ? req.body.baris : []).slice(0, 300).entries()) {
    if (!kartuIds.has(b?.kartuId)) return gagal(res, 422, 'Card tidak ditemukan di studio ini')
    if (!tim.has(b.userId)) return gagal(res, 422, 'Illustrator harus anggota studio ini')
    baris.push({ kartuId: b.kartuId, tanggal, userId: b.userId, target: teks(b.target, 200), step: teks(b.step, 60), urutan: Number.isInteger(b.urutan) ? b.urutan : i })
  }
  const lama = await prisma.kartuJadwal.findMany({ where: { tanggal, kartu: { studioId } }, select: { kartuId: true, userId: true, target: true, step: true } })
  await prisma.$transaction([prisma.kartuJadwal.deleteMany({ where: { tanggal, kartu: { studioId } } }), prisma.kartuJadwal.createMany({ data: baris })])
  const nama = await namaSaya(req)
  const kunci = (x) => `${x.kartuId}|${x.userId}|${x.step ?? ''}|${x.target ?? ''}`
  const lamaSet = new Set(lama.map(kunci))
  const barisBaru = baris.filter(x => !lamaSet.has(kunci(x)))
  if (tanggal >= hariIniWib()) { // kabari illustrator yang dapat jadwal baru
    const judul = new Map((await prisma.kartuKerja.findMany({ where: { id: { in: barisBaru.map(x => x.kartuId) } }, select: { id: true, judul: true } })).map(x => [x.id, x.judul]))
    if (barisBaru.length) kirimPush([...tim.keys()].filter(u => u !== req.user.id), { judul: `Jadwal kerja ${tanggal}`, isi: barisBaru.map(b => `${tim.get(b.userId)}: ${judul.get(b.kartuId) ?? 'Card'}${b.step || b.target ? ` (${[b.step, b.target].filter(Boolean).join(' ')})` : ''}`).join(', ').slice(0, 240), url: '/', tag: `jadwal-${tanggal}` })
  }
  for (const b of barisBaru) await catat(b.kartuId, `Timeline ${tanggal}: ${tim.get(b.userId)}${b.step ? ` · ${b.step}` : ''}${b.target ? ` · ${b.target}` : ''}`, nama, 'JADWAL', req.user.id)
  return res.json({ success: true, data: { jumlah: baris.length } })
})
// POST /api/circle/ws/timeline/salin { studioId, tanggal } — salin jadwal kemarin untuk card yang belum selesai
export const salinTimeline = wrap(async (req, res) => {
  const { studioId } = req.body ?? {}
  const a = await akses(req, res, studioId); if (!a) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator yang bisa menyusun timeline')
  const tanggal = tanggalSah(req.body.tanggal); if (!tanggal) return gagal(res, 422, 'Tanggal tidak sah')
  const dulu = await prisma.kartuJadwal.findMany({ where: { tanggal: kemarin(tanggal), kartu: { studioId, arsipPada: null, tahap: { notIn: ['DONE', 'APPROVED'] } } }, select: { kartuId: true, userId: true, target: true, step: true, urutan: true } })
  return res.json({ success: true, data: { baris: dulu } })
})

// KABAR di Beranda: riwayat card yang menyangkut orang ini (7 hari terakhir)
// GET /api/circle/ws/kabar?studioId
export const kabar = wrap(async (req, res) => {
  const { studioId } = req.query
  const st = await prisma.studio.findUnique({ where: { id: studioId ?? '' }, select: { fiturWorkspace: true } })
  if (!st?.fiturWorkspace) return res.json({ success: true, data: { aktif: false, kabar: [] } })
  const a = await akses(req, res, studioId); if (!a) return
  const sejak = new Date(Date.now() - 7 * 86400000), hari = hariIniWib()
  const untukIlus = ['BARU', 'REVISI', 'NOTES', 'BRIEF', 'APPROVE', 'JADWAL']
  const untukAdmin = ['KIRIM', 'DONE', 'BARU', 'MULAI']
  const r = await prisma.kartuRiwayat.findMany({
    where: { createdAt: { gte: sejak }, jenis: { in: a.kelola ? [...new Set([...untukAdmin, ...untukIlus])] : untukIlus }, OR: [{ olehId: null }, { olehId: { not: req.user.id } }], kartu: { studioId, arsipPada: null } },
    orderBy: { createdAt: 'desc' }, take: 120,
    include: { kartu: { select: { id: true, judul: true, illustratorId: true, illustratorLain: true, jadwal: { select: { userId: true, tanggal: true } } } } },
  })
  const relevan = r.filter(x => {
    const mine = milik(x.kartu, req.user.id, hari)
    if (a.kelola) return untukAdmin.includes(x.jenis) || mine
    return mine
  }).slice(0, 30)
  return res.json({ success: true, data: { aktif: true, kelola: a.kelola, kabar: relevan.map(x => ({ id: x.id, jenis: x.jenis, teks: x.teks, oleh: x.olehNama, waktu: x.createdAt, kartuId: x.kartu.id, judul: x.kartu.judul })) } })
})

// ARCHIVE: card Done > 24 jam, dikelompokkan per jenis pekerjaan
// GET /api/circle/ws/arsip?studioId&jenis&cari&halaman
export const arsip = wrap(async (req, res) => {
  const { studioId } = req.query
  const a = await akses(req, res, studioId); if (!a) return
  await arsipkan(studioId)
  const dasar = { studioId, arsipPada: { not: null }, ...(!a.kelola && (await kolomStudio(studioId)).musik ? { freelanceId: null } : {}) }
  const kelompok = await prisma.kartuKerja.groupBy({ by: ['jenis'], where: dasar, _count: { _all: true } })
  const cari = teks(req.query.cari, 80)
  const where = { ...dasar, ...(req.query.jenis ? { jenis: req.query.jenis === '-' ? null : String(req.query.jenis) } : {}), ...(cari ? { judul: { contains: cari, mode: 'insensitive' } } : {}) }
  const halaman = Math.max(1, Number(req.query.halaman) || 1), per = 48
  const [total, kartu, timMap] = await Promise.all([
    prisma.kartuKerja.count({ where }),
    prisma.kartuKerja.findMany({ where, orderBy: { selesaiPada: 'desc' }, skip: (halaman - 1) * per, take: per, include: { lampiran: { where: LAMPIRAN_COVER, orderBy: { createdAt: 'desc' }, select: { id: true, cover: true, berkas: true, jenis: true, urutan: true, mime: true } }, revisi: { select: { id: true } }, _count: { select: { lampiran: true } } } }),
    anggotaStudio(studioId),
  ])
  return res.json({ success: true, data: { total, halaman, per, jenis: kelompok.map(g => ({ jenis: g.jenis, jumlah: g._count._all })).sort((x, y) => y.jumlah - x.jumlah),
    kartu: kartu.map(k => ({ id: k.id, judul: k.judul, jenis: k.jenis, akunNama: k.akunNama, pelemparNama: k.pelemparNama, illustrator: semuaIlus(k).map(u => timMap.get(u)).filter(Boolean).join(' & ') || null, selesaiPada: k.selesaiPada, revisi: k.revisi.length, lampiran: k._count.lampiran, cover: pilihCover(k.lampiran), driveUrl: k.driveUrl, trelloUrl: k.trelloUrl })) } })
})

// FORM ORDER PH (link publik, satu per studio) & PANTAU STATUS
// GET /api/circle/ws/order-ph?studioId — admin: link form + daftar card PH dengan link pantau
export const orderPh = wrap(async (req, res) => {
  const { studioId } = req.query
  const a = await akses(req, res, studioId); if (!a) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator')
  let st = await prisma.studio.findUnique({ where: { id: studioId }, select: { kodeFormWs: true, nama: true } })
  if (!st.kodeFormWs) st = await prisma.studio.update({ where: { id: studioId }, data: { kodeFormWs: kodeAcak() }, select: { kodeFormWs: true, nama: true } })
  const kartu = await prisma.kartuKerja.findMany({ where: { studioId, pelemparNama: { not: null }, OR: [{ arsipPada: null }, { arsipPada: { gte: new Date(Date.now() - 30 * 86400000) } }] }, orderBy: { createdAt: 'desc' }, take: 100, select: { id: true, judul: true, pelemparNama: true, pelemparCircle: true, picNama: true, hargaPh: true, tahap: true, tahapKerja: true, kodePantau: true, perluDicek: true, deadline: true } })
  for (const k of kartu) if (!k.kodePantau) { k.kodePantau = kodeAcak(); await prisma.kartuKerja.update({ where: { id: k.id }, data: { kodePantau: k.kodePantau } }) }
  return res.json({ success: true, data: { studio: st.nama, kodeForm: st.kodeFormWs, kartu } })
})
// POST /api/circle/ws/order-ph/ganti-link { studioId } — link lama langsung mati
export const gantiLinkForm = wrap(async (req, res) => {
  const { studioId } = req.body ?? {}
  const a = await akses(req, res, studioId); if (!a) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator')
  const st = await prisma.studio.update({ where: { id: studioId }, data: { kodeFormWs: kodeAcak() }, select: { kodeFormWs: true } })
  return res.json({ success: true, data: { kodeForm: st.kodeFormWs } })
})
async function studioDariKode(kode) {
  const k = String(kode ?? '')
  if (!/^[\w-]{8,40}$/.test(k)) return null
  return prisma.studio.findFirst({ where: { kodeFormWs: k, fiturWorkspace: true, statusAktif: true }, select: { id: true, nama: true } })
}
// GET /api/circle/ws/publik/form/:kode
export const formPublik = wrap(async (req, res) => {
  const st = await studioDariKode(req.params.kode); if (!st) return gagal(res, 404, 'Link form tidak berlaku. Minta link terbaru ke admin studio.')
  return res.json({ success: true, data: { studio: st.nama } })
})
// POST /api/circle/ws/publik/form/:kode (multipart: circle, studio, pic, kontak, jenis, brief, size, deadline, linkRef, gambar[])
const b0 = (req) => req.body ?? {}
export const kirimFormPublik = wrap(async (req, res) => {
  const gambarForm = req.files?.gambar ?? [], sumberForm = req.files?.sumber ?? [], briefForm = req.files?.briefPdf ?? [], files = [...gambarForm, ...sumberForm, ...briefForm]
  if (gambarForm.some(f => f.size > MAKS_GAMBAR)) { await buangBerkas(files); return gagal(res, 422, 'Gambar referensi maksimal 20 MB per gambar') }
  if (briefForm.some(f => f.size > 20 * 1024 * 1024)) { await buangBerkas(files); return gagal(res, 422, 'PDF brief maksimal 20 MB') }
  const st = await studioDariKode(req.params.kode); if (!st) { await buangBerkas(files); return gagal(res, 404, 'Link form tidak berlaku. Minta link terbaru ke admin studio.') }
  const b = req.body ?? {}
  const studio = teks(b.studio, 120), pic = teks(b.pic, 120), kontak = teks(b.kontak, 160), brief = teks(b.brief, 6000), jenis = teks(b.jenis, 80)
  if (!studio || !pic || !kontak || (!brief && !briefForm.length)) { await buangBerkas(files); return gagal(res, 422, 'Isi nama studio, nama PIC, kontak, dan detail brief (atau lampirkan PDF brief)') }
  const hargaPh = hargaSah(b.harga)
  if (!hargaPh) { await buangBerkas(files); return gagal(res, 422, 'Isi harga order (Rupiah)') }
  const deadline = tanggalSah(b.deadline)
  const linkRef = String(b.linkRef ?? '').split(/\s+/).map(x => tautanSah(x)).filter(Boolean).slice(0, 10)
  // Source file yang sudah diunggah per potongan (23 Des 2026): disatukan setelah semua isian sah
  let sumberPotong = null
  if (b0(req).sumberToken) {
    try { const { ambilSumberForm } = await import('./circlePotong.js'); sumberPotong = await ambilSumberForm(String(b0(req).sumberToken), String(req.params.kode ?? '')) }
    catch (e) { await buangBerkas(files); return gagal(res, e.status ?? 422, e.message) }
  }
  const kodePantau = kodeAcak()
  const k = await prisma.kartuKerja.create({ data: {
    studioId: st.id, judul: `${studio} (PH) - ${jenis ?? 'Order baru'}`.slice(0, 200), jenis, pelemparNama: studio, pelemparCircle: teks(b.circle, 120), picNama: pic, picKontak: kontak, hargaPh,
    briefDetail: brief, briefSize: teks(b.size, 200), deadline: deadline ? new Date(deadline + 'T00:00:00.000Z') : null, perluDicek: true, kodePantau, cek: cekStandar(), dibuatOleh: `${pic} (form)`,
    lampiran: { create: [
      ...gambarForm.map((f, i) => ({ nama: String(f.originalname ?? 'referensi').slice(0, 200), berkas: f.filename, mime: f.mimetype, ukuran: f.size, jenis: 'MOODBOARD', urutan: i, olehNama: `${pic} (form)` })),
      ...sumberForm.map(f => ({ nama: String(f.originalname ?? 'source').slice(0, 200), berkas: f.filename, mime: f.mimetype, ukuran: f.size, jenis: 'SUMBER', olehNama: `${pic} (form)` })),
      ...briefForm.map(f => ({ nama: String(f.originalname ?? 'brief.pdf').slice(0, 200), berkas: f.filename, mime: 'application/pdf', ukuran: f.size, jenis: 'BRIEF', olehNama: `${pic} (form)` })),
      ...(sumberPotong ? [{ nama: sumberPotong.nama, berkas: sumberPotong.berkas, mime: 'application/octet-stream', ukuran: sumberPotong.ukuran, jenis: 'SUMBER', olehNama: `${pic} (form)` }] : []),
      ...linkRef.map(u => ({ nama: u.slice(0, 200), url: u, jenis: 'LAMPIRAN', olehNama: `${pic} (form)` })),
    ] },
  } })
  await catat(k.id, `Order masuk dari Form PH (${studio}${b.circle ? ' · ' + teks(b.circle, 120) : ''})`, `${pic} (form)`, 'BARU', null)
  if (briefForm[0]) await terapkanPdf(k, briefForm[0].path, `${pic} (PDF brief)`)
  pushKartu(k, 'pengelola', 'Order PH baru', `${studio}: ${jenis ?? 'Order baru'}`)
  return res.status(201).json({ success: true, data: { kodePantau } })
})
// GET /api/circle/ws/publik/pantau/:kode — status untuk studio pelempar (tanpa notes internal & revisi)
export const pantauPublik = wrap(async (req, res) => {
  const kode = String(req.params.kode ?? ''); if (!/^[\w-]{8,40}$/.test(kode)) return gagal(res, 404, 'Link pantau tidak ditemukan')
  const k = await prisma.kartuKerja.findUnique({ where: { kodePantau: kode }, include: { lampiran: { where: { jenis: 'HASIL', berkas: { not: null }, revisiId: null }, orderBy: { createdAt: 'desc' }, select: { id: true, tahap: true, createdAt: true } } } })
  if (!k) return gagal(res, 404, 'Link pantau tidak ditemukan')
  const st = await prisma.studio.findUnique({ where: { id: k.studioId }, select: { nama: true } })
  // Gambar terakhir yang sudah di-approve: hasil dari tahap yang sudah dilewati card
  const al = await alurStudio(k.studioId), W = al.urut
  const posisi = k.tahap === 'APPROVED' || k.tahap === 'DONE' ? 99 : W.indexOf(k.tahap === 'TUNGGU' || k.tahap === 'REVISI' ? k.tahapKerja : k.tahap)
  const ok = k.lampiran.find(l => W.indexOf(l.tahap) >= 0 && W.indexOf(l.tahap) < posisi)
  const antrean = k.illustratorId ? await prisma.kartuKerja.count({ where: { studioId: k.studioId, illustratorId: k.illustratorId, arsipPada: null, tahap: { notIn: ['DONE', 'APPROVED'] } } }) : null
  return res.json({ success: true, data: { studio: st?.nama ?? null, judul: k.judul, tahap: k.tahap, tahapKerja: k.tahapKerja, deadline: k.deadline, perluDicek: k.perluDicek, antrean, dibuat: k.createdAt,
    gambar: ok ? { tahap: ok.tahap, waktu: ok.createdAt } : null, alur: al.kirim } })
})
// GET /api/circle/ws/publik/pantau/:kode/gambar
export const pantauGambar = wrap(async (req, res) => {
  const kode = String(req.params.kode ?? ''); if (!/^[\w-]{8,40}$/.test(kode)) return gagal(res, 404, 'Tidak ditemukan')
  const k = await prisma.kartuKerja.findUnique({ where: { kodePantau: kode }, select: { studioId: true, tahap: true, tahapKerja: true, lampiran: { where: { jenis: 'HASIL', berkas: { not: null }, revisiId: null }, orderBy: { createdAt: 'desc' }, select: { berkas: true, mime: true, tahap: true } } } })
  if (!k) return gagal(res, 404, 'Tidak ditemukan')
  const W = (await alurStudio(k.studioId)).urut
  const posisi = k.tahap === 'APPROVED' || k.tahap === 'DONE' ? 99 : W.indexOf(k.tahap === 'TUNGGU' || k.tahap === 'REVISI' ? k.tahapKerja : k.tahap)
  const ok = k.lampiran.find(l => W.indexOf(l.tahap) >= 0 && W.indexOf(l.tahap) < posisi)
  if (!ok) return gagal(res, 404, 'Belum ada gambar')
  res.setHeader('Content-Type', ok.mime ?? 'application/octet-stream'); res.setHeader('Cache-Control', 'private, max-age=600'); res.setHeader('X-Content-Type-Options', 'nosniff')
  return res.sendFile(path.join(kartuKerjaDir, path.basename(ok.berkas)))
})

// ART STYLE GUIDELINES
// GET /api/circle/ws/gaya?studioId
// Niche studio (29 Des 2026, Kepala Circle): tiap niche punya guidelines sendiri, tidak bercampur
export const NICHE_WS = { ILUSTRASI: 'Art Style Guidelines', MUSIK: 'Sound Guidelines', '3D': '3D Guidelines', ANIMASI: 'Animation Guidelines' }
export const nicheSah = (v, jenisWs) => { const x = Array.isArray(v) ? [...new Set(v.filter(n => NICHE_WS[n]))] : []; return x.length ? x : [jenisWs === 'MUSIK' ? 'MUSIK' : 'ILUSTRASI'] }
const nicheStudio = async (studioId) => { const st = await prisma.studio.findUnique({ where: { id: studioId }, select: { nicheWs: true, jenisWs: true } }); return nicheSah(st?.nicheWs, st?.jenisWs) }
// PUT /api/circle/ws/niche { studioId, niche: [...] }
export const aturNiche = wrap(async (req, res) => {
  const { studioId } = req.body ?? {}
  const a = await akses(req, res, studioId); if (!a) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator yang bisa mengatur niche studio')
  const niche = Array.isArray(req.body.niche) ? [...new Set(req.body.niche.filter(n => NICHE_WS[n]))] : []
  if (!niche.length) return gagal(res, 422, 'Pilih minimal 1 niche')
  await prisma.studio.update({ where: { id: studioId }, data: { nicheWs: niche } })
  return res.json({ success: true, data: { niche } })
})
export const gaya = wrap(async (req, res) => {
  const { studioId } = req.query
  const a = await akses(req, res, studioId); if (!a) return
  const bagian = await prisma.gayaBagian.findMany({ where: { studioId }, orderBy: [{ urutan: 'asc' }, { createdAt: 'asc' }], include: { gambar: { orderBy: [{ urutan: 'asc' }, { createdAt: 'asc' }], select: { id: true, nama: true, url: true, catatan: true, tanda: true, mime: true, berkas: true } } } })
  return res.json({ success: true, data: { kelola: a.kelola, musik: (await kolomStudio(studioId)).musik, niche: await nicheStudio(studioId), judulNiche: NICHE_WS, bagian: bagian.map(b => ({ ...b, gambar: b.gambar.map(({ berkas, ...g }) => ({ ...g, adaBerkas: !!berkas })) })) } })
})
// POST /api/circle/ws/gaya { studioId, judul, isi } · PUT /api/circle/ws/gaya/:id { judul?, isi?, urutan? } · DELETE /api/circle/ws/gaya/:id
export const tambahGaya = wrap(async (req, res) => {
  const { studioId } = req.body ?? {}
  const a = await akses(req, res, studioId); if (!a) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator yang bisa mengubah panduan')
  const judul = teks(req.body.judul, 160); if (!judul) return gagal(res, 422, 'Judul bagian wajib diisi')
  const daftarN = await nicheStudio(studioId), niche = daftarN.includes(req.body.niche) ? req.body.niche : daftarN[0]
  const urutan = await prisma.gayaBagian.count({ where: { studioId } })
  const g = await prisma.gayaBagian.create({ data: { studioId, niche, judul, isi: teks(req.body.isi, 8000), urutan, olehNama: await namaSaya(req) } })
  return res.status(201).json({ success: true, data: { id: g.id } })
})
async function gayaDanAkses(req, res, id) {
  const g = await prisma.gayaBagian.findUnique({ where: { id } }); if (!g) { gagal(res, 404, 'Bagian tidak ditemukan'); return null }
  const a = await akses(req, res, g.studioId); if (!a) return null
  if (!a.kelola) { gagal(res, 403, 'Hanya admin dan koordinator yang bisa mengubah panduan'); return null }
  return g
}
export const ubahGaya = wrap(async (req, res) => {
  const g = await gayaDanAkses(req, res, req.params.id); if (!g) return
  const d = {}
  if (req.body?.judul !== undefined) { const v = teks(req.body.judul, 160); if (!v) return gagal(res, 422, 'Judul bagian wajib diisi'); d.judul = v }
  if (req.body?.isi !== undefined) d.isi = teks(req.body.isi, 8000)
  if (req.body?.urutan !== undefined && Number.isInteger(req.body.urutan)) d.urutan = req.body.urutan
  await prisma.gayaBagian.update({ where: { id: g.id }, data: { ...d, olehNama: await namaSaya(req) } })
  return res.json({ success: true })
})
export const hapusGaya = wrap(async (req, res) => {
  const g = await gayaDanAkses(req, res, req.params.id); if (!g) return
  const gb = await prisma.gayaGambar.findMany({ where: { bagianId: g.id, berkas: { not: null } }, select: { berkas: true } })
  await prisma.gayaBagian.delete({ where: { id: g.id } })
  for (const x of gb) await unlink(path.join(kartuKerjaDir, path.basename(x.berkas))).catch(() => {})
  return res.json({ success: true })
})
// POST /api/circle/ws/gaya/:id/gambar (multipart gambar[])
export const unggahGaya = wrap(async (req, res) => {
  const files = req.files ?? []
  const g = await prisma.gayaBagian.findUnique({ where: { id: req.params.id } }); if (!g) { await buangBerkas(files); return gagal(res, 404, 'Bagian tidak ditemukan') }
  const a = await akses(req, res, g.studioId); if (!a) { await buangBerkas(files); return }
  if (!a.kelola) { await buangBerkas(files); return gagal(res, 403, 'Hanya admin dan koordinator yang bisa mengubah panduan') }
  if (!files.length) return gagal(res, 422, 'Pilih file dulu')
  const besar = files.find(f => (f.mimetype.startsWith('image/') && f.size > MAKS_GAMBAR) || (adalahAudio(f.mimetype) && f.size > MAKS_VIDEO))
  if (besar) { await buangBerkas(files); return gagal(res, 422, `${besar.originalname}: gambar maksimal 20 MB, audio maksimal 50 MB`) }
  const awal = await prisma.gayaGambar.count({ where: { bagianId: g.id } })
  await prisma.gayaGambar.createMany({ data: files.map((f, i) => ({ bagianId: g.id, nama: String(f.originalname ?? 'gambar').slice(0, 200), berkas: f.filename, mime: f.mimetype, urutan: awal + i })) })
  return res.status(201).json({ success: true })
})
async function gambarGayaDanAkses(req, res, tulis) {
  const x = await prisma.gayaGambar.findUnique({ where: { id: req.params.id }, include: { bagian: { select: { studioId: true } } } })
  if (!x) { gagal(res, 404, 'Gambar tidak ditemukan'); return null }
  const a = await akses(req, res, x.bagian.studioId); if (!a) return null
  if (tulis && !a.kelola) { gagal(res, 403, 'Hanya admin dan koordinator'); return null }
  return x
}
export const lihatGambarGaya = wrap(async (req, res) => {
  const x = await gambarGayaDanAkses(req, res, false); if (!x) return
  if (!x.berkas) return gagal(res, 404, 'Gambar ini berupa tautan')
  res.setHeader('Content-Type', x.mime ?? 'application/octet-stream'); res.setHeader('Cache-Control', 'private, max-age=3600'); res.setHeader('X-Content-Type-Options', 'nosniff')
  return res.sendFile(path.join(kartuKerjaDir, path.basename(x.berkas)))
})
// ── Guidelines dari PDF (29 Des 2026, Kepala Circle): unggah PDF → website membaca teks & gambar → pratinjau → simpan.
// Draf disimpan di memori server 1 jam (file gambar & PDF sudah di folder privat; dihapus kalau batal/kedaluwarsa).
const drafPdf = new Map()
const buangDraf = async (id) => { const x = drafPdf.get(id); if (!x) return; drafPdf.delete(id); for (const b of [x.pdf.berkas, ...x.bagian.flatMap(g => g.gambar.map(m => m.berkas))]) await unlink(path.join(kartuKerjaDir, path.basename(b))).catch(() => {}) }
setInterval(() => { const batas = Date.now() - 3600_000; for (const [id, x] of drafPdf) if (x.waktu < batas) buangDraf(id) }, 10 * 60_000).unref?.()
// POST /api/circle/ws/gaya/pdf (multipart: berkas, studioId, niche)
export const bacaPdfGaya = wrap(async (req, res) => {
  const f = req.file, { studioId } = req.body ?? {}
  const a = await akses(req, res, studioId); if (!a) { await buangBerkas([f]); return }
  if (!a.kelola) { await buangBerkas([f]); return gagal(res, 403, 'Hanya admin dan koordinator yang bisa mengubah panduan') }
  if (!f) return gagal(res, 422, 'Pilih file PDF dulu')
  const daftarN = await nicheStudio(studioId), niche = daftarN.includes(req.body.niche) ? req.body.niche : daftarN[0]
  const h = await uraiPdfGuide(f.path, kartuKerjaDir).catch(() => ({ dukung: false, judul: null, bagian: [] }))
  const id = randomBytes(12).toString('hex')
  const nama = String(f.originalname ?? 'guidelines.pdf').slice(0, 200)
  drafPdf.set(id, { userId: req.user.id, studioId, niche, waktu: Date.now(), pdf: { berkas: f.filename, nama }, judul: h.judul ?? nama.replace(/\.pdf$/i, ''), bagian: h.bagian })
  return res.status(201).json({ success: true, data: { draf: id, dukung: h.dukung, nama, ukuran: f.size, judul: h.judul ?? nama.replace(/\.pdf$/i, ''), bagian: h.bagian.map(b => ({ judul: b.judul, isi: b.isi, gambar: b.gambar.map(g => ({ catatan: g.catatan })) })) } })
})
const ambilDraf = (req, res) => { const x = drafPdf.get(req.params.draf); if (!x || x.userId !== req.user.id) { gagal(res, 404, 'Draf PDF sudah kedaluwarsa. Unggah ulang PDF-nya.'); return null } return x }
// GET /api/circle/ws/gaya/pdf/:draf/gambar/:b/:g — pratinjau gambar draf
export const gambarDrafPdf = wrap(async (req, res) => {
  const x = ambilDraf(req, res); if (!x) return
  const g = x.bagian[+req.params.b]?.gambar[+req.params.g]; if (!g) return gagal(res, 404, 'Gambar tidak ditemukan')
  res.setHeader('Content-Type', g.mime); res.setHeader('Cache-Control', 'private, max-age=600'); res.setHeader('X-Content-Type-Options', 'nosniff')
  return res.sendFile(path.join(kartuKerjaDir, path.basename(g.berkas)))
})
// POST /api/circle/ws/gaya/pdf/:draf/simpan { mode: 'pecah'|'satu', judul?, tanda: { 'b-g': 'OK'|'NO' } } · DELETE /api/circle/ws/gaya/pdf/:draf
export const simpanPdfGaya = wrap(async (req, res) => {
  const x = ambilDraf(req, res); if (!x) return
  const a = await akses(req, res, x.studioId); if (!a) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator yang bisa mengubah panduan')
  const tanda = req.body?.tanda ?? {}, satu = req.body?.mode === 'satu'
  const gb = (bi) => x.bagian[bi].gambar.map((g, gi) => ({ ...g, tanda: ['OK', 'NO'].includes(tanda[`${bi}-${gi}`]) ? tanda[`${bi}-${gi}`] : null }))
  const daftar = satu || !x.bagian.length
    ? [{ judul: teks(req.body?.judul, 160) ?? x.judul, isi: x.bagian.map(b => [b.judul, b.isi].filter(Boolean).join('\n')).join('\n\n').slice(0, 8000), gambar: x.bagian.flatMap((_, bi) => gb(bi)) }]
    : x.bagian.map((b, bi) => ({ judul: b.judul || x.judul, isi: b.isi, gambar: gb(bi) }))
  const oleh = await namaSaya(req)
  let urutan = await prisma.gayaBagian.count({ where: { studioId: x.studioId } })
  for (const [i, b] of daftar.entries()) {
    await prisma.gayaBagian.create({ data: { studioId: x.studioId, niche: x.niche, judul: b.judul.slice(0, 160) || 'Guidelines', isi: b.isi || null, urutan: urutan++, olehNama: oleh,
      gambar: { create: [...b.gambar.map((g, gi) => ({ nama: g.catatan?.slice(0, 200) || `Gambar dari PDF ${gi + 1}`, berkas: g.berkas, mime: g.mime, catatan: g.catatan, tanda: g.tanda, urutan: gi })),
        ...(i === 0 ? [{ nama: x.pdf.nama, berkas: x.pdf.berkas, mime: 'application/pdf', urutan: 999 }] : [])] } } })
  }
  drafPdf.delete(req.params.draf)
  return res.status(201).json({ success: true, data: { bagian: daftar.length } })
})
export const batalPdfGaya = wrap(async (req, res) => {
  const x = ambilDraf(req, res); if (!x) return
  await buangDraf(req.params.draf)
  return res.json({ success: true })
})
// PUT /api/circle/ws/gaya-gambar/:id { catatan?, tanda? }
export const ubahGambarGaya = wrap(async (req, res) => {
  const x = await gambarGayaDanAkses(req, res, true); if (!x) return
  const d = {}
  if (req.body?.catatan !== undefined) d.catatan = teks(req.body.catatan, 300)
  if (req.body?.tanda !== undefined) d.tanda = ['OK', 'NO'].includes(req.body.tanda) ? req.body.tanda : null
  await prisma.gayaGambar.update({ where: { id: x.id }, data: d })
  return res.json({ success: true })
})
// Video dan audio guidelines diputar lewat tautan bertanda tangan 3 jam (bisa di-stream, tanpa memuat seluruh file ke memori)
const tandaMedia = (id, exp) => createHmac('sha256', rahasiaUnduh()).update(`gaya:${id}:${exp}`).digest('base64url')
export const tautanMediaGaya = wrap(async (req, res) => {
  const x = await gambarGayaDanAkses(req, res, false); if (!x) return
  if (!x.berkas) return gagal(res, 404, 'File tidak ditemukan')
  const exp = Math.floor(Date.now() / 1000) + 3 * 3600
  return res.json({ success: true, data: { url: `/api/circle/ws/gaya-media/${x.id}?exp=${exp}&t=${tandaMedia(x.id, exp)}` } })
})
export const mediaGaya = wrap(async (req, res) => {
  const exp = Number(req.query.exp), t = String(req.query.t ?? '')
  const benar = Buffer.from(tandaMedia(req.params.id, exp)), kiriman = Buffer.from(t)
  if (!(exp > Date.now() / 1000) || benar.length !== kiriman.length || !timingSafeEqual(benar, kiriman)) return gagal(res, 403, 'Tautan sudah kedaluwarsa. Muat ulang halaman.')
  const x = await prisma.gayaGambar.findUnique({ where: { id: req.params.id } })
  if (!x?.berkas) return gagal(res, 404, 'File tidak ditemukan')
  res.setHeader('Content-Type', x.mime ?? 'application/octet-stream'); res.setHeader('Cache-Control', 'private, max-age=3600'); res.setHeader('X-Content-Type-Options', 'nosniff')
  return res.sendFile(path.join(kartuKerjaDir, path.basename(x.berkas)))
})
export const hapusGambarGaya = wrap(async (req, res) => {
  const x = await gambarGayaDanAkses(req, res, true); if (!x) return
  await prisma.gayaGambar.delete({ where: { id: x.id } })
  if (x.berkas) await unlink(path.join(kartuKerjaDir, path.basename(x.berkas))).catch(() => {})
  return res.json({ success: true })
})
// POST /api/circle/ws/gaya/impor { studioId, bagian: [{ trelloId, judul, isi, lampiran:[{nama,url}] }] } — dari list GUIDELINES Trello
export const imporGaya = wrap(async (req, res) => {
  const { studioId } = req.body ?? {}
  const a = await akses(req, res, studioId); if (!a) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator')
  let baru = 0, urutan = await prisma.gayaBagian.count({ where: { studioId } })
  for (const b of (Array.isArray(req.body.bagian) ? req.body.bagian : []).slice(0, 50)) {
    const trelloId = teks(b?.trelloId, 40), judul = teks(b?.judul, 160); if (!trelloId || !judul) continue
    if (await prisma.gayaBagian.findUnique({ where: { studioId_trelloId: { studioId, trelloId } }, select: { id: true } })) continue
    await prisma.gayaBagian.create({ data: { studioId, trelloId, judul, isi: teks(b.isi, 8000), urutan: urutan++, olehNama: 'Trello',
      gambar: { create: (Array.isArray(b.lampiran) ? b.lampiran : []).slice(0, 20).map((l, i) => ({ nama: teks(l?.nama, 200) ?? 'lampiran', url: tautanSah(l?.url), urutan: i })).filter(l => l.url) } } })
    baru++
  }
  return res.json({ success: true, data: { baru } })
})

// PANDUAN PRODUKSI (23 Des 2026): pengelola mendapat panduan admin, anggota lain panduan illustrator. Isi: src/data/panduan-produksi-*.md
const PANDUAN_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data')
// GET /api/circle/ws/panduan?studioId
export const panduan = wrap(async (req, res) => {
  const a = await akses(req, res, req.query.studioId); if (!a) return
  const musik = (await kolomStudio(req.query.studioId)).musik
  const jenis = a.kelola ? 'admin' : musik ? 'producer' : 'illustrator'
  const md = await fs.promises.readFile(path.join(PANDUAN_DIR, `panduan-produksi-${musik ? 'musik-' : ''}${a.kelola ? 'admin' : musik ? 'producer' : 'illustrator'}.md`), 'utf8')
  return res.json({ success: true, data: { jenis, md } })
})

// PUT /api/circle/ws/jenis { studioId, jenis: 'MUSIK' | null } — istilah Produksi per studio (pengelola unit)
export const aturJenis = wrap(async (req, res) => {
  const { studioId } = req.body ?? {}
  const a = await akses(req, res, studioId); if (!a) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator yang bisa mengubah jenis studio')
  const jenis = req.body.jenis === 'MUSIK' ? 'MUSIK' : null
  await prisma.studio.update({ where: { id: studioId }, data: { jenisWs: jenis } })
  return res.json({ success: true, data: { jenis } })
})
// PUT /api/circle/ws/template { studioId, templateWs: [{ judul, jenis, brief }] } — 29 Des 2026: template card diatur dari web kerja (admin/koordinator)
export const aturTemplate = wrap(async (req, res) => {
  const { studioId } = req.body ?? {}
  const a = await akses(req, res, studioId); if (!a) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator yang bisa mengatur template')
  if (!Array.isArray(req.body.templateWs)) return gagal(res, 422, 'Daftar template tidak sah')
  const templateWs = templateSah(req.body.templateWs) ?? []
  await prisma.studio.update({ where: { id: studioId }, data: { templateWs } })
  return res.json({ success: true, data: { templateWs } })
})

// PUT /api/circle/ws/kolom { studioId, kolom: [{ nama, tahap, lama }] } — 29 Des 2026 (masukan tim): tiap studio menyusun
// kolomnya sendiri (tambah, ganti nama, hapus, urutan). lama = nama kolom sebelumnya (kosong = kolom baru). Kolom yang masih
// berisi card tidak bisa dihapus atau diganti artinya. Studio yang masih memakai tahap bawaan pindah ke kolom sendiri.
export const aturKolom = wrap(async (req, res) => {
  const { studioId } = req.body ?? {}
  const a = await akses(req, res, studioId); if (!a) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator yang bisa mengatur kolom')
  if (!Array.isArray(req.body.kolom)) return gagal(res, 422, 'Daftar kolom tidak sah')
  const baru = [], peta = new Map(), lihat = new Set()
  for (const x of req.body.kolom.slice(0, 30)) {
    const nama = teks(x?.nama, 40); if (!nama) return gagal(res, 422, 'Nama kolom tidak boleh kosong')
    if (lihat.has(nama.toUpperCase())) return gagal(res, 422, `Nama kolom "${nama}" dobel`)
    if (!TAHAP.includes(x?.tahap) || x.tahap === 'APPROVED') return gagal(res, 422, `Arti kolom "${nama}" belum dipilih`)
    lihat.add(nama.toUpperCase()); const c = { nama, tahap: x.tahap }; baru.push(c)
    const lama = teks(x?.lama, 40); if (lama) peta.set(lama, c)
  }
  if (baru.length < 2) return gagal(res, 422, 'Minimal 2 kolom')
  if (!baru.some(c => c.tahap === 'DONE')) return gagal(res, 422, 'Harus ada minimal 1 kolom berarti Selesai (untuk Archive)')
  const ks = await kolomStudio(studioId), lamaDaftar = ks.kolom ?? KOLOM_BAWAAN
  // 29 Des 2026 (Kepala Circle): semua studio memakai alur otomatis; kolom bebas ala Trello hanya untuk studio yang sudah memakainya
  if (!ks.kolom) return gagal(res, 409, 'Studio ini memakai alur otomatis. Atur nama dan urutan tahap lewat Atur tahap.')
  // 29 Des 2026: simpan tanpa perubahan tidak mengubah papan (studio bawaan tetap memakai tahap bawaan)
  if (baru.length === lamaDaftar.length && baru.every((c, i) => c.nama === lamaDaftar[i].nama && c.tahap === lamaDaftar[i].tahap)) return res.json({ success: true, data: { kolomWs: ks.kolom, tidakBerubah: true } })
  const kartu = await prisma.kartuKerja.findMany({ where: { studioId, arsipPada: null }, select: { id: true, kolom: true, tahap: true, pelemparNama: true, orderId: true, freelanceId: true } })
  const fl = ks.musik ? await freelancePerOrder(kartu.map(k => k.orderId).filter(Boolean)) : new Map()
  const isi = new Map() // nama kolom lama → id card
  for (const k of kartu) {
    if (kolomUntuk(ks, k, fl) !== ks.kolom) continue // card papan Freelance studio musik tidak ikut
    const n = kolomKartu(lamaDaftar, k); if (!isi.has(n)) isi.set(n, []); isi.get(n).push(k)
  }
  for (const [n, ks0] of isi) {
    const m = peta.get(n), asal = lamaDaftar.find(c => c.nama === n)
    if (!m) return gagal(res, 409, `Kolom "${n}" masih berisi ${ks0.length} card. Pindahkan dulu card-nya.`)
    if (asal && m.tahap !== asal.tahap) return gagal(res, 409, `Kolom "${n}" masih berisi ${ks0.length} card, jadi artinya belum bisa diganti. Pindahkan dulu card-nya.`)
  }
  await prisma.studio.update({ where: { id: studioId }, data: { kolomWs: baru } })
  const nama = await namaSaya(req)
  for (const [n, ks0] of isi) {
    const tujuan = peta.get(n).nama
    const ganti = ks0.filter(k => k.kolom !== tujuan).map(k => k.id)
    if (ganti.length) await prisma.kartuKerja.updateMany({ where: { id: { in: ganti } }, data: { kolom: tujuan } })
    // Final di-approve tidak punya kolom sendiri: card-nya ikut selesai (masuk Archive 24 jam lagi)
    for (const k of ks0.filter(x => x.tahap === 'APPROVED')) {
      await prisma.kartuKerja.update({ where: { id: k.id }, data: { tahap: 'DONE', selesaiPada: new Date() } }); await sinkronOrder(k, 'DONE')
      await catat(k.id, `Pindah ke ${tujuan} (kolom diatur ulang)`, nama, 'PINDAH', req.user.id)
    }
  }
  return res.json({ success: true, data: { kolomWs: baru } })
})
// PUT /api/circle/ws/tahap { studioId, nama: {TODO,TUNGGU,REVISI,APPROVED,DONE}, kerja: [{ kunci?, nama }] } — 29 Des 2026:
// ganti nama tahap dan susun tahap kerja (tambah, hapus, urutan). Alur tetap otomatis. Tahap kerja yang masih dipakai card aktif tidak bisa dihapus.
export const aturTahap = wrap(async (req, res) => {
  const { studioId } = req.body ?? {}
  const a = await akses(req, res, studioId); if (!a) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator yang bisa mengatur tahap')
  if ((await kolomStudio(studioId)).kolom) return gagal(res, 409, 'Studio ini memakai kolom sendiri. Atur lewat Atur kolom.')
  if (!Array.isArray(req.body.kerja)) return gagal(res, 422, 'Daftar tahap kerja tidak sah')
  const lama = await alurStudio(studioId)
  const nama = {}
  for (const t of STATUS_TETAP) { const n = teks(req.body.nama?.[t], 40); if (!n) return gagal(res, 422, 'Nama tahap tidak boleh kosong'); nama[t] = n }
  const kerja = [], lihatN = new Set(Object.values(nama).map(n => n.toUpperCase()))
  if (lihatN.size < STATUS_TETAP.length) return gagal(res, 422, 'Nama tahap tidak boleh dobel')
  for (const c of req.body.kerja.slice(0, 20)) {
    const n = teks(c?.nama, 40); if (!n) return gagal(res, 422, 'Nama tahap kerja tidak boleh kosong')
    if (lihatN.has(n.toUpperCase())) return gagal(res, 422, `Nama tahap "${n}" dobel`)
    lihatN.add(n.toUpperCase())
    const kunci = lama.urut.includes(c?.kunci) ? c.kunci : 'K' + randomBytes(4).toString('hex').slice(0, 6)
    kerja.push({ kunci, nama: n })
  }
  if (!kerja.length) return gagal(res, 422, 'Minimal 1 tahap kerja')
  const dihapus = lama.urut.filter(t => !kerja.some(c => c.kunci === t))
  if (dihapus.length) {
    const dipakai = await prisma.kartuKerja.findMany({ where: { studioId, arsipPada: null, OR: [{ tahap: { in: dihapus } }, { tahap: { in: ['TUNGGU', 'REVISI'] }, tahapKerja: { in: dihapus } }] }, select: { tahap: true, tahapKerja: true } })
    if (dipakai.length) { const t = adalahKerja(dipakai[0].tahap) ? dipakai[0].tahap : dipakai[0].tahapKerja; return gagal(res, 409, `Tahap "${lama.nm(t)}" masih dipakai ${dipakai.length} card. Pindahkan dulu card-nya.`) }
  }
  // nama tahap kerja yang dihapus tetap disimpan supaya riwayat dan Archive masih terbaca
  const simpanLama = { ...lama.lama, ...Object.fromEntries(lama.kerja.filter(c => dihapus.includes(c.kunci)).map(c => [c.kunci, c.nama])) }
  const tahapWs = { nama, kerja, lama: simpanLama }
  await prisma.studio.update({ where: { id: studioId }, data: { tahapWs } })
  return res.json({ success: true, data: { alur: (await alurStudio(studioId)).kirim } })
})
// PUT /api/circle/ws/tampil { studioId, tampilWs: { latar, cover, akun, orang, deadline } }
export const aturTampil = wrap(async (req, res) => {
  const { studioId } = req.body ?? {}
  const a = await akses(req, res, studioId); if (!a) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator yang bisa mengatur tampilan papan')
  const tampilWs = tampilSah(req.body.tampilWs)
  await prisma.studio.update({ where: { id: studioId }, data: { tampilWs } })
  return res.json({ success: true, data: { tampilWs } })
})

// ── SOURCE FILE (23 Des 2026): PSD dkk maks 500 MB, diunduh lewat tautan bertanda tangan 10 menit (tanpa memuat file ke memori browser)
const rahasiaUnduh = () => process.env.JWT_SECRET || 'rahasia'
const tandaUnduh = (id, exp) => createHmac('sha256', rahasiaUnduh()).update(`sumber:${id}:${exp}`).digest('base64url')
// POST /api/circle/ws/kartu/:id/sumber (multipart: berkas)
export const unggahSumber = wrap(async (req, res) => {
  const f = req.file
  const k = await prisma.kartuKerja.findUnique({ where: { id: req.params.id }, include: { jadwal: true } })
  if (!k) { await buangBerkas([f]); return gagal(res, 404, 'Card tidak ditemukan') }
  const a = await akses(req, res, k.studioId); if (!a) { await buangBerkas([f]); return }
  if (!f) return gagal(res, 422, 'Pilih file dulu')
  if (!(a.kelola || (milik(k, req.user.id) && !a.lihatSaja))) { await buangBerkas([f]); return gagal(res, 403, 'Card ini bukan tugasmu') }
  const nama = await namaSaya(req)
  const l = await prisma.kartuLampiran.create({ data: { kartuId: k.id, nama: String(f.originalname ?? 'source').slice(0, 200), berkas: f.filename, mime: f.mimetype, ukuran: f.size, jenis: 'SUMBER', tahap: adalahKerja(k.tahap) ? k.tahap : k.tahapKerja ?? null, olehId: req.user.id, olehNama: nama } })
  await catat(k.id, `Source file diunggah: ${l.nama}`, nama)
  return res.status(201).json({ success: true, data: { id: l.id } })
})
// POST /api/circle/ws/lampiran/:id/tautan-unduh → { url } berlaku 10 menit
export const tautanUnduh = wrap(async (req, res) => {
  const [l] = await lampiranDanAkses(req, res); if (!l) return
  if (l.jenis !== 'SUMBER' || !l.berkas) return gagal(res, 404, 'Source file tidak ditemukan')
  const exp = Math.floor(Date.now() / 1000) + 600
  return res.json({ success: true, data: { url: `/api/circle/ws/unduh/${l.id}?exp=${exp}&t=${tandaUnduh(l.id, exp)}` } })
})
// GET /api/circle/ws/unduh/:id?exp&t — tanpa login, cukup tanda tangan yang masih berlaku
export const unduhSumber = wrap(async (req, res) => {
  const exp = Number(req.query.exp), t = String(req.query.t ?? '')
  const benar = Buffer.from(tandaUnduh(req.params.id, exp)), kiriman = Buffer.from(t)
  if (!(exp > Date.now() / 1000) || benar.length !== kiriman.length || !timingSafeEqual(benar, kiriman)) return gagal(res, 403, 'Tautan unduh sudah kedaluwarsa. Klik Unduh lagi dari card.')
  const l = await prisma.kartuLampiran.findUnique({ where: { id: req.params.id } })
  if (!l || l.jenis !== 'SUMBER' || !l.berkas) return gagal(res, 404, 'Source file tidak ditemukan')
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Cache-Control', 'private, no-store')
  return res.download(lokasiBerkas(l), l.nama.replace(/[\r\n"]/g, '_'))
})
// Hapus otomatis source file 30 hari setelah card Done (dipanggil cron harian di app.js)
export async function bersihkanSumber() {
  const batas = new Date(Date.now() - 30 * 86400000)
  const daftar = await prisma.kartuLampiran.findMany({ where: { OR: [{ jenis: 'SUMBER' }, { jenis: 'HASIL', mime: { startsWith: 'video/' } }], berkas: { not: null }, kartu: { tahap: 'DONE', selesaiPada: { lt: batas } } }, select: { id: true, kartuId: true, nama: true, berkas: true, jenis: true } })
  for (const l of daftar) {
    await unlink(lokasiBerkas(l)).catch(() => {})
    await prisma.kartuLampiran.delete({ where: { id: l.id } }).catch(() => {})
    await catat(l.kartuId, `File dihapus otomatis (30 hari setelah Done): ${l.nama}`, 'Sistem')
  }
  return daftar.length
}

// ── BRIEF PDF (23 Des 2026): teks PDF masuk Detail brief, gambar di dalamnya masuk moodboard. PDF asli tetap tersimpan (jenis BRIEF).
async function terapkanPdf(k, filePdf, olehNama) {
  const h = await uraiPdf(filePdf, kartuKerjaDir).catch(() => ({ dukung: false, teks: '', size: null, gambar: [] }))
  const sekarang = await prisma.kartuKerja.findUnique({ where: { id: k.id }, select: { briefDetail: true, briefSize: true } })
  const d = {}
  if (h.teks) {
    const blok = `Isi PDF brief (diambil otomatis, cek lagi):\n${h.teks}`
    d.briefDetail = (sekarang?.briefDetail ? `${sekarang.briefDetail}\n\n${blok}` : blok).slice(0, 6000)
    d.briefDiubahPada = new Date()
  }
  if (h.size && !sekarang?.briefSize) d.briefSize = h.size
  if (Object.keys(d).length) await prisma.kartuKerja.update({ where: { id: k.id }, data: d })
  const awal = await prisma.kartuLampiran.count({ where: { kartuId: k.id, jenis: 'MOODBOARD' } })
  for (const [i, g] of h.gambar.entries()) await prisma.kartuLampiran.create({ data: { kartuId: k.id, nama: `Referensi dari PDF ${i + 1}`, berkas: g.berkas, mime: 'image/png', ukuran: g.ukuran, jenis: 'MOODBOARD', diBrief: true, urutan: awal + i, olehNama } })
  await catat(k.id, !h.dukung ? 'PDF brief disimpan (server belum bisa mengurai PDF)' : `PDF brief diurai: ${h.teks ? 'teks masuk Detail brief' : 'tanpa teks'}, ${h.gambar.length} gambar masuk moodboard`, olehNama)
  return h
}
// POST /api/circle/ws/kartu/:id/brief-pdf (multipart: berkas) — admin/koordinator
export const unggahBriefPdf = wrap(async (req, res) => {
  const f = req.file
  const k = await prisma.kartuKerja.findUnique({ where: { id: req.params.id }, include: { jadwal: true } })
  if (!k) { await buangBerkas([f]); return gagal(res, 404, 'Card tidak ditemukan') }
  const a = await akses(req, res, k.studioId); if (!a) { await buangBerkas([f]); return }
  if (!a.kelola) { await buangBerkas([f]); return gagal(res, 403, 'Hanya admin dan koordinator yang bisa mengunggah brief') }
  if (!f) return gagal(res, 422, 'Pilih file PDF dulu')
  const nama = await namaSaya(req)
  await prisma.kartuLampiran.create({ data: { kartuId: k.id, nama: String(f.originalname ?? 'brief.pdf').slice(0, 200), berkas: f.filename, mime: 'application/pdf', ukuran: f.size, jenis: 'BRIEF', olehId: req.user.id, olehNama: nama } })
  const h = await terapkanPdf(k, f.path, nama)
  return res.status(201).json({ success: true, data: { dukung: h.dukung, adaTeks: !!h.teks, gambar: h.gambar.length } })
})


// ===== FREELANCE (26 Des 2026, keputusan Kepala Circle) =====
// Freelance tidak diberi akun. Tiap freelance (TalentEksternal) per studio dapat LINK PRIBADI berisi token acak: halaman /freelance/:token
// menampilkan card order yang ia pegang (tim order di Daily Sheet), tempat ia mengunggah gambar hasil, menulis catatan progres, dan
// mengirim hasil ke admin. Freelance boleh melihat fee-nya sendiri. Approve/revisi tetap oleh admin di Workspace (tab Freelance).
async function freelancePerOrder(orderIds) {
  const peta = new Map()
  if (!orderIds.length) return peta
  const asg = await prisma.assignmentProduksi.findMany({ where: { orderId: { in: orderIds }, talentEksternalId: { not: null } }, select: { orderId: true, talentEksternalId: true, talentEksternal: { select: { nama: true } }, namaEksternal: true } })
  for (const x of asg) {
    const l = peta.get(x.orderId) ?? []
    if (!l.some(f => f.id === x.talentEksternalId)) l.push({ id: x.talentEksternalId, nama: x.talentEksternal?.nama ?? x.namaEksternal ?? 'Freelance' })
    peta.set(x.orderId, l)
  }
  return peta
}
// GET /api/circle/ws/freelance?studioId — daftar freelance yang memegang card aktif + link pribadinya (pengelola)
export const daftarFreelance = wrap(async (req, res) => {
  const { studioId } = req.query
  const a = await akses(req, res, studioId); if (!a) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator')
  const kartu = await prisma.kartuKerja.findMany({ where: { studioId, arsipPada: null, OR: [{ orderId: { not: null } }, { freelanceId: { not: null } }] }, select: { orderId: true, freelanceId: true } })
  const fl = await freelancePerOrder(kartu.map(k => k.orderId).filter(Boolean))
  const flNama = await namaFreelance(kartu.map(k => k.freelanceId).filter(Boolean))
  const hit = new Map()
  for (const k of kartu) for (const f of gabungFl(fl.get(k.orderId), k, flNama)) hit.set(f.id, { ...f, kartu: (hit.get(f.id)?.kartu ?? 0) + 1 })
  const tautan = await prisma.freelanceTautan.findMany({ where: { studioId, talentEksternalId: { in: [...hit.keys()] } }, select: { talentEksternalId: true, token: true } })
  const tok = new Map(tautan.map(t => [t.talentEksternalId, t.token]))
  return res.json({ success: true, data: [...hit.values()].map(f => ({ ...f, token: tok.get(f.id) ?? null })).sort((x, y) => x.nama.localeCompare(y.nama, 'id')) })
})
// POST /api/circle/ws/freelance/:talentId/tautan { studioId, ganti } — buat (atau ganti) link pribadi freelance
export const tautanFreelance = wrap(async (req, res) => {
  const { studioId, ganti } = req.body ?? {}
  const a = await akses(req, res, studioId); if (!a) return
  if (!a.kelola || a.lihatSaja) return gagal(res, 403, 'Hanya admin dan koordinator')
  const talentId = String(req.params.talentId)
  const ada = (await prisma.assignmentProduksi.count({ where: { talentEksternalId: talentId, order: { studioId } } })) + (await prisma.kartuKerja.count({ where: { studioId, freelanceId: talentId } }))
  if (!ada) return gagal(res, 404, 'Freelance ini tidak memegang order di studio ini')
  const lama = await prisma.freelanceTautan.findUnique({ where: { studioId_talentEksternalId: { studioId, talentEksternalId: talentId } } })
  if (lama && !ganti) return res.json({ success: true, data: { token: lama.token } })
  const token = randomBytes(18).toString('base64url')
  const t = lama ? await prisma.freelanceTautan.update({ where: { id: lama.id }, data: { token } }) : await prisma.freelanceTautan.create({ data: { studioId, talentEksternalId: talentId, token } })
  return res.json({ success: true, data: { token: t.token } })
})
async function dariToken(req, res) {
  const token = String(req.params.token ?? '')
  if (!/^[\w-]{16,40}$/.test(token)) { gagal(res, 404, 'Link tidak ditemukan'); return null }
  const t = await prisma.freelanceTautan.findUnique({ where: { token } })
  if (!t) { gagal(res, 404, 'Link tidak ditemukan atau sudah diganti. Minta link baru ke admin.'); return null }
  const asg = await prisma.assignmentProduksi.findMany({ where: { talentEksternalId: t.talentEksternalId, order: { studioId: t.studioId, status: { not: 'BATAL' } } }, select: { orderId: true, feeTalent: true } })
  const fee = new Map(); for (const x of asg) fee.set(x.orderId, (fee.get(x.orderId) ?? 0) + (x.feeTalent ?? 0))
  const nama = (await prisma.talentEksternal.findUnique({ where: { id: t.talentEksternalId }, select: { nama: true } }))?.nama ?? 'Freelance'
  return { t, fee, nama, milik: (k) => k.studioId === t.studioId && (k.freelanceId === t.talentEksternalId || (!!k.orderId && fee.has(k.orderId))) }
}
async function kartuMilikFreelance(req, res, ctx) {
  const k = await prisma.kartuKerja.findUnique({ where: { id: String(req.params.id) } })
  if (!k || !ctx.milik(k)) { gagal(res, 404, 'Card tidak ditemukan'); return null }
  return k
}
// GET /api/circle/ws/publik/fl/:token
export const freelancePublik = wrap(async (req, res) => {
  const ctx = await dariToken(req, res); if (!ctx) return
  const st = await prisma.studio.findUnique({ where: { id: ctx.t.studioId }, select: { nama: true } })
  const kartu = await prisma.kartuKerja.findMany({ where: { studioId: ctx.t.studioId, arsipPada: null, OR: [{ orderId: { in: [...ctx.fee.keys()] } }, { freelanceId: ctx.t.talentEksternalId }] }, orderBy: [{ deadline: 'asc' }, { createdAt: 'asc' }],
    include: { revisi: { where: { status: 'HARUS' }, orderBy: { createdAt: 'desc' }, take: 1 }, lampiran: { where: { OR: [{ jenis: { in: ['HASIL', 'MOODBOARD'] }, berkas: { not: null } }, { jenis: 'SUMBER', olehNama: { endsWith: '(freelance)' } }] }, orderBy: { createdAt: 'asc' }, select: { id: true, jenis: true, tahap: true, revisiId: true, nama: true, url: true, mime: true } }, riwayat: { orderBy: { createdAt: 'desc' }, take: 5, select: { teks: true, olehNama: true, createdAt: true } } } })
  return res.json({ success: true, data: { nama: ctx.nama, studio: st?.nama ?? null, alur: (await alurStudio(ctx.t.studioId)).kirim, kartu: kartu.map(k => ({
    id: k.id, judul: k.judul, jenis: k.jenis, tahap: k.tahap, tahapKerja: k.tahapKerja, deadline: k.deadline, brief: k.briefDetail, ukuran: k.briefSize, sumber: k.briefSource, driveUrl: k.driveUrl, fee: (k.orderId && ctx.fee.get(k.orderId)) || k.freelanceFee || null,
    sumberFile: k.lampiran.filter(l => l.jenis === 'SUMBER').map(l => ({ id: l.id, nama: l.nama, url: l.url ?? null })),
    revisi: k.revisi[0] ? { id: k.revisi[0].id, tahap: k.revisi[0].tahap, notes: k.revisi[0].notes } : null,
    moodboard: k.lampiran.filter(l => l.jenis === 'MOODBOARD').map(l => l.id),
    hasil: k.lampiran.filter(l => l.jenis === 'HASIL').map(l => ({ id: l.id, tahap: l.tahap, revisiId: l.revisiId, video: String(l.mime ?? '').startsWith('video/') })),
    riwayat: k.riwayat,
  })) } })
})
// GET /api/circle/ws/publik/fl/:token/gambar/:lampiranId
export const freelanceGambar = wrap(async (req, res) => {
  const ctx = await dariToken(req, res); if (!ctx) return
  const l = await prisma.kartuLampiran.findUnique({ where: { id: String(req.params.lampiranId) }, select: { berkas: true, mime: true, jenis: true, kartu: { select: { studioId: true, orderId: true, freelanceId: true } } } })
  if (!l?.berkas || !['HASIL', 'MOODBOARD'].includes(l.jenis) || !ctx.milik(l.kartu)) return gagal(res, 404, 'Tidak ditemukan')
  res.setHeader('Content-Type', l.mime ?? 'application/octet-stream'); res.setHeader('Cache-Control', 'private, max-age=600'); res.setHeader('X-Content-Type-Options', 'nosniff')
  return res.sendFile(path.join(kartuKerjaDir, path.basename(l.berkas)))
})
// POST /api/circle/ws/publik/fl/:token/kartu/:id/gambar (multipart 'gambar') — gambar hasil dari freelance
export const freelanceUnggah = wrap(async (req, res) => {
  const files = req.files ?? []
  const ctx = await dariToken(req, res); if (!ctx) { await buangBerkas(files); return }
  const k = await kartuMilikFreelance(req, res, ctx); if (!k) { await buangBerkas(files); return }
  if (!files.length) return gagal(res, 422, 'Pilih gambar dulu')
  if (files.some(f => !f.size)) { await buangBerkas(files); return gagal(res, 422, 'Ada file yang kosong. Kalau file dari iCloud, simpan dulu ke perangkat lalu pilih ulang.') }
  // Gambar biasa maks 20 MB; video MP4 dan GIF animasi maks 50 MB (batas multer)
  if (files.some(f => !/^(video\/mp4|image\/gif)$/i.test(f.mimetype) && f.size > MAKS_GAMBAR)) { await buangBerkas(files); return gagal(res, 422, 'Gambar maksimal 20 MB. Video MP4 dan GIF maksimal 50 MB.') }
  if (!adalahKerja(k.tahap) && k.tahap !== 'REVISI') { await buangBerkas(files); return gagal(res, 409, 'Card ini sedang tidak dikerjakan') }
  const rev = k.tahap === 'REVISI' ? await prisma.kartuRevisi.findFirst({ where: { kartuId: k.id, status: 'HARUS' }, orderBy: { createdAt: 'desc' } }) : null
  const tahap = adalahKerja(k.tahap) ? k.tahap : k.tahapKerja ?? null
  const urutanAwal = await prisma.kartuLampiran.count({ where: { kartuId: k.id, jenis: 'HASIL' } })
  for (const [i, f] of files.entries()) await prisma.kartuLampiran.create({ data: { kartuId: k.id, nama: String(f.originalname ?? 'gambar').slice(0, 200), berkas: f.filename, mime: f.mimetype, ukuran: f.size, jenis: 'HASIL', tahap, revisiId: rev?.id ?? null, urutan: urutanAwal + i } })
  await catat(k.id, `${files.length} file hasil diunggah`, `${ctx.nama} (freelance)`)
  return res.status(201).json({ success: true, data: { jumlah: files.length } })
})
// POST /api/circle/ws/publik/fl/:token/kartu/:id/aksi { aksi: mulai|kirim|kirimRevisi|catatan, teks }
export const freelanceAksi = wrap(async (req, res) => {
  const ctx = await dariToken(req, res); if (!ctx) return
  const k = await kartuMilikFreelance(req, res, ctx); if (!k) return
  const oleh = `${ctx.nama} (freelance)`, aksiNya = req.body?.aksi
  const al = await alurStudio(k.studioId), nm = al.nm
  const ubahTahap = async (tahap, tahapKerja, pesan) => {
    await prisma.kartuKerja.update({ where: { id: k.id }, data: { tahap, tahapKerja } })
    await sinkronOrder(k, tahap); await catat(k.id, pesan, oleh, JENIS_AKSI[aksiNya] ?? null)
    const pa = PUSH_AKSI[aksiNya]; if (pa) pushKartu(k, pa[0], pa[1], `${k.judul}: ${pesan} (${ctx.nama})`)
    return res.json({ success: true, data: { tahap } })
  }
  const adaHasil = (where) => prisma.kartuLampiran.count({ where: { kartuId: k.id, jenis: 'HASIL', berkas: { not: null }, ...where } })
  switch (aksiNya) {
    case 'catatan': {
      const t = teks(req.body.teks, 280); if (!t) return gagal(res, 422, 'Tulis catatannya dulu')
      await catat(k.id, `Progres: ${t}`, oleh)
      return res.json({ success: true, data: { ok: true } })
    }
    case 'drive': { // source file berupa link Drive
      const url = tautanSah(req.body.url); if (!url) return gagal(res, 422, 'Link harus diawali http:// atau https://')
      await prisma.kartuLampiran.create({ data: { kartuId: k.id, nama: 'Link source file', url, jenis: 'SUMBER', tahap: adalahKerja(k.tahap) ? k.tahap : k.tahapKerja ?? null, olehNama: oleh } })
      await catat(k.id, 'Link source file dikirim', oleh)
      return res.json({ success: true, data: { ok: true } })
    }
    case 'mulai':
      if (k.tahap !== 'TODO') return gagal(res, 409, 'Card sudah dimulai')
      return ubahTahap(al.urut[0], null, 'Mulai dikerjakan')
    case 'kirim':
      if (!adalahKerja(k.tahap)) return gagal(res, 409, 'Card tidak sedang di tahap kerja')
      if (!(await adaHasil({ tahap: k.tahap, revisiId: null }))) return gagal(res, 422, `Unggah minimal 1 gambar hasil ${nm(k.tahap)} dulu`)
      return ubahTahap('TUNGGU', k.tahap, `Hasil ${nm(k.tahap)} dikirim untuk approval`)
    case 'kirimRevisi': {
      if (k.tahap !== 'REVISI') return gagal(res, 409, 'Card tidak sedang direvisi')
      const rev = await prisma.kartuRevisi.findFirst({ where: { kartuId: k.id, status: 'HARUS' }, orderBy: { createdAt: 'desc' } })
      if (rev) {
        if (!(await adaHasil({ revisiId: rev.id }))) return gagal(res, 422, 'Unggah minimal 1 gambar hasil revisi dulu')
        await prisma.kartuRevisi.update({ where: { id: rev.id }, data: { status: 'DIKIRIM' } })
      }
      return ubahTahap('TUNGGU', k.tahapKerja, `Hasil revisi ${nm(k.tahapKerja)} dikirim`)
    }
    default: return gagal(res, 422, 'Aksi tidak dikenal')
  }
})

async function namaFreelance(ids) {
  if (!ids.length) return new Map()
  return new Map((await prisma.talentEksternal.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, nama: true } })).map(t => [t.id, t.nama]))
}
function gabungFl(dariOrder, k, flNama) {
  const l = [...(dariOrder ?? [])]
  if (k.freelanceId && !l.some(f => f.id === k.freelanceId)) l.unshift({ id: k.freelanceId, nama: flNama.get(k.freelanceId) ?? 'Freelance' })
  return l
}
// GET /api/circle/ws/freelance/db?studioId — database freelance yang terlihat oleh studio (untuk dipilih di card)
export const dbFreelance = wrap(async (req, res) => {
  const { studioId } = req.query
  const a = await akses(req, res, studioId); if (!a) return
  if (!a.kelola) return gagal(res, 403, 'Hanya admin dan koordinator')
  const l = await lingkupStudio(studioId)
  const d = await prisma.talentEksternal.findMany({ where: { aktif: true, ...whereFreelancerTerlihat(l, studioId) }, select: { id: true, nama: true, skill: true }, orderBy: { nama: 'asc' }, take: 300 })
  return res.json({ success: true, data: d })
})
// PUT /api/circle/ws/kartu/:id/freelance { talentId | null, fee } — pilih freelance untuk card; bila card punya order Daily Sheet,
// freelance & fee ikut dicatat di tim order (supaya muncul di Bayar freelance)
export const aturFreelance = wrap(async (req, res) => {
  const [k, a] = await kartuDanAkses(req, res, req.params.id); if (!k) return
  if (!a.kelola || a.lihatSaja) return gagal(res, 403, 'Hanya admin dan koordinator')
  const talentId = req.body?.talentId ? String(req.body.talentId) : null
  const feeMentah = req.body?.fee
  const fee = feeMentah === '' || feeMentah == null ? null : Number(String(feeMentah).replace(/[^\d]/g, ''))
  if (fee != null && (!Number.isFinite(fee) || fee < 0 || fee > 2_000_000_000)) return gagal(res, 422, 'Fee tidak valid')
  let t = null
  if (talentId) {
    const l = await lingkupStudio(k.studioId)
    t = await prisma.talentEksternal.findFirst({ where: { id: talentId, aktif: true, ...whereFreelancerTerlihat(l, k.studioId) }, select: { id: true, nama: true } })
    if (!t) return gagal(res, 422, 'Freelance tidak ditemukan di database')
  }
  const lama = k.freelanceId
  await prisma.kartuKerja.update({ where: { id: k.id }, data: { freelanceId: t?.id ?? null, freelanceFee: t ? fee : null } })
  if (k.orderId) {
    if (lama && lama !== t?.id) await prisma.assignmentProduksi.deleteMany({ where: { orderId: k.orderId, talentEksternalId: lama } })
    if (t) {
      const ada = await prisma.assignmentProduksi.findFirst({ where: { orderId: k.orderId, talentEksternalId: t.id } })
      if (ada) await prisma.assignmentProduksi.update({ where: { id: ada.id }, data: { feeTalent: fee } })
      else await prisma.assignmentProduksi.create({ data: { orderId: k.orderId, namaEksternal: t.nama, tipeEksternal: 'FREELANCER_PERORANGAN', talentEksternalId: t.id, feeTalent: fee, peran: 'Freelance' } })
    }
  }
  await catat(k.id, t ? `Dikerjakan freelance: ${t.nama}${fee ? ` · fee Rp ${fee.toLocaleString('id-ID')}` : ''}` : 'Freelance dilepas dari card', await namaSaya(req))
  return res.json({ success: true, data: { freelanceId: t?.id ?? null } })
})
// POST /api/circle/ws/publik/fl/:token/kartu/:id/sumber (multipart 'berkas', ≤500 MB) — source file dari freelance
export const freelanceSumber = wrap(async (req, res) => {
  const f = req.file
  const ctx = await dariToken(req, res); if (!ctx) { await buangBerkas([f].filter(Boolean)); return }
  const k = await kartuMilikFreelance(req, res, ctx); if (!k) { await buangBerkas([f].filter(Boolean)); return }
  if (!f) return gagal(res, 422, 'Pilih file dulu')
  if (!f.size) { await buangBerkas([f]); return gagal(res, 422, 'File kosong. Kalau dari iCloud, simpan dulu ke perangkat lalu pilih ulang.') }
  const oleh = `${ctx.nama} (freelance)`
  await prisma.kartuLampiran.create({ data: { kartuId: k.id, nama: String(f.originalname ?? 'source').slice(0, 200), berkas: f.filename, mime: f.mimetype, ukuran: f.size, jenis: 'SUMBER', tahap: adalahKerja(k.tahap) ? k.tahap : k.tahapKerja ?? null, olehNama: oleh } })
  await catat(k.id, `Source file diunggah: ${String(f.originalname ?? 'source').slice(0, 120)}`, oleh)
  return res.status(201).json({ success: true, data: { ok: true } })
})
