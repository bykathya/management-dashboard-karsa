import prisma from '../prisma.js'
import rateLimit from 'express-rate-limit'
import { resolveWeb, whereLingkup } from '../utils/web.js'
import { studioBolehDilihat, peranStudio, peranKerja } from './circle.js'
import { anggotaStudio } from '../utils/penugasanDb.js'
import { hariIniWIB } from '../utils/kehadiran.js'
import { SUPER_ADMIN, hasAnyRole, atasanLingkup } from '../utils/roles.js'
import { buatKode, hashKode, MASA_BERLAKU_MS } from '../utils/telegramKode.js'
import { gajiShuBio } from './circleBuku.js'

// "MULAI DI SINI" v2 (21 Okt 2026): daftar kesiapan yang DIHITUNG dari data (bukan sekadar 3 centang), terbagi tiga:
//   wajib      — 3 hal sebelum unit bisa bekerja (tim, akun jualan, alur kerja — alur kini tersimpan di server, bukan di peramban)
//   disarankan — hal-hal agar fitur baru benar-benar jalan (keahlian, target, marketer, buku besar, Telegram, posisi SDM)
//   lingkup    — pengaturan circle (Kepala Circle ke atas / Super Admin): kalender libur, pemetaan kategori biaya, target semua unit
// plus tabel kesiapan semua unit untuk Kepala Circle ke atas. Kompatibel: akun / timTerkonfirmasi / order tetap dikirim.
const gagal = (res, kode, pesan) => res.status(kode).json({ success: false, message: pesan })
const wrap = (isi) => async (req, res) => { try { return await isi(req, res) } catch { return gagal(res, 500, 'Terjadi kesalahan, coba lagi') } }
const AKUN_OTOMATIS = 'Order Internal'
const atasan = (req, web) => atasanLingkup(peranKerja(req), web.lingkup) // Kepala Circle/Rumah Usaha alamat INI ke atas (21 Okt 2026)
const superAdmin = (req) => hasAnyRole(peranKerja(req), SUPER_ADMIN)
const langkah = (kunci, judul, ket, tab, selesai, rinci = null, extra = {}) => ({ kunci, judul, ket, tab, selesai, rinci, ...extra })
async function sesi(req, res) {
  const web = await resolveWeb(req)
  if (web.aud !== 'circle') { gagal(res, 403, 'Hanya untuk web circle'); return null }
  if (req.user?.aud === 'circle' && req.user.cs !== web.lingkup.slug) { gagal(res, 403, 'Token bukan untuk alamat ini'); return null }
  return web
}
async function kesiapanUnit(studioId, hari) {
  const bulan = Number(hari.slice(5, 7)), tahun = Number(hari.slice(0, 4))
  const [akun, anggota, atur, ahli, aturanLembur] = await Promise.all([
    prisma.akunProduksi.findMany({ where: { studioId, namaAkun: { not: AKUN_OTOMATIS } }, select: { id: true } }),
    anggotaStudio(studioId),
    prisma.pengaturanPenugasan.findUnique({ where: { studioId } }),
    prisma.keahlianTahap.count({ where: { studioId } }),
    prisma.pengaturanLembur.findUnique({ where: { studioId }, select: { mode: true } }),
  ])
  const ids = [...anggota.keys()]
  // Konfirmasi Tim hanya untuk PERAN KERJA (12 Nov 2026, laporan Najuwa: halaman Tim "7 dari 7", Mulai di sini "7 dari 10") — Secondline/
  // Penasihat/Kepala tidak perlu fungsi kerja (sama dengan Susunan tim & layar Tim). Telegram & posisi tetap menghitung semua anggota.
  const idsKerja = [...new Set((await prisma.userRole.findMany({ where: { studioId, userId: { in: ids }, roleType: { in: ['KOORDINATOR', 'PENDAMPING', 'ART_DIRECTOR', 'KADER', 'KARYAWAN', 'MAGANG'] } }, select: { userId: true } })).map(r => r.userId))]
  const [terkonfirmasi, tAkun, tUnit, marketer, penugasan, itemTetap, status, telegram, posisi, rekening, rutinBio, admin, bio] = await Promise.all([
    prisma.fungsiAnggota.findMany({ where: { studioId, terkonfirmasi: true, userId: { in: idsKerja } }, select: { userId: true }, distinct: ['userId'] }),
    prisma.targetOmsetAkun.count({ where: { akunId: { in: akun.map(a => a.id) }, tahun, bulan } }),
    prisma.targetOmsetUnit.count({ where: { studioId, tahun, bulan } }),
    prisma.fungsiAnggota.findMany({ where: { studioId, fungsi: 'MARKETER', userId: { in: ids } }, select: { userId: true }, distinct: ['userId'] }),
    prisma.penugasanAkunMarketer.findMany({ where: { akun: { studioId } }, select: { userId: true }, distinct: ['userId'] }),
    prisma.itemTetap.count({ where: { aktif: true, OR: [{ studioId }, { studioId: null }] } }),
    prisma.statusBulan.findMany({ where: { studioId }, select: { bulan: true, status: true, kasAwalManual: true } }),
    prisma.user.count({ where: { id: { in: ids }, telegramId: { not: null } } }),
    // posisi terisi = ditetapkan manual ATAU Koordinator unit ini (posisi otomatis dari peran Ekosistem, 12 Nov 2026)
    Promise.all([prisma.profilSdm.findMany({ where: { userId: { in: ids }, posisiSekarang: { not: null } }, select: { userId: true } }), prisma.userRole.findMany({ where: { studioId, roleType: 'KOORDINATOR', userId: { in: ids } }, select: { userId: true } })]).then(([a, b]) => new Set([...a, ...b].map(x => x.userId)).size),
    // Bio studio = sumber (12 Nov 2026): rekening, pengeluaran rutin, THP (gaji & Dignity), SHU dibaca buku besar circle
    prisma.studioRekening.count({ where: { studioId } }),
    prisma.studioPengeluaranRutin.count({ where: { studioId, jumlah: { gt: 0 } } }),
    prisma.produksiAdminMarket.findMany({ where: { studioId }, select: { akunIds: true } }),
    gajiShuBio(studioId, hari.slice(0, 7)),
  ])
  const profil = await prisma.profilAnggota.count({ where: { userId: { in: ids }, bio: { not: null } } })
  const dipegang = new Set(penugasan.map(p => p.userId))
  const marketerTanpaAkun = marketer.filter(m => !dipegang.has(m.userId)).length
  const kasSiap = status.some(s => s.kasAwalManual != null || s.status === 'DITUTUP')
  const n = ids.length
  return { akun: akun.length, n, nKerja: idsKerja.length, timOk: terkonfirmasi.length, alur: !!atur?.alurDisetujui, ahli, lembur: aturanLembur?.mode ?? null, targetAda: tAkun + tUnit > 0, marketer: marketer.length, marketerTanpaAkun, itemTetap, kasSiap, telegram, posisi, rekening, rutinBio, thpBio: bio.gaji.filter(g => g.dari === 'FF' || g.dari === 'Bio' || g.dari === 'slip').length, shuBio: bio.shu > 0, admin: admin.length, adminBerakun: admin.filter(a => a.akunIds.length).length, profil }
}

