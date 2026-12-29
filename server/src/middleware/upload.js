import multer from 'multer'
import path from 'path'
import { fileURLToPath } from 'url'
import { mkdirSync } from 'fs'
import { randomBytes } from 'crypto'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const kanbanDir = path.join(__dirname, '../../uploads/kanban')
mkdirSync(kanbanDir, { recursive: true })

const skbDir = path.join(__dirname, '../../uploads/skb')
mkdirSync(skbDir, { recursive: true })

const modulDir = path.join(__dirname, '../../uploads/modul')
mkdirSync(modulDir, { recursive: true })

// Penolakan upload yang pesannya MEMANG untuk pengguna (error handler di app.js menampilkannya apa adanya).
const tolak = (pesan) => Object.assign(new Error(pesan), { untukPengguna: true, status: 422 })

const makeStorage = (dir) => multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, dir),
  filename: (_req, file, cb) => {
    // /uploads di-serve tanpa auth (static, lihat app.js) — nama file ITU SENDIRI jadi satu-
    // satunya proteksi akses, jadi wajib acak kriptografis, bukan Math.random() yang predictable.
    const ext = path.extname(file.originalname).toLowerCase()
    cb(null, `${randomBytes(24).toString('hex')}${ext}`)
  },
})

const kanbanFilter = (_req, file, cb) => {
  const allowed = /\.(jpe?g|png|webp|gif|pdf)$/i
  if (allowed.test(path.extname(file.originalname))) cb(null, true)
  else cb(tolak('Tipe file tidak diizinkan. Gunakan JPG, PNG, WebP, GIF, atau PDF.'))
}

const pdfFilter = (_req, file, cb) => {
  if (path.extname(file.originalname).toLowerCase() === '.pdf') cb(null, true)
  else cb(tolak('Hanya file PDF yang diizinkan.'))
}

export const uploadKanban = multer({
  storage: makeStorage(kanbanDir),
  fileFilter: kanbanFilter,
  limits: { fileSize: 5 * 1024 * 1024 },
})

export const uploadSkb = multer({
  storage: makeStorage(skbDir),
  fileFilter: pdfFilter,
  limits: { fileSize: 10 * 1024 * 1024 },
})

export const uploadModul = multer({
  storage: makeStorage(modulDir),
  fileFilter: pdfFilter,
  limits: { fileSize: 20 * 1024 * 1024 },
})

// Bukti saldo kas (Detail Kas + Ekuitas, 27 Nov 2026): folder PRIVAT (bukan /uploads yang terbuka tanpa login).
// Dibuka hanya lewat GET /api/kas-detail/bukti/:id yang memeriksa login & wewenang unit.
export const buktiKasDir = path.join(__dirname, '../../private/bukti-kas')
mkdirSync(buktiKasDir, { recursive: true })
const gambarFilter = (_req, file, cb) => {
  if (/^image\/(png|jpe?g|webp|gif)$/i.test(file.mimetype)) cb(null, true)
  else cb(tolak('Bukti harus gambar (PNG, JPG, WebP, atau GIF).'))
}
export const uploadBuktiKas = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, buktiKasDir),
    filename: (_req, file, cb) => cb(null, `${randomBytes(24).toString('hex')}${({ 'image/png': '.png', 'image/jpeg': '.jpg', 'image/jpg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif' })[file.mimetype.toLowerCase()] ?? ''}`),
  }),
  fileFilter: gambarFilter,
  limits: { fileSize: 5 * 1024 * 1024, files: 10 },
})

// Dokumen anggota HR (KTP, NDA, SKCK, buku rekening — 28 Nov 2026): folder PRIVAT, gambar atau PDF, maks 8 MB.
export const dokumenAnggotaDir = path.join(__dirname, '../../private/dokumen-anggota')
mkdirSync(dokumenAnggotaDir, { recursive: true })
const EKST_DOK = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/jpg': '.jpg', 'image/webp': '.webp', 'application/pdf': '.pdf' }
export const uploadDokumenAnggota = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, dokumenAnggotaDir),
    filename: (_req, file, cb) => cb(null, `${randomBytes(24).toString('hex')}${EKST_DOK[file.mimetype.toLowerCase()] ?? ''}`),
  }),
  fileFilter: (_req, file, cb) => (EKST_DOK[file.mimetype.toLowerCase()] ? cb(null, true) : cb(tolak('Dokumen harus gambar (PNG/JPG/WebP) atau PDF.'))),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
})

