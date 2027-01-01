// KPI ADMIN (Karsa Circle, 9 Des 2026) — check-in harian & mingguan pemegang akun jualan.
//   • KPI saya: hanya diisi orangnya sendiri (centang, What I did, evaluasi mingguan, alasan hari di bawah ambang).
//   • Rekap & isian orang lain: pengelola unit (Koordinator/Secondline unit itu, Kepala Circle, Super Admin).
//   • Atur indikator & siapa yang punya KPI: pengelola unit. Daftar KPI milik diri sendiri hanya boleh diubah atasan
//     (Kepala Circle ke atas), supaya Secondline/Koordinator tidak mengubah target dan ketentuan evaluasinya sendiri.
// Tidak ada nilai uang yang dikirim: indikator otomatis hanya mengirim tercapai / tidak.
import prisma from '../prisma.js'
import { studioBolehDilihat, peranStudio, peranKerja } from './circle.js'
import { atasanStudio } from '../utils/roles.js'
import { anggotaStudio } from '../utils/penugasanDb.js'
import { liburRentang } from '../utils/tanggalMerah.js'
import { FREKUENSI, OTOMATIS, JENIS_CATATAN, hariIniWib, keDate, keTeks, bulanSah, tanggalSah, mingguDari, hariMinggu, awalMinggu, hitungKpi, tanggalWib } from '../utils/kpi.js'

const gagal = (res, kode, pesan) => res.status(kode).json({ success: false, message: pesan })
const teks = (v, maks) => (typeof v === 'string' ? v.trim().slice(0, maks) : '')

async function akses(req, res, studioId) {
  if (!studioId) { gagal(res, 422, 'studioId wajib diisi'); return null }
  if (!(await studioBolehDilihat(req, studioId))) { gagal(res, 403, 'Bukan studio dalam wewenangmu'); return null }
  const p = await peranStudio(req, studioId)
  return { pengelola: !!p.pengelola, atasan: await atasanStudio(peranKerja(req), studioId) }
}
const ambilDaftar = (id) => prisma.kpiDaftar.findUnique({ where: { id }, include: { indikator: { where: { aktif: true }, orderBy: { urutan: 'asc' } } } })
const bentukDaftar = (d) => d && { id: d.id, nama: d.nama, ketentuan: d.ketentuan, ambang: d.ambang, indikator: d.indikator.map(i => ({ id: i.id, teks: i.teks, kelompok: i.kelompok, frekuensi: i.frekuensi, otomatis: i.otomatis, nominal: i.nominal })) }
async function namaUser(ids) {
  const u = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, nama: true } })
  return new Map(u.map(x => [x.id, x.nama]))
}
function periode(q) {
  const bulan = bulanSah(q.bulan) ? q.bulan : hariIniWib().slice(0, 7)
  const minggu = [1, 2, 3, 4].includes(Number(q.minggu)) ? Number(q.minggu) : (bulan === hariIniWib().slice(0, 7) ? mingguDari(hariIniWib()) : 1)
  return { bulan, minggu }
}