// "Mulai di sini" pribadi (11 Nov 2026) — marketer & talent. `disarankan` = kebiasaan harian yang dicentang dari datanya SENDIRI;
// `panduan` = petunjuk menu (tanpa centang). Tidak ada angka uang & tidak ada data orang lain.
async function mulaiPribadi(req, studioId, p) {
  // Karsa Circle (27 Nov 2026): alur order (Tugas saya, Kehadiran, Marketing, Produksi) disembunyikan — order dicatat Koordinator/Admin
  // di menu Pemasukan. Anggota cukup melengkapi profil, mengenal timnya, dan melihat slip. (Versi template ada di riwayat git.)
  const uid = req.user.id
  const [profil, slipFinal] = await Promise.all([
    prisma.profilAnggota.findUnique({ where: { userId: uid }, select: { bio: true } }),
    prisma.penggajian.count({ where: { userId: uid, studioId, status: { in: ['FINAL', 'DIBAYAR'] } } }),
  ])
  const disarankan = [langkah('profil', 'Lengkapi profilmu', 'Isi bio, keahlian, dan Instagram di Profil saya supaya teman satu circle kenal kamu.', 'profil', !!profil?.bio, profil?.bio ? 'bio sudah diisi' : 'bio belum diisi')]
  const panduan = [
    // Karsa (30 Nov 2026): Admin mencatat di Daily Sheet; semua anggota melihat order yang dikerjakannya di Order saya.
    ...(p.adminMarket ? [langkah('pemasukan', 'Daily Sheet', 'Tiap hari: catat chat dan order baru, lalu perbarui progres dan pembayaran sampai Lunas.', 'pemasukan', null)] : []),
    langkah('ordersaya', 'Order saya', 'Order yang kamu kerjakan, dengan progres dan deadline.', 'ordersaya', null),
    langkah('kru', 'Tim', 'Klik kartu teman untuk membaca bionya.', 'kru', null),
    langkah('slip', 'Slip saya', 'Slip muncul setelah difinalkan Koordinator.', 'slip', null, slipFinal > 0 ? `${slipFinal} slip tersedia` : 'belum ada slip'),
  ]
  return { peran: p.marketer ? 'marketer' : 'talent', wajib: [], wajibSelesai: true, disarankan, panduan, disarankanSelesai: disarankan.filter(l => l.selesai).length, disarankanTotal: disarankan.length }
}

