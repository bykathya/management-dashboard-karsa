import { liburRentang } from './tanggalMerah.js'
// KPI ADMIN (Karsa Circle, 9 Des 2026): satu rumus skor KPI untuk web kerja (KPI saya, Rekap) dan Weekly Report.
// Minggu mengikuti Daily Sheet: W1 = tgl 1–7, W2 = 8–14, W3 = 15–21, W4 = 22–akhir bulan. Tanggal berupa teks 'YYYY-MM-DD' (WIB).
// Indikator otomatis dibaca dari order Daily Sheet (uang masuk, sama dengan Progres Omset) pada akun jualan yang dipegang orang itu
// (PenugasanAkunMarketer); kalau ia belum memegang akun di studio itu, dipakai semua akun studio.
import { earnUsd } from './dailySheet.js'
import { ORDER_KLIEN } from './produksi.js'

export const FREKUENSI = ['HARIAN', 'MINGGUAN']
export const OTOMATIS = ['ORDER_HARI', 'ORDER_MINGGU', 'TANPA_TELAT']
export const JENIS_CATATAN = ['HARIAN', 'EVALUASI', 'ALASAN']

const pad = (n) => String(n).padStart(2, '0')
export const hariIniWib = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10)
export const keDate = (s) => new Date(`${s}T00:00:00.000Z`) // untuk kolom DATE
export const keTeks = (d) => new Date(d).toISOString().slice(0, 10)
/** Tanggal WIB 'YYYY-MM-DD' dari waktu (mis. createdAt KpiAnggota = sejak kapan orang itu punya KPI). */
export const tanggalWib = (d) => new Date(new Date(d).getTime() + 7 * 3600000).toISOString().slice(0, 10)
export const bulanSah = (b) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(b ?? ''))
export const tanggalSah = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s ?? '')) && !Number.isNaN(keDate(s).getTime()) && keTeks(keDate(s)) === s
export const mingguDari = (tgl) => Math.min(4, Math.floor((Number(String(tgl).slice(8, 10)) - 1) / 7) + 1)

/** Tanggal-tanggal satu minggu Daily Sheet. */
export function hariMinggu(bulan, minggu) {
  const [t, b] = bulan.split('-').map(Number)
  const akhirBulan = new Date(Date.UTC(t, b, 0)).getUTCDate()
  const awal = (minggu - 1) * 7 + 1, akhir = minggu === 4 ? akhirBulan : awal + 6
  return Array.from({ length: akhir - awal + 1 }, (_, i) => `${bulan}-${pad(awal + i)}`)
}
/** Tanggal pertama minggu (kunci centang mingguan & evaluasi). */
export const awalMinggu = (tgl) => `${tgl.slice(0, 8)}${pad((mingguDari(tgl) - 1) * 7 + 1)}`

const wib = (s) => new Date(`${s}T00:00:00+07:00`)
const besok = (s) => keTeks(new Date(keDate(s).getTime() + 86400000))

/** Akun jualan yang dipegang orang itu di studio ini (null = semua akun studio). */
export async function akunDipegang(prisma, userId, studioId) {
  // 15 Des 2026: utamakan penanggung jawab akun (ProduksiAdminMarket.akunIds, diatur di Akun jualan) — sama dengan Performa admin
  const am = await prisma.produksiAdminMarket.findUnique({ where: { userId_studioId: { userId, studioId } }, select: { akunIds: true } })
  if (am?.akunIds?.length) return am.akunIds
  const p = await prisma.penugasanAkunMarketer.findMany({ where: { userId, akun: { studioId } }, select: { akunId: true } })
  return p.length ? p.map((x) => x.akunId) : null
}

/**
 * Skor satu orang untuk satu minggu.
 * daftar: { indikator: [{ id, teks, kelompok, frekuensi, otomatis, nominal }] } (hanya yang aktif, sudah urut).
 */
