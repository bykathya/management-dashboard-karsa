import prisma from '../prisma.js'
import { studioBolehDilihat, peranStudio } from './circle.js'

// AKUN JUALAN per studio + status "Mulai di sini" (21 Okt 2026). Tabel sama dengan modul Produksi Ekosistem (AkunProduksi) —
// koordinator ke atas boleh menambah/ubah/hapus dari web circle supaya dropdown "Masuk lewat akun" terisi.
// feePersen disimpan sebagai pecahan (0.2 = 20%), sama seperti di Ekosistem.
// WhatsApp/Telegram/Instagram: order yang masuk dari luar marketplace (10 Nov 2026, masukan tim) — tetap dicatat sebagai akun agar tampil di analitik; omzetnya masuk kolom "Lainnya" di laporan mingguan
const PLATFORM = ['Fiverr', 'Etsy', 'Upwork', 'Vgen', 'Ko-fi', 'Artistree', 'Komunitas', 'WhatsApp', 'Telegram', 'Instagram', 'Internal', 'Lainnya']
// Karsa Circle (27 Nov 2026): Ko-fi & Artistree ditambahkan; di Laporan Omset web pusat ikut kolom Lainnya (utils/omsetBayangan.js).
const AKUN_OTOMATIS = 'Order Internal' // dibuat sistem untuk order tanpa akun, bukan akun jualan sungguhan
const gagal = (res, status, message) => res.status(status).json({ success: false, message })

// Wewenang (18 Nov 2026, keputusan user: Admin = orang terpercaya Koordinator untuk urusan produksi & market; menggantikan aturan 16 Nov):
// MELIHAT & MENGUBAH akun = Koordinator/Secondline & Admin Market — admin per akun hanya akun yang ia pegang. MENAMBAH & MENGHAPUS akun = tetap
// Koordinator/Secondline (`pengelola`). Pemilik lihat saja.
async function manajer(req, res, studioId, { tulis = 'tidak' } = {}) {
  if (!(await studioBolehDilihat(req, studioId))) { gagal(res, 403, 'Bukan studio dalam wewenangmu'); return false }
  const p = await peranStudio(req, studioId)
  if (!p.manajer) { gagal(res, 403, 'Hanya Koordinator ke atas'); return false }
  if (tulis !== 'tidak' && p.lihatSaja) { gagal(res, 403, 'Pemilik unit hanya melihat'); return false }
  if (tulis === 'pengelola' && !p.pengelola) { gagal(res, 403, 'Menambah/menghapus akun jualan oleh Koordinator unit'); return false }
  return p
}
const rapi = (a) => ({ id: a.id, platform: a.platform, namaAkun: a.namaAkun, feePersen: Math.round(a.feePersen * 1000) / 10, earnLunas: !!a.earnLunas })

function bersihkan(b, { baru }) {
  const out = {}
  if (baru || b.platform !== undefined) { if (!PLATFORM.includes(b.platform)) return { galat: `Platform harus salah satu: ${PLATFORM.join(', ')}` }; out.platform = b.platform }
  if (baru || b.namaAkun !== undefined) { const n = String(b.namaAkun ?? '').trim(); if (!n || n.length > 80) return { galat: 'Nama akun wajib diisi (maks 80 huruf)' }; if (n === AKUN_OTOMATIS) return { galat: 'Nama itu dipakai sistem' }; out.namaAkun = n }
  if (b.feePersen !== undefined && b.feePersen !== '') { const f = Number(b.feePersen); if (isNaN(f) || f < 0 || f > 100) return { galat: 'Fee harus 0–100%' }; out.feePersen = f / 100 }
  // Earn hanya dari order lunas (28 Des 2026, permintaan Kepala Circle untuk akun Fiverr): mengubah hitungan omset & target → Koordinator unit
  if (b.earnLunas !== undefined) out.earnLunas = !!b.earnLunas
  return { data: out }
}

