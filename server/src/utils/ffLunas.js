import prisma from '../prisma.js'

// STATUS LUNAS DI FINANCIAL FORECASTING ikut pembayaran di web kerja (2 Des 2026, admin keuangan Karsa Circle):
// begitu slip gaji ditandai Dibayar atau biaya rutin FF dicentang dibayar di Arus Kas, pos FF bulan itu ikut "Lunas",
// supaya tidak perlu dicentang dua kali. Hanya pos di bulan yang sama yang diubah (pos bulan lain tidak disentuh).
export async function lunasFfOrang(studioId, userId, bulan, tahun, lunas = true) {
  if (!studioId || !userId) return 0
  return (await prisma.ffItem.updateMany({ where: { studioId, userId, bulan, tahun }, data: { lunas } })).count
}
export async function lunasFfPos(ids = [], bulanYm, lunas = true) {
  if (!ids.length || !/^\d{4}-\d{2}$/.test(bulanYm ?? '')) return 0
  const [tahun, bulan] = bulanYm.split('-').map(Number)
  return (await prisma.ffItem.updateMany({ where: { id: { in: ids }, tahun, bulan }, data: { lunas } })).count
}
