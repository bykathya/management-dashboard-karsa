// Pengingat deadline mepet lewat notifikasi HP/laptop (23 Des 2026, keputusan Kepala Circle): card Workspace yang deadline-nya
// hari ini atau besok dan belum Approved/Done. Dijalankan cron di bot-standalone (mulaiJadwal), sekali sehari.
import prisma from '../prisma.js'
import { kirimPush } from './webPush.js'
import { pengelolaStudio } from './pengingatDb.js'

export async function pushDeadline() {
  const hari = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10)
  const awal = new Date(hari + 'T00:00:00.000Z'), akhir = new Date(awal.getTime() + 2 * 86400000)
  const kartu = await prisma.kartuKerja.findMany({ where: { arsipPada: null, tahap: { notIn: ['APPROVED', 'DONE'] }, deadline: { gte: awal, lt: akhir }, studioId: { in: (await prisma.studio.findMany({ where: { fiturWorkspace: true }, select: { id: true } })).map(x => x.id) } }, select: { id: true, judul: true, studioId: true, illustratorId: true, illustratorLain: true, deadline: true } })
  const per = new Map() // userId → daftar card
  const tambah = (uid, k) => { if (!uid) return; if (!per.has(uid)) per.set(uid, new Map()); per.get(uid).set(k.id, k) }
  const pengelola = new Map()
  for (const k of kartu) {
    tambah(k.illustratorId, k); for (const u of k.illustratorLain ?? []) tambah(u, k)
    if (!pengelola.has(k.studioId)) pengelola.set(k.studioId, await pengelolaStudio(k.studioId))
    for (const uid of pengelola.get(k.studioId)) tambah(uid, k)
  }
  for (const [uid, m] of per) {
    const l = [...m.values()]
    const teks = l.map(k => `${k.judul} (${k.deadline.toISOString().slice(0, 10) === hari ? 'hari ini' : 'besok'})`).join(', ')
    await kirimPush([uid], { judul: `Deadline mepet: ${l.length} card`, isi: teks.slice(0, 240), url: l.length === 1 ? `/?kartu=${l[0].id}` : '/', tag: `deadline-${hari}` })
  }
  return { kartu: kartu.length, penerima: per.size }
}
