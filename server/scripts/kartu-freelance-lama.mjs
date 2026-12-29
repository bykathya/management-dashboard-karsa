// 29 Des 2026 (Kepala Circle): order studio musik yang dikerjakan freelance, masih aktif, tapi belum punya card → dibuatkan card
// (masuk papan Freelance). Order yang sudah DONE dilewati. Aman dijalankan ulang (order yang sudah punya card dilewati).
// Pakai: node scripts/kartu-freelance-lama.mjs          → hanya menampilkan rencana
//        node scripts/kartu-freelance-lama.mjs --jalan  → membuat card
import 'dotenv/config'
import prisma from '../src/prisma.js'
import { kartuDariOrder } from '../src/controllers/circleWorkspace.js'

const JALAN = process.argv.includes('--jalan')
const order = await prisma.orderProduksi.findMany({
  where: { status: { not: 'BATAL' }, OR: [{ progresSheet: { not: 'DONE' } }, { progresSheet: null }], kartuKerja: { is: null },
    studio: { jenisWs: 'MUSIK', fiturWorkspace: true }, assignments: { some: { talentEksternalId: { not: null }, berhentiPada: null } } },
})
for (const o of order) {
  console.log(`${JALAN ? 'Buat' : 'Akan dibuat'}: ${o.klien} - ${o.kategori ?? o.judul} (${o.progresSheet})`)
  if (JALAN) await kartuDariOrder(o, { olehNama: 'Sistem (order freelance lama)' })
}
console.log(`${order.length} order`)
await prisma.$disconnect()
process.exit(0)