export const getAkunJualan = async (req, res) => {
  try {
    const { studioId } = req.query
    const p = await manajer(req, res, studioId); if (!p) return
    const akun = await prisma.akunProduksi.findMany({ where: { studioId, namaAkun: { not: AKUN_OTOMATIS }, ...(p.akunAdmin ? { id: { in: p.akunAdmin } } : {}) }, orderBy: [{ platform: 'asc' }, { namaAkun: 'asc' }] })
    // Penanggung jawab akun (15 Des 2026): admin yang memegang akun = ProduksiAdminMarket.akunIds (sumber yang sama dengan Performa & batas order admin)
    const pemegang = await prisma.produksiAdminMarket.findMany({ where: { studioId }, select: { userId: true, akunIds: true, user: { select: { nama: true } } } })
    const pjDari = (id) => { const x = pemegang.find(m => m.akunIds.includes(id)); return x ? { userId: x.userId, nama: x.user.nama } : null }
    const bisaTambah = !!p.pengelola && !p.lihatSaja
    return res.json({ success: true, data: { akun: akun.map(a => ({ ...rapi(a), pj: pjDari(a.id) })), platform: PLATFORM, bisaUbah: !p.lihatSaja, bisaTambah, bisaAturPj: bisaTambah, kandidatPj: bisaTambah ? await kandidatPj(studioId) : [] } })
  } catch { return gagal(res, 500, 'Terjadi kesalahan, coba lagi') }
}

// Calon penanggung jawab: Koordinator/Secondline/Admin studio ini + yang sudah tercatat Admin Market. Talent biasa TIDAK, karena
// mencatat seseorang sebagai pemegang akun memberinya akses Admin Market (canManageProduksiOrder).
async function kandidatPj(studioId) {
  const [peran, am] = await Promise.all([
    prisma.userRole.findMany({ where: { studioId, roleType: { in: ['KOORDINATOR', 'PENDAMPING', 'ADMIN_FUNGSIONAL'] }, user: { statusAktif: true } }, select: { user: { select: { id: true, nama: true } } } }),
    prisma.produksiAdminMarket.findMany({ where: { studioId, user: { statusAktif: true } }, select: { user: { select: { id: true, nama: true } } } }),
  ])
  const m = new Map(); for (const r of [...peran, ...am]) m.set(r.user.id, r.user.nama)
  return [...m].map(([id, nama]) => ({ id, nama })).sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
}

// PUT /api/circle/akun-jualan/:id/pj { userId | null } — Koordinator/Secondline. Satu akun = satu penanggung jawab.
export const aturPjAkun = async (req, res) => {
  try {
    const a = await prisma.akunProduksi.findUnique({ where: { id: req.params.id } })
    if (!a || a.namaAkun === AKUN_OTOMATIS) return gagal(res, 404, 'Akun tidak ditemukan')
    if (!(await manajer(req, res, a.studioId, { tulis: 'pengelola' }))) return
    const userId = req.body?.userId ? String(req.body.userId) : null
    if (userId && !(await kandidatPj(a.studioId)).some(k => k.id === userId)) return gagal(res, 422, 'Penanggung jawab harus Koordinator, Secondline, atau Admin studio ini')
    const semua = await prisma.produksiAdminMarket.findMany({ where: { studioId: a.studioId }, select: { id: true, userId: true, akunIds: true } })
    await prisma.$transaction(async (tx) => {
      for (const m of semua) if (m.akunIds.includes(a.id) && m.userId !== userId) await tx.produksiAdminMarket.update({ where: { id: m.id }, data: { akunIds: m.akunIds.filter(x => x !== a.id) } })
      if (userId) {
        const ada = semua.find(m => m.userId === userId)
        if (ada) { if (!ada.akunIds.includes(a.id)) await tx.produksiAdminMarket.update({ where: { id: ada.id }, data: { akunIds: [...ada.akunIds, a.id] } }) }
        else await tx.produksiAdminMarket.create({ data: { userId, studioId: a.studioId, akunIds: [a.id] } })
      }
    })
    return res.json({ success: true, message: userId ? 'Penanggung jawab akun tersimpan' : 'Penanggung jawab akun dikosongkan' })
  } catch { return gagal(res, 500, 'Terjadi kesalahan, coba lagi') }
}