// Workspace PM & PH (22 Des 2026): gambar card (referensi, moodboard, hasil tiap tahap, coretan revisi) di folder PRIVAT.
// Dibuka hanya lewat GET /api/circle/ws/lampiran/:id/berkas yang memeriksa login & wewenang studio. Source file tetap di Drive.
export const kartuKerjaDir = path.join(__dirname, '../../private/kartu-kerja')
mkdirSync(kartuKerjaDir, { recursive: true })
const EKST_GAMBAR = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/jpg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif' }
export const uploadKartuGambar = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, kartuKerjaDir),
    filename: (_req, file, cb) => cb(null, `${randomBytes(24).toString('hex')}${EKST_GAMBAR[file.mimetype.toLowerCase()] ?? ''}`),
  }),
  fileFilter: (_req, file, cb) => (EKST_GAMBAR[file.mimetype.toLowerCase()] ? cb(null, true) : cb(tolak('Gambar harus JPG, PNG, WebP, atau GIF.'))),
  limits: { fileSize: 20 * 1024 * 1024 /* 28 Des 2026: dari 5 MB */, files: 10 },
})

// Hasil dari freelance (26 Des 2026, keputusan Kepala Circle): gambar (maks 20 MB, dicek di controller) atau VIDEO MP4 / GIF animasi
// maks 50 MB. Video hasil ikut dihapus otomatis 30 hari setelah card Done (bersihkanSumber).
export const MAKS_GAMBAR = 20 * 1024 * 1024 // 28 Des 2026 (Kepala Circle): dari 5 MB
export const MAKS_VIDEO = 50 * 1024 * 1024
const EKST_HASIL = { ...EKST_GAMBAR, 'video/mp4': '.mp4' }
export const uploadKartuHasil = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, kartuKerjaDir),
    filename: (_req, file, cb) => cb(null, `${randomBytes(24).toString('hex')}${EKST_HASIL[file.mimetype.toLowerCase()] ?? ''}`),
  }),
  fileFilter: (_req, file, cb) => (EKST_HASIL[file.mimetype.toLowerCase()] ? cb(null, true) : cb(tolak('File harus gambar (JPG, PNG, WebP, GIF) atau video MP4.'))),
  limits: { fileSize: MAKS_VIDEO, files: 10 },
})

// Studio musik (27 Des 2026, keputusan Kepala Circle untuk Karsa): hasil kerja producer berupa audio MP3/WAV maks 50 MB,
// disimpan privat seperti gambar card. Audio TIDAK dihapus otomatis (dipakai lagi untuk konten).
const EKST_AUDIO = { 'audio/mpeg': '.mp3', 'audio/mp3': '.mp3', 'audio/wav': '.wav', 'audio/x-wav': '.wav', 'audio/wave': '.wav', 'audio/vnd.wave': '.wav' }
export const adalahAudio = (mime) => !!EKST_AUDIO[String(mime ?? '').toLowerCase()]
const EKST_MUSIK = { ...EKST_GAMBAR, ...EKST_AUDIO }
export const uploadKartuMusik = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, kartuKerjaDir),
    filename: (_req, file, cb) => cb(null, `${randomBytes(24).toString('hex')}${EKST_MUSIK[file.mimetype.toLowerCase()] ?? ''}`),
  }),
  fileFilter: (_req, file, cb) => (EKST_MUSIK[file.mimetype.toLowerCase()] ? cb(null, true) : cb(tolak('File harus gambar (JPG, PNG, WebP, GIF) atau audio MP3/WAV.'))),
  limits: { fileSize: MAKS_VIDEO, files: 10 },
})

// Guidelines studio (29 Des 2026, keputusan Kepala Circle): gambar contoh (maks 20 MB), contoh suara MP3/WAV (maks 50 MB),
// dan video guide MP4 maks 500 MB (resolusi maks 720p dicek di browser). Disimpan privat, dibuka lewat tautan bertanda tangan.
export const MAKS_VIDEO_GUIDE = 500 * 1024 * 1024
const EKST_GUIDE = { ...EKST_GAMBAR, ...EKST_AUDIO, 'video/mp4': '.mp4' }
export const uploadGayaMedia = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, kartuKerjaDir),
    filename: (_req, file, cb) => cb(null, `${randomBytes(24).toString('hex')}${EKST_GUIDE[file.mimetype.toLowerCase()] ?? ''}`),
  }),
  fileFilter: (_req, file, cb) => (EKST_GUIDE[file.mimetype.toLowerCase()] ? cb(null, true) : cb(tolak('File harus gambar (JPG, PNG, WebP, GIF), audio MP3/WAV, atau video MP4.'))),
  limits: { fileSize: MAKS_VIDEO_GUIDE, files: 10 },
})

