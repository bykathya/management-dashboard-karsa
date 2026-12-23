// Notifikasi HP/laptop (Web Push, 23 Des 2026): browser anggota mendaftar di sini setelah memberi izin notifikasi.
import prisma from '../prisma.js'
import { kunciVapid, kirimPush } from '../utils/webPush.js'

const gagal = (res, s, message) => res.status(s).json({ success: false, message })
const wrap = (fn) => async (req, res) => { try { await fn(req, res) } catch (e) { console.error('[push]', e?.message); gagal(res, 500, 'Terjadi kesalahan, coba lagi') } }
// Hanya layanan push resmi browser (Chrome/Android, Firefox, Safari/iPhone, Edge)
const HOST_SAH = [/\.googleapis\.com$/, /\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/, /\.mozaws\.net$/]

// GET /api/circle/push/kunci
export const kunci = wrap(async (req, res) => res.json({ success: true, data: { kunci: kunciVapid().pub } }))

// POST /api/circle/push/langganan { endpoint, keys: { p256dh, auth } }
export const langganan = wrap(async (req, res) => {
  const { endpoint, keys } = req.body ?? {}
  let u; try { u = new URL(String(endpoint)) } catch { return gagal(res, 422, 'Data langganan tidak sah') }
  if (u.protocol !== 'https:' || !HOST_SAH.some(r => r.test(u.hostname))) return gagal(res, 422, 'Layanan notifikasi tidak dikenal')
  const p256dh = String(keys?.p256dh ?? ''), auth = String(keys?.auth ?? '')
  if (!/^[\w-]{80,100}$/.test(p256dh) || !/^[\w-]{16,30}$/.test(auth)) return gagal(res, 422, 'Data langganan tidak sah')
  const perangkat = String(req.get('user-agent') ?? '').slice(0, 200) || null
  const ada = await prisma.pushLangganan.count({ where: { userId: req.user.id } })
  if (ada >= 10) await prisma.pushLangganan.deleteMany({ where: { id: { in: (await prisma.pushLangganan.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'asc' }, take: ada - 9, select: { id: true } })).map(x => x.id) } } })
  await prisma.pushLangganan.upsert({ where: { endpoint: u.href }, create: { userId: req.user.id, endpoint: u.href, p256dh, auth, perangkat }, update: { userId: req.user.id, p256dh, auth, perangkat } })
  return res.json({ success: true })
})

// DELETE /api/circle/push/langganan { endpoint }
export const berhenti = wrap(async (req, res) => {
  await prisma.pushLangganan.deleteMany({ where: { endpoint: String(req.body?.endpoint ?? ''), userId: req.user.id } })
  return res.json({ success: true })
})

// POST /api/circle/push/tes — kirim notifikasi percobaan ke semua perangkat milik saya
export const tes = wrap(async (req, res) => {
  const n = await prisma.pushLangganan.count({ where: { userId: req.user.id } })
  if (!n) return gagal(res, 404, 'Belum ada perangkat yang menyalakan notifikasi')
  await kirimPush([req.user.id], { judul: 'Tes notifikasi', isi: 'Notifikasi Karsa Circle sudah menyala di perangkat ini.', url: '/', tag: 'tes' })
  return res.json({ success: true, data: { perangkat: n } })
})