// GET /api/circle/kpi?studioId&bulan=YYYY-MM&minggu=1..4&userId=
export const muat = async (req, res) => {
  try {
    const { studioId } = req.query
    const a = await akses(req, res, studioId); if (!a) return
    const { bulan, minggu } = periode(req.query)
    const anggota = await prisma.kpiAnggota.findMany({ where: { studioId }, include: { daftar: { select: { nama: true } } } })
    const nama = await namaUser(anggota.map(x => x.userId))
    const orang = anggota.filter(x => a.pengelola || x.userId === req.user.id).map(x => ({ userId: x.userId, nama: nama.get(x.userId) ?? '—', daftar: x.daftar.nama })).sort((p, q) => p.nama.localeCompare(q.nama))
    const target = req.query.userId || req.user.id
    if (target !== req.user.id && !a.pengelola) return gagal(res, 403, 'Kamu hanya bisa melihat KPI-mu sendiri')
    const milik = anggota.find(x => x.userId === target)
    const dasar = { bulan, minggu, kini: hariIniWib(), bolehAtur: a.pengelola, orang, target: milik ? { userId: target, nama: nama.get(target) ?? '—' } : null }
    if (!milik) return res.json({ success: true, data: dasar })
    const daftar = bentukDaftar(await ambilDaftar(milik.daftarId))
    const hasil = await hitungKpi(prisma, { studioId, userId: target, daftar, bulan, minggu, sejak: tanggalWib(milik.createdAt) })
    const catatan = await prisma.kpiCatatan.findMany({ where: { userId: target, studioId, tanggal: { gte: keDate(hasil.hari[0]), lte: keDate(hasil.hari[hasil.hari.length - 1]) } }, select: { tanggal: true, jenis: true, isi: true } })
    return res.json({ success: true, data: {
      ...dasar, bisaIsi: target === req.user.id,
      daftar: { id: daftar.id, nama: daftar.nama, ketentuan: daftar.ketentuan, ambang: daftar.ambang },
      ...hasil,
      catatan: catatan.map(c => ({ tanggal: keTeks(c.tanggal), jenis: c.jenis, isi: c.isi })),
    } })
  } catch (e) {
    console.error('kpi muat', e)
    return gagal(res, 500, 'Terjadi kesalahan, coba lagi')
  }
}

async function milikSaya(req, res, studioId) {
  if (!(await akses(req, res, studioId))) return null
  const m = await prisma.kpiAnggota.findUnique({ where: { userId_studioId: { userId: req.user.id, studioId } } })
  if (!m) { gagal(res, 403, 'Kamu belum punya KPI di studio ini'); return null }
  return m
}

// PUT /api/circle/kpi/centang { studioId, indikatorId, tanggal, nilai }
export const centang = async (req, res) => {
  try {
    const { studioId, indikatorId, nilai } = req.body ?? {}
    const m = await milikSaya(req, res, studioId); if (!m) return
    if (!tanggalSah(req.body?.tanggal)) return gagal(res, 422, 'Tanggal tidak valid')
    if (req.body.tanggal > hariIniWib()) return gagal(res, 422, 'Hari ini belum sampai ke tanggal itu')
    const ind = await prisma.kpiIndikator.findUnique({ where: { id: String(indikatorId ?? '') } })
    if (!ind || ind.daftarId !== m.daftarId || !ind.aktif) return gagal(res, 404, 'Indikator tidak ditemukan')
    if (ind.otomatis) return gagal(res, 422, 'Indikator ini terisi otomatis dari Daily Sheet')
    if (ind.frekuensi !== 'MINGGUAN' && (await liburRentang(prisma, req.body.tanggal, req.body.tanggal)).size) return gagal(res, 422, 'Tanggal merah (libur) tidak diisi KPI')
    const tanggal = keDate(ind.frekuensi === 'MINGGUAN' ? awalMinggu(req.body.tanggal) : req.body.tanggal)
    const kunci = { userId_indikatorId_tanggal: { userId: req.user.id, indikatorId: ind.id, tanggal } }
    if (nilai) await prisma.kpiCentang.upsert({ where: kunci, create: { userId: req.user.id, studioId, indikatorId: ind.id, tanggal }, update: {} })
    else await prisma.kpiCentang.deleteMany({ where: { userId: req.user.id, indikatorId: ind.id, tanggal } })
    return res.json({ success: true, data: { ok: true } })
  } catch (e) {
    console.error('kpi centang', e)
    return gagal(res, 500, 'Terjadi kesalahan, coba lagi')
  }
}