// ADMIN KEUANGAN circle (2 Des 2026, permintaan Kepala Circle Karsa): daftar tugas bayar-membayar bulan ini di unit yang dipilih.
// Dicentang otomatis dari data: slip Final, slip Dibayar, biaya rutin FF dicentang dibayar, fee freelance lunas.
async function mulaiKeuangan(studioId, hari) {
  const tahun = Number(hari.slice(0, 4)), bulan = Number(hari.slice(5, 7)), ym = hari.slice(0, 7)
  const [slip, posFf, dibayarFf, utangFl] = await Promise.all([
    prisma.penggajian.findMany({ where: { studioId, bulan, tahun }, select: { status: true } }),
    prisma.ffItem.count({ where: { studioId, tahun, bulan, userId: null, rupiah: { gt: 0 } } }),
    prisma.bayarRutin.count({ where: { studioId, bulan: ym, sumber: 'FF' } }),
    prisma.assignmentProduksi.count({ where: { namaEksternal: { not: null }, userId: null, feeTalent: { gt: 0 }, statusBayar: { not: 'LUNAS' }, AND: [{ OR: [{ alasanBerhenti: null }, { alasanBerhenti: { not: 'Dilepas dari order (Daily Sheet)' } }, { statusBayar: { not: 'BELUM_LUNAS' } }, { dpAmount: { gt: 0 } }] }], order: { studioId, status: { not: 'BATAL' } } } }),
  ])
  const nSlip = slip.length, nFinal = slip.filter(x => x.status !== 'DRAFT').length, nBayar = slip.filter(x => x.status === 'DIBAYAR').length
  const disarankan = [
    langkah('slip', 'Siapkan slip gaji (tanggal 27)', 'Penggajian → Siapkan slip → isi bonus atau potongan → Final. Koordinator lalu mengirim slip ke talent.', 'gaji', nSlip > 0 && nFinal === nSlip, nSlip ? `${nFinal} dari ${nSlip} slip sudah Final` : 'slip bulan ini belum disiapkan'),
    langkah('transfer', 'Transfer gaji, lalu tandai Dibayar', 'Rekening tiap orang ada di Penggajian. Setelah transfer, klik Dibayar di slipnya.', 'gaji', nSlip > 0 && nBayar === nSlip, nSlip ? `${nBayar} dari ${nSlip} slip sudah dibayar` : 'belum ada slip'),
    langkah('rutin', 'Bayar biaya rutin', 'Arus Kas → centang biaya yang sudah ditransfer, pilih tanggal dan rekening. Status di Financial Forecasting ikut Lunas.', 'arus', posFf > 0 && dibayarFf >= posFf, posFf ? `${Math.min(dibayarFf, posFf)} dari ${posFf} biaya sudah dibayar` : 'belum ada biaya rutin di Financial Forecasting bulan ini'),
    langkah('freelance', 'Bayar fee freelance', 'Bayar freelance → klik DP atau Lunas setelah transfer. Rekening freelancer ada di barisnya.', 'bayarfreelance', utangFl === 0, utangFl ? `${utangFl} fee belum lunas` : 'tidak ada utang fee'),
  ]
  const panduan = [
    langkah('gaji', 'Penggajian', 'Slip gaji, rekening, dan honor mentor.', 'gaji', null),
    langkah('arus', 'Arus Kas', 'Uang masuk, uang keluar, dan biaya rutin bulan ini.', 'arus', null),
    langkah('bayarfreelance', 'Bayar freelance', 'Fee freelancer yang belum dibayar.', 'bayarfreelance', null),
    langkah('buku', 'Tutup bulan', 'Ringkasan bulan dan saldo tiap rekening.', 'buku', null),
    langkah('pemasukan', 'Daily Sheet', 'Order dan pendapatan tiap akun (lihat saja).', 'pemasukan', null),
  ]
  return { peran: 'keuangan', wajib: [], wajibSelesai: true, disarankan, panduan, disarankanSelesai: disarankan.filter(l => l.selesai).length, disarankanTotal: disarankan.length }
}