export const buatAkunJualan = async (req, res) => {
  try {
    const { studioId } = req.body
    if (!(await manajer(req, res, studioId, { tulis: 'pengelola' }))) return
    const { galat, data } = bersihkan(req.body, { baru: true })
    if (galat) return gagal(res, 422, galat)
    if (data.feePersen === undefined) data.feePersen = 0 // Karsa Circle (26 Nov 2026): potongan platform bawaan 0%, diisi hanya untuk akun yang memang dipotong
    if (await prisma.akunProduksi.findUnique({ where: { studioId_namaAkun: { studioId, namaAkun: data.namaAkun } } })) return gagal(res, 409, 'Akun dengan nama itu sudah ada di studio ini')
    const a = await prisma.akunProduksi.create({ data: { studioId, ...data } })
    return res.status(201).json({ success: true, data: rapi(a) })
  } catch { return gagal(res, 500, 'Terjadi kesalahan, coba lagi') }
}

const lewatAkun = (isi, tulis) => async (req, res) => {
  try {
    const a = await prisma.akunProduksi.findUnique({ where: { id: req.params.id } })
    if (!a || a.namaAkun === AKUN_OTOMATIS) return gagal(res, 404, 'Akun tidak ditemukan')
    const p = await manajer(req, res, a.studioId, { tulis }); if (!p) return
    if (p.akunAdmin && !p.akunAdmin.includes(a.id)) return gagal(res, 403, 'Akun ini bukan akun yang kamu pegang')
    return await isi(req, res, a, p)
  } catch { return gagal(res, 500, 'Terjadi kesalahan, coba lagi') }
}

export const ubahAkunJualan = lewatAkun(async (req, res, a, p) => {
  const { galat, data } = bersihkan(req.body, { baru: false })
  if (galat) return gagal(res, 422, galat)
  if (data.earnLunas !== undefined && !p.pengelola) return gagal(res, 403, 'Aturan earn akun diatur Koordinator unit')
  if (data.namaAkun && data.namaAkun !== a.namaAkun && await prisma.akunProduksi.findUnique({ where: { studioId_namaAkun: { studioId: a.studioId, namaAkun: data.namaAkun } } })) return gagal(res, 409, 'Akun dengan nama itu sudah ada di studio ini')
  return res.json({ success: true, data: rapi(await prisma.akunProduksi.update({ where: { id: a.id }, data })) })
}, 'ubah')

export const hapusAkunJualan = lewatAkun(async (req, res, a) => {
  const dipakai = await prisma.orderProduksi.count({ where: { akunId: a.id } })
  if (dipakai) return gagal(res, 409, `Akun ini dipakai ${dipakai} order, tidak bisa dihapus. Ubah namanya saja bila perlu.`)
  await prisma.akunProduksi.delete({ where: { id: a.id } })
  return res.json({ success: true, message: 'Akun dihapus' })
}, 'pengelola')

// Status "Mulai di sini": akun jualan terisi, Tim dikonfirmasi (alur tidak bisa dideteksi → ditandai koordinator di klien).
export const getMulai = async (req, res) => {
  try {
    const { studioId } = req.query
    if (!(await manajer(req, res, studioId))) return
    const [akun, timOk, order] = await Promise.all([
      prisma.akunProduksi.count({ where: { studioId, namaAkun: { not: AKUN_OTOMATIS } } }),
      prisma.fungsiAnggota.count({ where: { studioId, terkonfirmasi: true } }),
      prisma.orderProduksi.count({ where: { studioId } }),
    ])
    return res.json({ success: true, data: { akun, timTerkonfirmasi: timOk, order } })
  } catch { return gagal(res, 500, 'Terjadi kesalahan, coba lagi') }
}
