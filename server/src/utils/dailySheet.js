// Hitungan bersama Daily Sheet (Karsa, 27 Nov 2026) — satu rumus untuk Daily Sheet, Financial Forecasting, Weekly & Monthly Report.
import { KURS_BAWAAN } from './uang.js'

/** Nilai order dalam USD (order Rupiah dibagi kursnya / kurs cadangan). */
export const nilaiUsd = (o, kursCadangan = KURS_BAWAAN) => (o.nilaiUsd != null ? o.nilaiUsd : o.nilaiKotor / (o.kurs > 0 ? o.kurs : kursCadangan))
/** Uang masuk: lunas = nilai order, belum lunas = DP; ditambah tip. */
export const uangMasukUsd = (o, kursCadangan) => (o.statusBayar === 'LUNAS' ? nilaiUsd(o, kursCadangan) : (o.partialUsd ?? 0)) + (o.tipUsd ?? 0)
/** Earn (27 Des 2026, Kepala Circle): SEMUA order bulan itu, sudah dibayar maupun belum, ditambah tip. Dipakai untuk omset,
 *  target, KPI, dan laporan. uangMasukUsd tetap untuk uang yang benar-benar sudah masuk (buku besar, Payment Rail). */
// Akun dengan earnLunas (28 Des 2026, mis. Fiverr Naoko Watanabe di Printa Plazza): hanya order yang sudah LUNAS dihitung earn.
export const dihitungEarn = (o) => !o.akun?.earnLunas || o.statusBayar === 'LUNAS'
// 28 Des 2026: akun itu juga dihitung SETELAH potongan platform (feePersen), termasuk tip — sama dengan saldo Fiverr
export const faktorEarn = (o) => (o.akun?.earnLunas ? 1 - (o.akun.feePersen ?? 0) : 1)
export const earnUsd = (o, kursCadangan) => (dihitungEarn(o) ? (nilaiUsd(o, kursCadangan) + (o.tipUsd ?? 0)) * faktorEarn(o) : 0)
/** Tanggal (1–31) WIB. */
export const tanggalWib = (d) => Number(new Date(new Date(d).getTime() + 7 * 3600000).toISOString().slice(8, 10))
/** Minggu ke dalam bulan: 0 = W1 (tgl 1–7), 1 = W2 (8–14), 2 = W3 (15–21), 3 = W4 (22–akhir). */
export const indeksMinggu = (d) => Math.min(3, Math.floor((tanggalWib(d) - 1) / 7))
/** Progres sederhana Daily Sheet. */
export const progresOrder = (o) => o.progresSheet ?? (o.status === 'SELESAI' ? 'DONE' : o.status === 'MASUK' ? 'WAITLIST' : 'WIP')
/** Rentang satu bulan kalender WIB. */
export function rentangBulanWib(bulan, tahun) {
  const pad = (n) => String(n).padStart(2, '0')
  return { gte: new Date(`${tahun}-${pad(bulan)}-01T00:00:00+07:00`), lt: new Date(`${bulan === 12 ? tahun + 1 : tahun}-${pad(bulan === 12 ? 1 : bulan + 1)}-01T00:00:00+07:00`) }
}
export const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100

// Omset per studio per bulan dari Daily Sheet (Karsa, 30 Nov 2026): satu rumus untuk Overview, Leaderboard, dan
// Weekly/Monthly Report. Di Karsa tidak ada yang mengisi Laporan Omset (WeeklyReport), jadi angka omset diambil dari order.
// Hasil: Map `${studioId}|${tahun}-${bulan}` → USD, untuk semua bulan yang punya order (dipakai juga untuk ATH/ATL).
export async function omsetBulananPerStudio(prisma, studioIds, kurs = KURS_BAWAAN) {
  if (!studioIds.length) return new Map()
  const { ORDER_KLIEN } = await import('./produksi.js')
  const order = await prisma.orderProduksi.findMany({
    where: { ...ORDER_KLIEN, studioId: { in: studioIds }, status: { not: 'BATAL' } },
    select: { studioId: true, tanggalMasuk: true, nilaiKotor: true, nilaiUsd: true, kurs: true, statusBayar: true, partialUsd: true, tipUsd: true, akunId: true, akun: { select: { earnLunas: true, feePersen: true } } },
  })
  const hasil = new Map()
  for (const o of order) {
    const t = new Date(new Date(o.tanggalMasuk).getTime() + 7 * 3600000)
    const k = `${o.studioId}|${t.getUTCFullYear()}-${t.getUTCMonth() + 1}`
    hasil.set(k, r2((hasil.get(k) ?? 0) + earnUsd(o, kurs)))
  }
  return hasil
}
export const kunciOmset = (studioId, bulan, tahun) => `${studioId}|${tahun}-${bulan}`

// OMSET BULANAN WEB PUSAT = TOTAL EARNING WEB KERJA (2 Jan 2027, Kepala Circle): semua order bulan itu (tanggal masuk WIB),
// sudah dibayar maupun belum, + tip — rumus earnUsd yang sama dengan Daily Sheet. Dipakai Dashboard, Rekap Bulanan,
// Financial Forecasting, Health, AI, Eksekutif, dan Laporan Mingguan. Rupiah = USD × kurs ekosistem (Pengaturan Kurs).
// studioWhere: filter relasi Studio (mis. STUDIO_DIHITUNG); studioIds: batasi ke unit tertentu. Hasil: Map studioId → { usd, idr, jumlah }.
export async function omsetKerjaBulan(prisma, { bulan, tahun, studioIds = null, studioWhere = null }) {
  if (studioIds && !studioIds.length) return new Map()
  const { ORDER_KLIEN } = await import('./produksi.js')
  const kurs = KURS_BAWAAN
  const order = await prisma.orderProduksi.findMany({
    where: { ...ORDER_KLIEN, status: { not: 'BATAL' }, tanggalMasuk: rentangBulanWib(bulan, tahun),
      ...(studioIds ? { studioId: { in: studioIds } } : {}), ...(studioWhere ? { studio: studioWhere } : {}) },
    select: { studioId: true, nilaiKotor: true, nilaiUsd: true, kurs: true, statusBayar: true, tipUsd: true, akun: { select: { earnLunas: true, feePersen: true } } },
  })
  const hasil = new Map()
  for (const o of order) {
    const e = hasil.get(o.studioId) ?? { usd: 0, idr: 0, jumlah: 0 }
    e.usd += earnUsd(o, kurs); e.jumlah += 1
    hasil.set(o.studioId, e)
  }
  for (const e of hasil.values()) { e.usd = r2(e.usd); e.idr = Math.round(e.usd * kurs) }
  return hasil
}
/** Jumlah USD/IDR dari Map omsetKerjaBulan untuk daftar studio (atau semua bila ids null). */
export function jumlahOmset(peta, ids = null) {
  let usd = 0, idr = 0
  for (const [id, e] of peta) if (!ids || ids.includes(id)) { usd += e.usd; idr += e.idr }
  return { usd: r2(usd), idr: Math.round(idr) }
}