// Source file kerja (23 Des 2026, keputusan Kepala Circle): PSD dan sejenisnya, maks 500 MB per file, disimpan privat.
// Dihapus otomatis 30 hari setelah card Done (cron di app.js). Dipilih dari ekstensi karena MIME file desain tidak baku.
export const EKST_SUMBER = ['.psd', '.psb', '.clip', '.csp', '.sai', '.sai2', '.kra', '.procreate', '.ai', '.tif', '.tiff', '.zip', '.rar', '.7z']
export const MAKS_SUMBER = 500 * 1024 * 1024
export const MAKS_BRIEF = 20 * 1024 * 1024
const adalahPdf = (file) => file.mimetype === 'application/pdf' || path.extname(String(file.originalname ?? '')).toLowerCase() === '.pdf'
export const sumberDir = path.join(kartuKerjaDir, 'sumber')
mkdirSync(sumberDir, { recursive: true })
const ekstSumber = (nama) => { const e = path.extname(String(nama ?? '')).toLowerCase(); return EKST_SUMBER.includes(e) ? e : null }
export const uploadKartuSumber = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, sumberDir),
    filename: (_req, file, cb) => cb(null, `${randomBytes(24).toString('hex')}${ekstSumber(file.originalname) ?? ''}`),
  }),
  fileFilter: (_req, file, cb) => (ekstSumber(file.originalname) ? cb(null, true) : cb(tolak(`Source file harus ${EKST_SUMBER.join(', ')}`))),
  limits: { fileSize: MAKS_SUMBER, files: 1 },
})
// Form PH publik: gambar referensi (maks 5 MB, dicek di controller) + 1 source file (maks 500 MB)
export const uploadFormPh = multer({
  storage: multer.diskStorage({
    destination: (_req, file, cb) => cb(null, file.fieldname === 'sumber' ? sumberDir : kartuKerjaDir),
    filename: (_req, file, cb) => cb(null, `${randomBytes(24).toString('hex')}${file.fieldname === 'sumber' ? (ekstSumber(file.originalname) ?? '') : file.fieldname === 'briefPdf' ? '.pdf' : (EKST_GAMBAR[file.mimetype.toLowerCase()] ?? '')}`),
  }),
  fileFilter: (_req, file, cb) => {
    if (file.fieldname === 'gambar') return EKST_GAMBAR[file.mimetype.toLowerCase()] ? cb(null, true) : cb(tolak('Gambar harus JPG, PNG, WebP, atau GIF.'))
    if (file.fieldname === 'sumber') return ekstSumber(file.originalname) ? cb(null, true) : cb(tolak(`Source file harus ${EKST_SUMBER.join(', ')}`))
    if (file.fieldname === 'briefPdf') return adalahPdf(file) ? cb(null, true) : cb(tolak('Brief harus berupa file PDF.'))
    return cb(tolak('Berkas tidak dikenal'))
  },
  limits: { fileSize: MAKS_SUMBER, files: 8 },
}).fields([{ name: 'gambar', maxCount: 6 }, { name: 'sumber', maxCount: 1 }, { name: 'briefPdf', maxCount: 1 }])
// Tolak unggahan besar lebih awal bila ruang disk tinggal sedikit (sisa < 10 GB) atau ukurannya jelas melebihi batas
export async function cekRuangSumber(req, res, next) {
  const panjang = Number(req.get('content-length') ?? 0)
  if (panjang > MAKS_SUMBER + 50 * 1024 * 1024) return res.status(413).json({ success: false, message: 'File terlalu besar. Maksimal 500 MB.' })
  try {
    const { statfs } = await import('fs/promises'); const st = await statfs(sumberDir)
    if (st.bavail * st.bsize - panjang < 10 * 1024 ** 3) return res.status(507).json({ success: false, message: 'Ruang server hampir penuh. Simpan file di Google Drive dulu dan kabari koordinator.' })
  } catch { /* statfs tidak tersedia: lanjut */ }
  next()
}

// Brief PDF di card (admin), maks 20 MB — diurai jadi Detail brief + moodboard
export const uploadBriefPdf = multer({
  storage: multer.diskStorage({ destination: (_req, _file, cb) => cb(null, kartuKerjaDir), filename: (_req, _file, cb) => cb(null, `${randomBytes(24).toString('hex')}.pdf`) }),
  fileFilter: (_req, file, cb) => (adalahPdf(file) ? cb(null, true) : cb(tolak('Brief harus berupa file PDF.'))),
  limits: { fileSize: MAKS_BRIEF, files: 1 },
})