export async function hitungKpi(prisma, { studioId, userId, daftar, bulan, minggu, kini = hariIniWib(), akun, sejak }) {
  const hari = hariMinggu(bulan, minggu)
  const awal = hari[0], akhir = hari[hari.length - 1]
  // hari yang sudah lewat atau hari ini, dan sejak orang itu punya KPI (`sejak`, 'YYYY-MM-DD'): hari sebelum KPI dipasang tidak dihitung
  const libur = await liburRentang(prisma, awal, akhir) // tanggal merah: tanpa kotak centang, tidak dihitung
  const dihitung = (h) => h <= kini && (!sejak || h >= sejak) && !libur.has(h)
  const berjalan = hari.filter(dihitung)
  const mulai = berjalan.length > 0
  const harian = daftar.indikator.filter((i) => i.frekuensi === 'HARIAN')
  const mingguan = daftar.indikator.filter((i) => i.frekuensi === 'MINGGUAN')

  const centang = await prisma.kpiCentang.findMany({
    where: { userId, studioId, indikatorId: { in: daftar.indikator.map((i) => i.id) }, tanggal: { gte: keDate(awal), lte: keDate(akhir) } },
    select: { indikatorId: true, tanggal: true },
  })
  const ada = new Set(centang.map((c) => `${c.indikatorId}|${keTeks(c.tanggal)}`))

  // Otomatis dari Daily Sheet
  const butuhOrder = mulai && daftar.indikator.some((i) => i.otomatis)
  let uangPerHari = new Map(), uangMinggu = 0, telat = 0
  if (butuhOrder) {
    const akunIds = akun === undefined ? await akunDipegang(prisma, userId, studioId) : akun
    const dasar = { ...ORDER_KLIEN, studioId, status: { not: 'BATAL' }, ...(akunIds ? { akunId: { in: akunIds } } : {}) }
    const sampai = wib(besok(akhir < kini ? akhir : kini))
    const [order, lewat] = await Promise.all([
      // PH LTK (akun sistem "Order Internal") tetap earning studio, tapi TIDAK dihitung ke target admin (15 Des 2026)
      prisma.orderProduksi.findMany({ where: { ...dasar, akun: { namaAkun: { not: 'Order Internal' } }, tanggalMasuk: { gte: wib(awal), lt: wib(besok(akhir)) } }, select: { tanggalMasuk: true, nilaiKotor: true, nilaiUsd: true, kurs: true, statusBayar: true, partialUsd: true, tipUsd: true, akun: { select: { earnLunas: true, feePersen: true } } } }),
      prisma.orderProduksi.findMany({ where: { ...dasar, deadline: { gte: wib(awal), lt: sampai < new Date() ? sampai : new Date() } }, select: { deadline: true, status: true, tanggalSelesai: true } }),
    ])
    for (const o of order) {
      const t = keTeks(new Date(new Date(o.tanggalMasuk).getTime() + 7 * 3600000))
      uangPerHari.set(t, (uangPerHari.get(t) ?? 0) + earnUsd(o))
    }
    uangMinggu = [...uangPerHari.values()].reduce((a, b) => a + b, 0)
    telat = lewat.filter((o) => (o.status !== 'SELESAI' ? true : o.tanggalSelesai && new Date(o.tanggalSelesai) > new Date(o.deadline))).length
  }
  const nilaiOtomatis = (ind, tgl) => {
    if (ind.otomatis === 'ORDER_HARI') return (uangPerHari.get(tgl) ?? 0) >= (ind.nominal ?? 0)
    if (ind.otomatis === 'ORDER_MINGGU') return uangMinggu >= (ind.nominal ?? 0)
    if (ind.otomatis === 'TANPA_TELAT') return telat === 0
    return false
  }

  const barisHarian = harian.map((ind) => ({
    ...ind,
    hari: Object.fromEntries(hari.map((h) => [h, !dihitung(h) ? null : ind.otomatis ? nilaiOtomatis(ind, h) : ada.has(`${ind.id}|${h}`)])),
  }))
  const barisMingguan = mingguan.map((ind) => ({ ...ind, nilai: !mulai ? null : ind.otomatis ? nilaiOtomatis(ind, awal) : ada.has(`${ind.id}|${awal}`) }))

  const perHari = Object.fromEntries(berjalan.map((h) => {
    const n = barisHarian.filter((b) => b.hari[h]).length
    return [h, { n, maks: harian.length, persen: harian.length ? Math.round((n / harian.length) * 100) : null }]
  }))
  const hN = Object.values(perHari).reduce((a, b) => a + b.n, 0), hMaks = harian.length * berjalan.length
  const mN = barisMingguan.filter((b) => b.nilai).length, mMaks = mulai ? mingguan.length : 0
  const persen = hMaks + mMaks ? Math.round(((hN + mN) / (hMaks + mMaks)) * 100) : null
  return { hari, awal, mulai, libur: Object.fromEntries(libur), harian: barisHarian, mingguan: barisMingguan, perHari, skor: { harian: hN, harianMaks: hMaks, mingguan: mN, mingguanMaks: mMaks, persen } }
}

export const statusPersen = (p) => (p == null ? null : p >= 80 ? 'BAGUS' : p >= 60 ? 'CUKUP' : 'KURANG')

/**
 * Ringkasan satu bulan per minggu (untuk Weekly Report): skor tiap minggu yang sudah mulai, ditambah indikator paling rutin dan
 * paling jarang dicentang (dihitung dari W1 sampai minggu itu) dan evaluasi admin minggu itu.
 */
export async function ringkasBulanKpi(prisma, { studioId, userId, daftar, bulan, kini = hariIniWib(), sejak }) {
  const akun = await akunDipegang(prisma, userId, studioId)
  const hitungInd = new Map() // indikatorId → { teks, n, maks } (indikator harian yang dicentang manual)
  const evaluasi = new Map((await prisma.kpiCatatan.findMany({ where: { userId, studioId, jenis: 'EVALUASI', tanggal: { gte: keDate(`${bulan}-01`), lte: keDate(`${bulan}-22`) } }, select: { tanggal: true, isi: true } })).map(c => [keTeks(c.tanggal), c.isi]))
  const hasil = []
  for (let w = 1; w <= 4; w++) {
    const h = await hitungKpi(prisma, { studioId, userId, daftar, bulan, minggu: w, kini, akun, sejak })
    if (!h.mulai) { hasil.push({ minggu: w, mulai: false }); continue }
    for (const b of h.harian) {
      if (b.otomatis) continue
      const x = hitungInd.get(b.id) ?? { teks: b.teks, n: 0, maks: 0 }
      for (const v of Object.values(b.hari)) if (v !== null) { x.maks++; if (v) x.n++ }
      hitungInd.set(b.id, x)
    }
    const urut = [...hitungInd.values()].filter(x => x.maks).map(x => ({ teks: x.teks, rasio: x.n / x.maks })).sort((a, b) => b.rasio - a.rasio)
    hasil.push({
      minggu: w, mulai: true, ...h.skor,
      rutin: urut.filter(x => x.rasio >= 0.8).slice(0, 2).map(x => x.teks),
      bantu: urut.filter(x => x.rasio < 0.6).reverse().slice(0, 2).map(x => x.teks),
      evaluasi: evaluasi.get(h.awal) ?? null,
    })
  }
  return hasil
}
