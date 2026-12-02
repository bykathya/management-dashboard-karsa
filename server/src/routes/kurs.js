import { Router } from 'express'
import prisma from '../prisma.js'
import { authenticate } from '../middleware/auth.js'
import { populateRoles } from '../middleware/checkRole.js'
import { hasAnyRole, SUPER_ADMIN } from '../utils/roles.js'
import { muatKurs, simpanKurs } from '../utils/kurs.js'

// GET /api/kurs → { kurs, diubahOleh, updatedAt, bolehUbah }   PUT /api/kurs { kurs } (Kepala Circle / Super Admin)
const router = Router()
const bolehUbah = (req) => hasAnyRole(req.userRoles ?? [], [...SUPER_ADMIN, 'KEPALA_CIRCLE'])
router.get('/', authenticate, populateRoles, async (req, res) => {
  try {
    const kurs = await muatKurs()
    const r = await prisma.pengaturanKurs.findUnique({ where: { id: 'utama' } }).catch(() => null)
    res.json({ success: true, data: { kurs, diubahOleh: r?.diubahOleh ?? null, updatedAt: r?.updatedAt ?? null, bolehUbah: bolehUbah(req) } })
  } catch { res.status(500).json({ success: false, message: 'Gagal memuat kurs' }) }
})
router.put('/', authenticate, populateRoles, async (req, res) => {
  try {
    if (!bolehUbah(req)) return res.status(403).json({ success: false, message: 'Hanya Kepala Circle atau Super Admin yang bisa mengubah kurs' })
    if (req.user?.imp) return res.status(403).json({ success: false, message: 'Tidak bisa mengubah kurs saat menyamar' })
    const kurs = Number(req.body?.kurs)
    if (!(Number.isFinite(kurs) && kurs >= 1000 && kurs <= 100000)) return res.status(422).json({ success: false, message: 'Kurs tidak wajar (isi Rp per 1 USD, mis. 17000)' })
    const oleh = (await prisma.user.findUnique({ where: { id: req.user.id }, select: { nama: true } }))?.nama ?? null
    const r = await simpanKurs(Math.round(kurs), oleh)
    res.json({ success: true, data: { kurs: r.kurs, diubahOleh: r.diubahOleh, updatedAt: r.updatedAt } })
  } catch { res.status(500).json({ success: false, message: 'Gagal menyimpan kurs' }) }
})
export default router
