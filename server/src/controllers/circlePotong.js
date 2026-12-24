// Unggah source file per potongan paralel (23 Des 2026): file besar dipecah 8 MB, dikirim 4 potongan sekaligus,
// potongan gagal diulang sendiri. Fitur tetap sama (card & Form PH), hanya cara kirimnya lebih cepat dan tahan putus.
import fs from 'fs'
import { mkdir, readFile, writeFile, readdir, rm, rename, stat } from 'fs/promises'
import path from 'path'
import { randomBytes } from 'crypto'
import prisma from '../prisma.js'
import { sumberDir, EKST_SUMBER, MAKS_SUMBER } from '../middleware/upload.js'
import { akses } from './circleWorkspace.js'

export const UKURAN_POTONG = 8 * 1024 * 1024
const DIR = path.join(sumberDir, '.potong')
const gagal = (res, s, message) => res.status(s).json({ success: false, message })
const wrap = (fn) => async (req, res) => { try { await fn(req, res) } catch (e) { console.error('[potong]', e?.message); gagal(res, 500, 'Terjadi kesalahan, coba lagi') } }
const idSah = (id) => /^[a-f0-9]{48}$/.test(String(id ?? ''))
const folder = (id) => path.join(DIR, id)
async function bacaMeta(id) { if (!idSah(id)) return null; try { return JSON.parse(await readFile(path.join(folder(id), 'meta.json'), 'utf8')) } catch { return null } }
const tulisMeta = (id, m) => writeFile(path.join(folder(id), 'meta.json'), JSON.stringify(m))

async function cekAwal(nama, ukuran) {
  const ekst = path.extname(String(nama ?? '')).toLowerCase()
  if (!EKST_SUMBER.includes(ekst)) return `Source file harus ${EKST_SUMBER.join(', ')}`
  if (!(Number.isSafeInteger(ukuran) && ukuran > 0)) return 'Ukuran file tidak sah'
  if (ukuran > MAKS_SUMBER) return 'File terlalu besar. Maksimal 500 MB.'
  try { const st = await fs.promises.statfs(sumberDir); if (st.bavail * st.bsize - ukuran < 10 * 1024 ** 3) return 'Ruang server hampir penuh. Simpan file di Google Drive dulu dan kabari koordinator.' } catch { /* lanjut */ }
  return null
}
async function buatSesi(meta) {
  const id = randomBytes(24).toString('hex')
  await mkdir(folder(id), { recursive: true })
  const jumlah = Math.ceil(meta.ukuran / UKURAN_POTONG)
  await tulisMeta(id, { ...meta, jumlah, dibuat: Date.now() })
  return { id, ukuranPotong: UKURAN_POTONG, jumlah }
}