export const getMulai = wrap(async (req, res) => {
  const { studioId } = req.query
  const web = await sesi(req, res); if (!web) return
  if (!studioId || !(await studioBolehDilihat(req, studioId))) return gagal(res, 403, 'Bukan studio dalam wewenangmu')
  // 11 Nov 2026: "Mulai di sini" untuk SEMUA peran. Koordinator (pengelola unit; pemilik ikut melihat) → daftar kesiapan unit.
  // Marketer & talent → panduan kerja pribadi (dicentang otomatis dari datanya sendiri). Admin Market memakai daftar marketer/talent.
  const p = await peranStudio(req, studioId)
  if (p.keuangan) return res.json({ success: true, data: await mulaiKeuangan(studioId, hariIniWIB()) })
  if (!(p.manajer && !p.adminMarket)) return res.json({ success: true, data: await mulaiPribadi(req, studioId, p) })
  const hari = hariIniWIB(), k = await kesiapanUnit(studioId, hari)
  const slipBulanIni = await prisma.penggajian.count({ where: { studioId, bulan: Number(hari.slice(5, 7)), tahun: Number(hari.slice(0, 4)) } })
  const order = await prisma.orderProduksi.count({ where: { studioId } })
  // Karsa Circle (27 Nov 2026): order dicatat di menu Pemasukan (bukan alur tahapan), jadi Konfirmasi Tim, Alur kerja, keahlian,
  // penerbit invoice, marketer, lembur, Telegram, dan posisi tidak ditanyakan — menunya disembunyikan. Versi template ada di riwayat git.
  const wajib = [
    langkah('akun', 'Isi akun jualan', 'Akun tempat studio berjualan (Fiverr, Etsy, VGen, dan lainnya). Isi minimal satu.', 'akun', k.akun > 0, k.akun > 0 ? `${k.akun} akun` : 'belum ada akun'),
  ]
  const disarankan = [
    // Karsa (30 Nov 2026): THP dan rekening dipisah (permintaan Kepala Circle) — dua hal berbeda yang sama-sama diisi di web pusat.
    langkah('thp', 'Isi THP tim (web pusat)', 'Diisi di web pusat, menu Financial Forecasting. Angkanya otomatis dipakai di Penggajian dan Tutup bulan.', 'gaji', k.thpBio > 0, `${k.thpBio} orang ber-THP`, { tombol: 'Lihat Penggajian' }),
    langkah('rekening', 'Isi rekening dan kas (web pusat)', 'Diisi di web pusat, menu Detail Kas + Ekuitas.', 'buku', k.rekening > 0, `${k.rekening} rekening`, { tombol: 'Lihat hasilnya' }),
    langkah('buku', 'Saldo awal kas', k.rekening > 0
      ? 'Sekali di bulan pertama: Tutup bulan → Atur saldo awal → "Isi dari saldo web pusat" → Simpan. Bulan berikutnya otomatis.'
      : 'Sekali di bulan pertama: isi kas awal di Tutup bulan → Ringkasan.',
      'buku', k.kasSiap, k.kasSiap ? 'saldo awal sudah diisi' : 'saldo awal belum diisi'),
    langkah('gaji', 'Penggajian bulan ini', 'Tiap bulan: Siapkan slip → isi bonus atau potongan → Finalkan → Tandai dibayar.', 'gaji', slipBulanIni > 0, slipBulanIni > 0 ? `${slipBulanIni} slip bulan ini` : 'slip bulan ini belum disiapkan'),
    langkah('target', 'Target omset bulan ini', 'Diisi Koordinator di Progres Omset → Atur target.', 'penjualan', k.targetAda, k.targetAda ? 'sudah ada' : 'belum ada target bulan ini'),
    langkah('profil', 'Profil anggota', 'Anggota mengisi bio sendiri di Profil saya. Ingatkan yang belum.', 'kru', k.n > 0 && k.profil >= k.n, `${k.profil} dari ${k.n} anggota sudah mengisi bio`, { tombol: 'Lihat Tim' }),
  ]
  const data = { akun: k.akun, timTerkonfirmasi: k.timOk, order, alurDisetujui: k.alur, wajib, disarankan, wajibSelesai: wajib.every(l => l.selesai), disarankanSelesai: disarankan.filter(l => l.selesai).length, disarankanTotal: disarankan.length, atasan: atasan(req, web), superAdmin: superAdmin(req) }
  if (atasan(req, web)) {
    const kunci = whereLingkup(web.lingkup)
    const semua = await prisma.studio.findMany({ where: { ...kunci, statusAktif: true }, select: { id: true, nama: true, hitungDiEkosistem: true }, orderBy: { nama: 'asc' } })
    const unit = []; for (const s of semua) if (await studioBolehDilihat(req, s.id)) unit.push(s)
    const tahun = Number(hari.slice(0, 4)), bulan = Number(hari.slice(5, 7))
    const baris = []
    for (const s of unit) { const x = await kesiapanUnit(s.id, hari); baris.push({ studioId: s.id, nama: s.nama.trim(), akun: x.akun, anggota: x.n, kasSiap: x.kasSiap, target: x.targetAda, siap: x.akun > 0 }) }
    const [libur, belumPeta, totalKategori] = await Promise.all([
      prisma.hariLiburKerja.count({ where: { jenis: 'LIBUR', tanggal: { gte: new Date(`${tahun}-01-01T00:00:00Z`), lt: new Date(`${tahun + 1}-01-01T00:00:00Z`) } } }),
      prisma.kategoriBiaya.count({ where: { aktif: true, kategoriLedgerId: null } }),
      prisma.kategoriBiaya.count({ where: { aktif: true } }),
    ])
    const tanpaTarget = baris.filter(b => !b.target).length
    data.lingkup = [
      langkah('libur', `Kalender kerja ${tahun}: hari libur`, 'Kalau belum diisi, hari libur dihitung hari kerja. Diisi Super Admin di Analitik → Kalender kerja.', 'analitik', libur > 0, libur > 0 ? `${libur} hari libur terisi` : 'belum ada hari libur', { khusus: 'Super Admin' }),
      langkah('pemetaan', 'Pasangkan kategori biaya → laporan keuangan', 'Kategori yang belum dipasangkan tidak ikut Tutup bulan. Diisi Super Admin di Tutup bulan → Atur kategori.', 'buku', totalKategori > 0 && belumPeta === 0, totalKategori ? `${belumPeta} dari ${totalKategori} kategori belum dipasangkan` : 'belum ada kategori biaya', { khusus: 'Super Admin' }),
      langkah('targetSemua', 'Target omset semua unit bulan ini', 'Diisi Koordinator tiap unit. Di sini terlihat unit mana yang belum mengisi.', 'penjualan', baris.length > 0 && tanpaTarget === 0, baris.length ? `${baris.length - tanpaTarget} dari ${baris.length} unit punya target` : '—'),
    ]
    data.unitSiap = baris.sort((a, b) => Number(a.siap) - Number(b.siap) || a.nama.localeCompare(b.nama, 'id'))
    data.pengingatAktif = process.env.OTOMASI_AKTIF === '1'
  }
  return res.json({ success: true, data })
})