// PUT /api/circle/kpi/catatan { studioId, tanggal, jenis, isi } — isi kosong = hapus
export const catatan = async (req, res) => {
  try {
    const { studioId, jenis } = req.body ?? {}
    const m = await milikSaya(req, res, studioId); if (!m) return
    if (!JENIS_CATATAN.includes(jenis)) return gagal(res, 422, 'Jenis catatan tidak dikenal')
    if (!tanggalSah(req.body?.tanggal)) return gagal(res, 422, 'Tanggal tidak valid')
    const isi = teks(req.body.isi, 2000)
    const tanggal = keDate(jenis === 'EVALUASI' ? awalMinggu(req.body.tanggal) : req.body.tanggal)
    const kunci = { userId: req.user.id, studioId, tanggal, jenis }
    if (!isi) await prisma.kpiCatatan.deleteMany({ where: kunci })
    else await prisma.kpiCatatan.upsert({ where: { userId_studioId_tanggal_jenis: kunci }, create: { ...kunci, isi }, update: { isi } })
    return res.json({ success: true, data: { ok: true } })
  } catch (e) {
    console.error('kpi catatan', e)
    return gagal(res, 500, 'Terjadi kesalahan, coba lagi')
  }
}

// GET /api/circle/kpi/rekap?studioId&bulan&minggu — pengelola unit
export const rekap = async (req, res) => {
  try {
    const { studioId } = req.query
    const a = await akses(req, res, studioId); if (!a) return
    if (!a.pengelola) return gagal(res, 403, 'Rekap KPI hanya untuk Koordinator dan Secondline')
    const { bulan, minggu } = periode(req.query)
    const anggota = await prisma.kpiAnggota.findMany({ where: { studioId } })
    const nama = await namaUser(anggota.map(x => x.userId))
    const daftarCache = new Map()
    const baris = []
    for (const x of anggota) {
      if (!daftarCache.has(x.daftarId)) daftarCache.set(x.daftarId, bentukDaftar(await ambilDaftar(x.daftarId)))
      const daftar = daftarCache.get(x.daftarId)
      const h = await hitungKpi(prisma, { studioId, userId: x.userId, daftar, bulan, minggu, sejak: tanggalWib(x.createdAt) })
      const ev = await prisma.kpiCatatan.findUnique({ where: { userId_studioId_tanggal_jenis: { userId: x.userId, studioId, tanggal: keDate(h.awal), jenis: 'EVALUASI' } }, select: { id: true } })
      const alasan = await prisma.kpiCatatan.findMany({ where: { userId: x.userId, studioId, jenis: 'ALASAN', tanggal: { gte: keDate(h.hari[0]), lte: keDate(h.hari[h.hari.length - 1]) } }, select: { tanggal: true } })
      const punyaAlasan = new Set(alasan.map(c => keTeks(c.tanggal)))
      const rendah = Object.entries(h.perHari).filter(([t, v]) => t < hariIniWib() && v.persen != null && v.persen < daftar.ambang && !punyaAlasan.has(t)).length
      baris.push({ userId: x.userId, nama: nama.get(x.userId) ?? '—', daftar: daftar.nama, ketentuan: !!daftar.ketentuan, ...h.skor, evaluasi: !!ev, hariRendah: rendah })
    }
    baris.sort((p, q) => p.nama.localeCompare(q.nama))
    return res.json({ success: true, data: { bulan, minggu, baris } })
  } catch (e) {
    console.error('kpi rekap', e)
    return gagal(res, 500, 'Terjadi kesalahan, coba lagi')
  }
}