// POST /api/circle/ws/potong/mulai { kartuId, nama, ukuran } — di card (login)
export const mulaiKartu = wrap(async (req, res) => {
  const { kartuId, nama } = req.body ?? {}, ukuran = Number(req.body?.ukuran)
  const k = await prisma.kartuKerja.findUnique({ where: { id: String(kartuId ?? '') }, include: { jadwal: true } })
  if (!k) return gagal(res, 404, 'Card tidak ditemukan')
  const a = await akses(req, res, k.studioId); if (!a) return
  const hari = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10)
  const milik = k.illustratorId === req.user.id || (k.illustratorLain ?? []).includes(req.user.id) || k.jadwal.some(j => j.userId === req.user.id && j.tanggal >= hari)
  if (!(a.kelola || (milik && !a.lihatSaja))) return gagal(res, 403, 'Card ini bukan tugasmu')
  const salah = await cekAwal(nama, ukuran); if (salah) return gagal(res, 422, salah)
  return res.json({ success: true, data: await buatSesi({ jenis: 'kartu', kartuId: k.id, userId: req.user.id, nama: String(nama).slice(0, 200), ukuran }) })
})
// POST /api/circle/ws/publik/potong/:kode/mulai { nama, ukuran } — Form PH (tanpa login)
export const mulaiForm = wrap(async (req, res) => {
  const st = await prisma.studio.findFirst({ where: { kodeFormWs: String(req.params.kode ?? ''), fiturWorkspace: true, statusAktif: true }, select: { id: true } })
  if (!st) return gagal(res, 404, 'Link form tidak berlaku. Minta link terbaru ke admin studio.')
  const { nama } = req.body ?? {}, ukuran = Number(req.body?.ukuran)
  const salah = await cekAwal(nama, ukuran); if (salah) return gagal(res, 422, salah)
  return res.json({ success: true, data: await buatSesi({ jenis: 'form', studioId: st.id, kode: String(req.params.kode), nama: String(nama).slice(0, 200), ukuran }) })
})
// PUT /api/circle/ws/potong/:id/:i (badan = isi potongan) — id acak 48 karakter adalah kuncinya
export const kirimPotong = wrap(async (req, res) => {
  const m = await bacaMeta(req.params.id); if (!m || m.selesai) return gagal(res, 404, 'Sesi unggah tidak ditemukan. Ulangi unggah.')
  const i = Number(req.params.i); if (!Number.isInteger(i) || i < 0 || i >= m.jumlah) return gagal(res, 422, 'Nomor potongan salah')
  const isi = req.body; if (!Buffer.isBuffer(isi)) return gagal(res, 422, 'Potongan kosong')
  const harus = i < m.jumlah - 1 ? UKURAN_POTONG : m.ukuran - UKURAN_POTONG * (m.jumlah - 1)
  if (isi.length !== harus) return gagal(res, 422, 'Ukuran potongan tidak cocok')
  const sementara = path.join(folder(req.params.id), `${i}.tmp-${randomBytes(4).toString('hex')}`)
  await writeFile(sementara, isi); await rename(sementara, path.join(folder(req.params.id), `${i}.part`))
  return res.json({ success: true })
})
// Satukan semua potongan → file final di sumberDir. Mengembalikan { berkas, ukuran, nama } atau melempar pesan.
export async function satukan(id, cocok) {
  const m = await bacaMeta(id); if (!m || !cocok(m)) throw Object.assign(new Error('Sesi unggah tidak ditemukan. Ulangi unggah.'), { status: 404 })
  const ada = new Set((await readdir(folder(id))).filter(n => n.endsWith('.part')))
  const kurang = []; for (let i = 0; i < m.jumlah; i++) if (!ada.has(`${i}.part`)) kurang.push(i)
  if (kurang.length) throw Object.assign(new Error(`Masih ada ${kurang.length} potongan yang belum terkirim`), { status: 409 })
  const berkas = `${randomBytes(24).toString('hex')}${path.extname(m.nama).toLowerCase()}`, tujuan = path.join(sumberDir, berkas)
  const out = fs.createWriteStream(tujuan)
  for (let i = 0; i < m.jumlah; i++) await new Promise((ok, err) => { const rs = fs.createReadStream(path.join(folder(id), `${i}.part`)); rs.on('error', err); rs.on('end', ok); rs.pipe(out, { end: false }) })
  await new Promise((ok, err) => out.end(e => (e ? err(e) : ok())))
  const st = await stat(tujuan)
  await rm(folder(id), { recursive: true, force: true })
  if (st.size !== m.ukuran) { await rm(tujuan, { force: true }); throw Object.assign(new Error('File rusak saat disatukan. Ulangi unggah.'), { status: 422 }) }
  return { berkas, ukuran: st.size, nama: m.nama, meta: m }
}
// POST /api/circle/ws/potong/:id/selesai — card: langsung jadi source file di card
export const selesaiKartu = wrap(async (req, res) => {
  let h; try { h = await satukan(req.params.id, m => m.jenis === 'kartu' && m.userId === req.user.id) } catch (e) { return gagal(res, e.status ?? 500, e.message) }
  const k = await prisma.kartuKerja.findUnique({ where: { id: h.meta.kartuId }, select: { id: true, tahap: true, tahapKerja: true } })
  if (!k) { await rm(path.join(sumberDir, h.berkas), { force: true }); return gagal(res, 404, 'Card sudah dihapus') }
  const nama = (await prisma.user.findUnique({ where: { id: req.user.id }, select: { nama: true } }))?.nama ?? null
  const l = await prisma.kartuLampiran.create({ data: { kartuId: k.id, nama: h.nama, berkas: h.berkas, mime: 'application/octet-stream', ukuran: h.ukuran, jenis: 'SUMBER', olehId: req.user.id, olehNama: nama } })
  await prisma.kartuRiwayat.create({ data: { kartuId: k.id, teks: `Source file diunggah: ${h.nama}`, olehNama: nama, olehId: req.user.id } })
  return res.status(201).json({ success: true, data: { id: l.id } })
})
// Form PH: dipanggil kirimFormPublik dengan token sesi; mengembalikan data lampiran SUMBER atau null
export async function ambilSumberForm(token, kode) {
  if (!idSah(token)) return null
  return satukan(token, m => m.jenis === 'form' && m.kode === kode)
}
// Bersihkan sesi yang ditinggal lebih dari 24 jam (cron harian)
export async function bersihkanPotong() {
  let n = 0
  for (const id of await readdir(DIR).catch(() => [])) {
    const m = await bacaMeta(id)
    if (!m || Date.now() - m.dibuat > 24 * 3600000) { await rm(folder(id), { recursive: true, force: true }); n++ }
  }
  return n
}