export const setAlurDisetujui = wrap(async (req, res) => {
  const { studioId, setuju } = req.body ?? {}
  if (!(await sesi(req, res))) return
  if (!studioId || !(await studioBolehDilihat(req, studioId))) return gagal(res, 403, 'Bukan studio dalam wewenangmu')
  if (!(await peranStudio(req, studioId)).manajer) return gagal(res, 403, 'Hanya Koordinator ke atas')
  const v = !!setuju
  await prisma.pengaturanPenugasan.upsert({ where: { studioId }, update: { alurDisetujui: v }, create: { studioId, alurDisetujui: v } })
  return res.json({ success: true, data: { alurDisetujui: v } })
})

// ── Telegram: tautkan dari web circle (pekerja circle tak punya halaman Profil Ekosistem). Mekanisme sama persis dengan Profil Ekosistem ──
export const kodeLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 5, keyGenerator: (req) => `kode-telegram:${req.user.id}`, standardHeaders: true, legacyHeaders: false, message: { success: false, message: 'Terlalu banyak permintaan kode, coba lagi dalam 15 menit' } })
export const getTelegram = wrap(async (req, res) => {
  if (!(await sesi(req, res))) return
  const u = await prisma.user.findUnique({ where: { id: req.user.id }, select: { telegramId: true, telegramKodeHash: true, telegramKodeKadaluarsa: true } })
  return res.json({ success: true, data: { tertaut: !!u?.telegramId, kodeAktif: !!u?.telegramKodeHash && !!u.telegramKodeKadaluarsa && u.telegramKodeKadaluarsa > new Date(), bot: process.env.TELEGRAM_BOT_USERNAME || 'nama_bot_anda' } })
})
export const buatKodeTelegram = wrap(async (req, res) => {
  if (!(await sesi(req, res))) return
  if (req.user?.imp) return gagal(res, 403, 'Tidak bisa saat menyamar')
  const kode = buatKode(), kadaluarsa = new Date(Date.now() + MASA_BERLAKU_MS)
  await prisma.user.update({ where: { id: req.user.id }, data: { telegramKodeHash: hashKode(kode), telegramKodeKadaluarsa: kadaluarsa } })
  res.set('Cache-Control', 'no-store')
  return res.json({ success: true, data: { kode, kadaluarsa, bot: process.env.TELEGRAM_BOT_USERNAME || 'nama_bot_anda' } })
})
export const putuskanTelegram = wrap(async (req, res) => {
  if (!(await sesi(req, res))) return
  if (req.user?.imp) return gagal(res, 403, 'Tidak bisa saat menyamar')
  await prisma.user.update({ where: { id: req.user.id }, data: { telegramId: null, telegramKodeHash: null, telegramKodeKadaluarsa: null } })
  return res.json({ success: true, message: 'Tautan Telegram diputus' })
})
