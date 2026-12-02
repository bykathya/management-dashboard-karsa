import prisma from '../prisma.js'

// THP dari Financial Forecasting (permintaan Kepala Circle 28 Nov 2026): THP seseorang di satu studio = jumlah pos
// atas namanya (Gaji, Komisi, Bonus, tunjangan) di estimasi FF bulan terbaru studio itu (tidak lewat bulan ini, WIB).
// Kalau studio itu belum punya FF untuknya, dipakai THP lama (UserRole.takeHomePay).
// kecuali = nama pos yang tidak dihitung (Penggajian: Komisi & Bonus sudah ditambahkan otomatis dari Daily Sheet).
export const POS_TIDAK_TETAP = ['Komisi', 'Bonus']
export async function thpDariFf(userIds = [], { kecuali = [] } = {}) {
  if (!userIds.length) return new Map()
  const k = new Date(Date.now() + 7 * 3600000), kini = k.getUTCFullYear() * 12 + k.getUTCMonth()
  const item = await prisma.ffItem.findMany({ where: { userId: { in: userIds } }, select: { userId: true, studioId: true, bulan: true, tahun: true, rupiah: true, nama: true } })
  const terbaru = new Map(), jumlah = new Map()
  for (const i of item) {
    const p = i.tahun * 12 + (i.bulan - 1), kunci = `${i.userId}|${i.studioId}`
    if (p > kini) continue
    if (!terbaru.has(kunci) || p > terbaru.get(kunci)) { terbaru.set(kunci, p); jumlah.set(kunci, 0) }
    if (p === terbaru.get(kunci) && !kecuali.includes(i.nama)) jumlah.set(kunci, jumlah.get(kunci) + (i.rupiah ?? 0))
  }
  return jumlah
}

// Rincian slip dari FF (2 Des 2026, permintaan Kepala Circle): pos Gaji = gaji pokok, pos lain atas nama orang itu (Makan, Transport,
// Komunikasi, dst., kecuali Komisi & Bonus) = baris tunjangan di slip. Map "userId" -> [{ id: 'ff:<id>', nama, jumlah }] untuk satu studio,
// dari estimasi FF bulan terbaru (tidak lewat bulan ini, WIB). Orang tanpa FF tidak ada di Map → rincian manual tetap dipakai.
export async function rincianDariFf(studioId, userIds = []) {
  if (!userIds.length) return new Map()
  const k = new Date(Date.now() + 7 * 3600000), kini = k.getUTCFullYear() * 12 + k.getUTCMonth()
  const item = await prisma.ffItem.findMany({ where: { studioId, userId: { in: userIds } }, select: { id: true, userId: true, bulan: true, tahun: true, rupiah: true, nama: true, urutan: true }, orderBy: [{ urutan: 'asc' }, { createdAt: 'asc' }] })
  const terbaru = new Map()
  for (const i of item) { const p = i.tahun * 12 + (i.bulan - 1); if (p <= kini && (!terbaru.has(i.userId) || p > terbaru.get(i.userId))) terbaru.set(i.userId, p) }
  const hasil = new Map()
  for (const [u] of terbaru) hasil.set(u, [])
  for (const i of item) {
    if (i.tahun * 12 + (i.bulan - 1) !== terbaru.get(i.userId)) continue
    const n = i.nama.trim()
    if (POS_TIDAK_TETAP.includes(n) || n.toLowerCase() === 'gaji' || !(i.rupiah > 0)) continue
    hasil.get(i.userId).push({ id: `ff:${i.id}`, nama: n, jumlah: Math.round(i.rupiah) })
  }
  return hasil
}

// Ganti takeHomePay tiap peran studio dengan angka FF bila ada; tandai thpDariFf supaya layar bisa menjelaskan sumbernya.
export async function terapkanThpFf(userId, roles = []) {
  const peta = await thpDariFf([userId])
  return roles.map(r => {
    const v = r.studioId ? peta.get(`${userId}|${r.studioId}`) : undefined
    return v === undefined ? r : { ...r, takeHomePay: v, thpDariFf: true }
  })
}
