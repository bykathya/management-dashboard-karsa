// Jenjang karier (22 Des 2026): tiap anggota melihat posisinya sendiri.
// Posisi diatur oleh pengelola unit (Koordinator/Secondline unit itu ke atas), bukan oleh anggota sendiri.
import prisma from '../prisma.js'
import { studioBolehDilihat, peranStudio } from './circle.js'
import { anggotaStudio } from '../utils/penugasanDb.js'

export const KODE_POSISI = ['ap', 'at', 'pm', 'sl', 'kd', 'ma', 'pa', 'ks', 'tm', 'tt', 'sa', 'ad', 'mt']
const gagal = (res, s, message) => res.status(s).json({ success: false, message })
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)

// GET /api/circle/karier?studioId — posisi saya + (untuk pengelola) daftar tim unit ini
export const lihat = wrap(async (req, res) => {
  const saya = await prisma.user.findUnique({ where: { id: req.user.id }, select: { posisiKarier: true, posisiKarierDiubah: true, posisiKarierOleh: true } })
  const { studioId } = req.query
  let kelola = false, tim = []
  if (studioId && (await studioBolehDilihat(req, studioId))) {
    const p = await peranStudio(req, studioId)
    kelola = !!p.pengelola
    if (kelola) {
      const peta = await anggotaStudio(studioId)
      const data = await prisma.user.findMany({ where: { id: { in: [...peta.keys()] } }, select: { id: true, nama: true, posisiKarier: true } })
      tim = data.sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
    }
  }
  return res.json({ success: true, data: { posisi: saya?.posisiKarier ?? null, diubah: saya?.posisiKarierDiubah ?? null, oleh: saya?.posisiKarierOleh ?? null, kelola, tim } })
})

// PUT /api/circle/karier/:userId { studioId, posisi } — pengelola unit mengatur posisi anggota unitnya
export const atur = wrap(async (req, res) => {
  const { studioId } = req.body ?? {}
  const posisi = req.body?.posisi || null
  if (!studioId) return gagal(res, 422, 'studioId wajib diisi')
  if (posisi && !KODE_POSISI.includes(posisi)) return gagal(res, 422, 'Posisi tidak dikenal')
  if (!(await studioBolehDilihat(req, studioId))) return gagal(res, 403, 'Bukan studio dalam wewenangmu')
  const p = await peranStudio(req, studioId)
  if (!p.pengelola) return gagal(res, 403, 'Hanya Koordinator atau Secondline unit ini yang bisa mengatur posisi')
  const peta = await anggotaStudio(studioId)
  if (!peta.has(req.params.userId)) return gagal(res, 404, 'Anggota tidak ada di unit ini')
  const oleh = (await prisma.user.findUnique({ where: { id: req.user.id }, select: { nama: true } }))?.nama ?? null
  await prisma.user.update({ where: { id: req.params.userId }, data: { posisiKarier: posisi, posisiKarierDiubah: new Date(), posisiKarierOleh: oleh } })
  return res.json({ success: true, data: { posisi } })
})