// GET /api/circle/kpi/atur?studioId — pengelola unit
export const atur = async (req, res) => {
  try {
    const { studioId } = req.query
    const a = await akses(req, res, studioId); if (!a) return
    if (!a.pengelola) return gagal(res, 403, 'Atur KPI hanya untuk Koordinator dan Secondline')
    const [daftar, anggota, kandidat] = await Promise.all([
      prisma.kpiDaftar.findMany({ where: { studioId }, orderBy: { createdAt: 'asc' }, include: { indikator: { where: { aktif: true }, orderBy: { urutan: 'asc' } } } }),
      prisma.kpiAnggota.findMany({ where: { studioId }, select: { userId: true, daftarId: true } }),
      anggotaStudio(studioId),
    ])
    const peta = new Map(anggota.map(x => [x.userId, x.daftarId]))
    const nama = await namaUser([...new Set([...kandidat.keys(), ...peta.keys()])])
    const orang = [...new Set([...kandidat.keys(), ...peta.keys()])].map(id => ({ userId: id, nama: nama.get(id) ?? '—', daftarId: peta.get(id) ?? null })).sort((p, q) => p.nama.localeCompare(q.nama))
    return res.json({ success: true, data: {
      saya: req.user.id, atasan: a.atasan, frekuensi: FREKUENSI, otomatis: OTOMATIS,
      daftar: daftar.map(d => ({ ...bentukDaftar(d), dipakai: anggota.filter(x => x.daftarId === d.id).length, milikSaya: peta.get(req.user.id) === d.id })),
      orang,
    } })
  } catch (e) {
    console.error('kpi atur', e)
    return gagal(res, 500, 'Terjadi kesalahan, coba lagi')
  }
}

// PUT /api/circle/kpi/atur/daftar { studioId, id?, nama, ketentuan, ambang, indikator: [{ id?, teks, kelompok, frekuensi, otomatis, nominal }] }
export const simpanDaftar = async (req, res) => {
  try {
    const b = req.body ?? {}
    const a = await akses(req, res, b.studioId); if (!a) return
    if (!a.pengelola) return gagal(res, 403, 'Atur KPI hanya untuk Koordinator dan Secondline')
    const nama = teks(b.nama, 80); if (!nama) return gagal(res, 422, 'Nama daftar wajib diisi')
    const ambang = Number.isInteger(Number(b.ambang)) && Number(b.ambang) >= 1 && Number(b.ambang) <= 100 ? Number(b.ambang) : 80
    const ketentuan = teks(b.ketentuan, 3000) || null
    if (!Array.isArray(b.indikator) || b.indikator.length > 60) return gagal(res, 422, 'Daftar indikator tidak valid (maks. 60)')
    const ind = []
    for (const [i, x] of b.indikator.entries()) {
      const t = teks(x?.teks, 300); if (!t) continue
      const frek = FREKUENSI.includes(x.frekuensi) ? x.frekuensi : 'HARIAN'
      const oto = OTOMATIS.includes(x.otomatis) ? x.otomatis : null
      if (oto === 'ORDER_HARI' && frek !== 'HARIAN') return gagal(res, 422, `"${t}": order per hari harus indikator harian`)
      if ((oto === 'ORDER_MINGGU' || oto === 'TANPA_TELAT') && frek !== 'MINGGUAN') return gagal(res, 422, `"${t}": indikator ini harus mingguan`)
      const nominal = oto?.startsWith('ORDER') ? Number(x.nominal) : null
      if (oto?.startsWith('ORDER') && !(nominal > 0 && nominal < 1e6)) return gagal(res, 422, `"${t}": isi target dolarnya`)
      ind.push({ id: typeof x.id === 'string' ? x.id : null, teks: t, kelompok: teks(x.kelompok, 60) || null, frekuensi: frek, otomatis: oto, nominal, urutan: i })
    }
    let lama = null
    if (b.id) {
      lama = await prisma.kpiDaftar.findUnique({ where: { id: String(b.id) }, include: { indikator: { select: { id: true } }, anggota: { select: { userId: true } } } })
      if (!lama || lama.studioId !== b.studioId) return gagal(res, 404, 'Daftar tidak ditemukan')
      if (!a.atasan && lama.anggota.some(x => x.userId === req.user.id)) return gagal(res, 403, 'Daftar KPI-mu sendiri diatur oleh Kepala Circle')
    }
    const idLama = new Set(lama?.indikator.map(x => x.id) ?? [])
    const hasil = await prisma.$transaction(async (tx) => {
      const d = lama
        ? await tx.kpiDaftar.update({ where: { id: lama.id }, data: { nama, ambang, ketentuan } })
        : await tx.kpiDaftar.create({ data: { studioId: b.studioId, nama, ambang, ketentuan } })
      const dipakai = new Set()
      for (const x of ind) {
        const data = { teks: x.teks, kelompok: x.kelompok, frekuensi: x.frekuensi, otomatis: x.otomatis, nominal: x.nominal, urutan: x.urutan, aktif: true }
        if (x.id && idLama.has(x.id)) { await tx.kpiIndikator.update({ where: { id: x.id }, data }); dipakai.add(x.id) }
        else await tx.kpiIndikator.create({ data: { ...data, daftarId: d.id } })
      }
      // indikator yang dihapus dari daftar dinonaktifkan (riwayat centangnya tetap)
      const lepas = [...idLama].filter(id => !dipakai.has(id))
      if (lepas.length) await tx.kpiIndikator.updateMany({ where: { id: { in: lepas } }, data: { aktif: false } })
      return d
    })
    return res.json({ success: true, data: { id: hasil.id } })
  } catch (e) {
    console.error('kpi simpan daftar', e)
    return gagal(res, 500, 'Terjadi kesalahan, coba lagi')
  }
}

// DELETE /api/circle/kpi/atur/daftar/:id?studioId — hanya daftar yang tidak dipakai siapa pun
export const hapusDaftar = async (req, res) => {
  try {
    const a = await akses(req, res, req.query.studioId); if (!a) return
    if (!a.pengelola) return gagal(res, 403, 'Atur KPI hanya untuk Koordinator dan Secondline')
    const d = await prisma.kpiDaftar.findUnique({ where: { id: req.params.id }, include: { _count: { select: { anggota: true } } } })
    if (!d || d.studioId !== req.query.studioId) return gagal(res, 404, 'Daftar tidak ditemukan')
    if (d._count.anggota) return gagal(res, 422, 'Daftar ini masih dipakai. Pindahkan dulu orangnya ke daftar lain.')
    await prisma.kpiDaftar.delete({ where: { id: d.id } })
    return res.json({ success: true, data: { ok: true } })
  } catch (e) {
    console.error('kpi hapus daftar', e)
    return gagal(res, 500, 'Terjadi kesalahan, coba lagi')
  }
}

// PUT /api/circle/kpi/atur/anggota { studioId, userId, daftarId | null }
export const aturAnggota = async (req, res) => {
  try {
    const { studioId, userId, daftarId } = req.body ?? {}
    const a = await akses(req, res, studioId); if (!a) return
    if (!a.pengelola) return gagal(res, 403, 'Atur KPI hanya untuk Koordinator dan Secondline')
    if (userId === req.user.id && !a.atasan) return gagal(res, 403, 'KPI-mu sendiri diatur oleh Kepala Circle')
    if (!(await anggotaStudio(studioId)).has(userId)) return gagal(res, 422, 'Orang ini bukan anggota studio')
    if (!daftarId) { await prisma.kpiAnggota.deleteMany({ where: { userId, studioId } }); return res.json({ success: true, data: { ok: true } }) }
    const d = await prisma.kpiDaftar.findUnique({ where: { id: String(daftarId) }, select: { studioId: true } })
    if (!d || d.studioId !== studioId) return gagal(res, 404, 'Daftar tidak ditemukan')
    await prisma.kpiAnggota.upsert({ where: { userId_studioId: { userId, studioId } }, create: { userId, studioId, daftarId }, update: { daftarId } })
    return res.json({ success: true, data: { ok: true } })
  } catch (e) {
    console.error('kpi atur anggota', e)
    return gagal(res, 500, 'Terjadi kesalahan, coba lagi')
  }
}

