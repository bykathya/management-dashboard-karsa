// DAILY SHEET (Karsa Circle, 27 Nov 2026, pola sheet harian Mas Zakin) — satu layar kerja harian studio:
//   • Inbox: chat masuk calon klien per minggu (tabel InboxSheet, USD).
//   • Order Progress: order = OrderProduksi biasa (supaya Progres Omset, Leaderboard, Gaji, dan Bayar freelance tetap membaca datanya),
//     dengan progres sederhana WIP / Revisi / Waitlist / Done yang dipetakan ke tahap templat (Waitlist = Masuk, WIP = tahap kerja
//     pertama, Revisi = Revisi klien, Done = Selesai). Executor = marketerId (admin pemegang order), Talent 1 & 2 = tim order.
//   • Lempar kerjaan: baris freelance di tim order (AssignmentProduksi tanpa akun) — dibayar lewat Bayar freelance seperti biasa.
// Hanya pengelola unit (Koordinator, Admin Market terbatas akunnya; pemilik lihat saja). Talent tidak melihat uang (aturan keras 2).
import prisma from '../prisma.js'
import { studioBolehDilihat, peranStudio, pastikanTahap, akunUntukOrder, saringAkun, orderDalamAkun, peranKerja } from './circle.js'
import { kelolaStudio } from '../utils/roles.js'
import { hitungThp } from '../utils/payroll.js'
import { ORDER_KLIEN, hitungNilaiBersih } from '../utils/produksi.js'
import { validasiUsd, rupiahDariUsd, KURS_BAWAAN } from '../utils/uang.js'
import { anggotaStudio } from '../utils/penugasanDb.js'
import { kartuDariOrder } from './circleWorkspace.js'
import { catatAudit } from '../utils/auditOrder.js'
import { jenisNormal } from '../utils/alur.js'
import { pastikanFreelancer } from '../utils/freelancer.js'

const gagal = (res, kode, pesan) => res.status(kode).json({ success: false, message: pesan })
const wibAwal = (s) => new Date(s + 'T00:00:00+07:00')
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100
const AKUN_OTOMATIS = 'Order Internal'
export const PROGRES = ['WAITLIST', 'WIP', 'REVISI', 'DONE']
export const JALUR = ['VGen Payments', 'PayPal', 'Ko-fi', 'Transfer bank', 'Lainnya']
const STATUS_INBOX = ['TANYA', 'DEAL', 'BATAL']

// Untuk kolom DATE (InboxSheet.tanggal): 1 bulan ini s.d. sebelum 1 bulan berikutnya, tengah malam UTC.
function rentangTanggal(bulan) {
  const [t, b] = String(bulan).split('-').map(Number)
  const berikut = b === 12 ? `${t + 1}-01` : `${t}-${String(b + 1).padStart(2, '0')}`
  return { gte: new Date(`${bulan}-01T00:00:00.000Z`), lt: new Date(`${berikut}-01T00:00:00.000Z`) }
}
function rentangBulan(bulan) {
  if (!/^\d{4}-\d{2}$/.test(String(bulan ?? ''))) return null
  const [t, b] = bulan.split('-').map(Number)
  if (b < 1 || b > 12) return null
  const berikut = b === 12 ? `${t + 1}-01` : `${t}-${String(b + 1).padStart(2, '0')}`
  return { gte: wibAwal(`${bulan}-01`), lt: wibAwal(`${berikut}-01`) }
}
// PH LTK (15 Des 2026, permintaan Kepala Circle): pilihan akun "INTERNAL" = order lemparan dari studio lain (PH LTK).
// Nilai diisi dalam RUPIAH lalu dihitung ke dolar dengan kurs order; studio pelempar disimpan di klienStudioId
// (tipeKlien INTERNAL_EKOSISTEM). Tetap masuk earning studio, tapi tidak dihitung ke target admin (KPI, utils/kpi.js).
// 15 Des 2026: studio pelempar = TEKS BEBAS (ada studio di luar Karsa yang ikut melempar). Kalau namanya sama dengan studio Karsa,
// klienStudioId ikut diisi (tipeKlien INTERNAL_EKOSISTEM); selain itu INTERNAL_JRU_LAIN.
async function studioPelempar(studioId, nama) {
  const teks = String(nama ?? '').trim().replace(/\s+/g, ' ').slice(0, 120)
  if (!teks) return { galat: 'Isi nama studio yang melempar order PH LTK ini' }
  const semua = await prisma.studio.findMany({ where: { statusAktif: true }, select: { id: true, nama: true } })
  const cocok = semua.find(x => x.nama.trim().toLowerCase() === teks.toLowerCase()) ?? null
  if (cocok?.id === studioId) return { galat: 'Studio pelempar harus studio lain' }
  return { studio: { id: cocok?.id ?? null, nama: cocok ? cocok.nama.trim() : teks } }
}
const rupiahSah = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 && n < 1e11 ? Math.round(n) : null }
const usdOrder = (o) => (o.nilaiUsd != null ? o.nilaiUsd : o.kurs > 0 ? o.nilaiKotor / o.kurs : o.nilaiKotor / KURS_BAWAAN)
const angkaUsd = (v) => (v === '' || v == null ? null : Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 1e7 ? r2(v) : undefined)
const tanggalSah = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s ?? '')) ? s : null)
const progresDari = (o) => o.progresSheet ?? (o.status === 'SELESAI' ? 'DONE' : o.status === 'MASUK' ? 'WAITLIST' : 'WIP')

// ubah: 'ph' = boleh untuk Art Director (hanya order PH, dicek pemanggil)
async function akses(req, res, studioId, ubah = false) {
  if (!studioId) { gagal(res, 422, 'studioId wajib diisi'); return null }
  if (!(await studioBolehDilihat(req, studioId))) { gagal(res, 403, 'Bukan studio dalam wewenangmu'); return null }
  const p = await peranStudio(req, studioId)
  if (!p.manajer && !p.artDirector) { gagal(res, 403, 'Daily Sheet hanya untuk Koordinator dan Admin unit'); return null }
  if (ubah && p.lihatSaja) { gagal(res, 403, 'Mode lihat saja'); return null }
  if (ubah && p.artDirector && ubah !== 'ph') { gagal(res, 403, 'Art Director hanya bisa mengubah order PH'); return null }
  return p
}
const orderPh = (o) => !!o?.pelemparNama || o?.akun?.namaAkun === AKUN_OTOMATIS

// Tahap templat untuk progres sederhana
export async function tahapProgres(studioId, progres) {
  const daftar = await pastikanTahap(studioId)
  const cari = (...jenis) => daftar.find(t => jenis.includes(jenisNormal(t.jenis)))
  const tahap = progres === 'DONE' ? cari('SELESAI') : progres === 'WAITLIST' ? cari('MASUK') : progres === 'REVISI' ? (cari('REVISI_KLIEN') ?? cari('KERJA')) : cari('KERJA')
  const status = progres === 'DONE' ? 'SELESAI' : progres === 'WAITLIST' ? 'MASUK' : 'PROSES'
  return { tahap: tahap ?? null, status }
}

// GET /api/circle/daily-sheet?studioId=…&bulan=YYYY-MM
export const muat = async (req, res) => {
  try {
    const { studioId } = req.query
    const rentang = rentangBulan(req.query.bulan); if (!rentang) return gagal(res, 422, 'bulan (YYYY-MM) wajib diisi')
    const p = await akses(req, res, studioId); if (!p) return
    const filterAkun = saringAkun(p)
    const [akunList, anggota, inbox, orders, terakhir, studioLain] = await Promise.all([
      prisma.akunProduksi.findMany({ where: { studioId, namaAkun: { not: AKUN_OTOMATIS }, ...(p.akunAdmin ? { id: { in: p.akunAdmin } } : {}) }, orderBy: [{ platform: 'asc' }, { namaAkun: 'asc' }], select: { id: true, namaAkun: true, platform: true, feePersen: true } }),
      anggotaStudio(studioId),
      // InboxSheet.tanggal bertipe DATE (tanpa jam): pakai batas tanggal kalender, bukan jam WIB. Dengan batas WIB
      // (30 Nov 17:00 UTC) Prisma memotongnya jadi 30 Nov, sehingga inbox tanggal terakhir bulan masuk ke bulan berikutnya (5 Des 2026).
      prisma.inboxSheet.findMany({ where: { studioId, tanggal: rentangTanggal(req.query.bulan), ...(p.akunAdmin ? { akunId: { in: p.akunAdmin } } : {}) }, orderBy: [{ tanggal: 'desc' }, { createdAt: 'desc' }] }),
      // Order bulan ini + order bulan lalu yang belum Done (masih di antrean)
      prisma.orderProduksi.findMany({
        where: { ...ORDER_KLIEN, studioId, status: { not: 'BATAL' }, ...filterAkun, OR: [{ tanggalMasuk: rentang }, { status: { not: 'SELESAI' }, tanggalMasuk: { lt: rentang.gte } }] },
        orderBy: [{ tanggalMasuk: 'desc' }, { createdAt: 'desc' }],
        select: { id: true, tanggalMasuk: true, deadline: true, klien: true, judul: true, kategori: true, nilaiKotor: true, nilaiUsd: true, kurs: true, mataUang: true,
          status: true, progresSheet: true, partialUsd: true, tipUsd: true, jalurBayar: true, statusBayar: true, tanggalLunas: true, akunId: true, marketerId: true,
          marketer: { select: { nama: true } }, akun: { select: { namaAkun: true, platform: true, earnLunas: true, feePersen: true } }, klienStudioId: true, klienStudio: { select: { nama: true } }, pelemparNama: true,
          assignments: { where: { berhentiPada: null }, orderBy: { createdAt: 'asc' }, select: { id: true, userId: true, namaEksternal: true, feeTalent: true, statusBayar: true, dpAmount: true, peran: true, user: { select: { nama: true } } } } },
      }),
      prisma.orderProduksi.findFirst({ where: { studioId, mataUang: 'USD', kurs: { not: null } }, orderBy: { createdAt: 'desc' }, select: { kurs: true } }),
      prisma.studio.findMany({ where: { statusAktif: true, id: { not: studioId } }, orderBy: { nama: 'asc' }, select: { id: true, nama: true } }),
    ])
    // Target bulanan (desain Karsa 28 Nov 2026): target unit + target per akun, sama dengan Progres Omset.
    const [th, bl] = req.query.bulan.split('-').map(Number)
    const [tUnit, tAkun, bolehTarget] = await Promise.all([
      prisma.targetOmsetUnit.findUnique({ where: { studioId_tahun_bulan: { studioId, tahun: th, bulan: bl } }, select: { targetUsd: true } }),
      prisma.targetOmsetAkun.findMany({ where: { akunId: { in: akunList.map(a => a.id) }, tahun: th, bulan: bl }, select: { akunId: true, targetUsd: true } }),
      kelolaStudio(peranKerja(req), studioId),
    ])
    const namaAkun = (o) => (!o.akun ? '—' : o.akun.namaAkun === AKUN_OTOMATIS ? 'PH LTK' : o.akun.namaAkun)
    const baris = orders.map(o => {
      const tim = o.assignments.filter(a => a.userId)
      const fl = o.assignments.filter(a => !a.userId)
      return {
        id: o.id, tanggal: o.tanggalMasuk, deadline: o.deadline, klien: o.klien, produk: o.kategori ?? o.judul, akunId: o.akunId, akun: namaAkun(o), platform: o.akun?.platform ?? null,
        executorId: o.marketerId, executor: o.marketer?.nama ?? null,
        talent: tim.map(a => ({ id: a.userId, nama: a.user?.nama ?? '—' })),
        freelance: fl.map(a => ({ assignmentId: a.id, nama: a.namaEksternal, fee: a.feeTalent, lunas: a.statusBayar === 'LUNAS', dp: a.dpAmount, peran: a.peran })),
        realUsd: r2(usdOrder(o)), kurs: o.kurs ?? KURS_BAWAAN, nilaiRp: Math.round(o.nilaiKotor),
        progres: progresDari(o), partialUsd: o.partialUsd ?? 0, tipUsd: o.tipUsd ?? 0, jalurBayar: o.jalurBayar, lunas: o.statusBayar === 'LUNAS', earnLunas: !!o.akun?.earnLunas, potongan: o.akun?.earnLunas ? (o.akun.feePersen ?? 0) : 0,
        bulanIni: o.tanggalMasuk >= rentang.gte,
        ph: o.akun?.namaAkun === AKUN_OTOMATIS, pelempar: o.pelemparNama ?? o.klienStudio?.nama?.trim() ?? null,
        partialRp: Math.round((o.partialUsd ?? 0) * (o.kurs ?? KURS_BAWAAN)),
      }
    })
    // EARNING STUDIO untuk admin per akun (15 Des 2026, Kepala Circle): admin hanya melihat ORDER akun yang ia pegang, tapi angka
    // earning studio (Realized/Partial/Tip/Milestone, Target bulanan, Payment Rail, Account Earnings) tetap untuk SEMUA akun.
    // Hanya angka per order tanpa nama klien/produk.
    let earningStudio = null
    if (p.akunAdmin) {
      const [semua, akunSemua] = await Promise.all([
        prisma.orderProduksi.findMany({ where: { ...ORDER_KLIEN, studioId, status: { not: 'BATAL' }, tanggalMasuk: rentang }, select: { akunId: true, nilaiKotor: true, nilaiUsd: true, kurs: true, partialUsd: true, tipUsd: true, jalurBayar: true, statusBayar: true, akun: { select: { namaAkun: true, earnLunas: true, feePersen: true } } } }),
        prisma.akunProduksi.findMany({ where: { studioId, namaAkun: { not: AKUN_OTOMATIS } }, orderBy: [{ platform: 'asc' }, { namaAkun: 'asc' }], select: { id: true, namaAkun: true, platform: true } }),
      ])
      earningStudio = {
        order: semua.map(o => ({ akunId: o.akunId, ph: o.akun?.namaAkun === AKUN_OTOMATIS, realUsd: r2(usdOrder(o)), partialUsd: o.partialUsd ?? 0, tipUsd: o.tipUsd ?? 0, jalurBayar: o.jalurBayar, lunas: o.statusBayar === 'LUNAS', earnLunas: !!o.akun?.earnLunas, potongan: o.akun?.earnLunas ? (o.akun.feePersen ?? 0) : 0, bulanIni: true })),
        akun: akunSemua.map(a => ({ id: a.id, nama: a.namaAkun, platform: a.platform })),
      }
    }
    return res.json({ success: true, data: {
      earningStudio,
      inbox: inbox.map(x => ({ ...x, akun: akunList.find(a => a.id === x.akunId)?.namaAkun ?? (x.akunId ? '—' : 'Tanpa akun') })),
      order: baris,
      pilihan: {
        akun: akunList.map(a => ({ id: a.id, nama: a.namaAkun, platform: a.platform })),
        anggota: [...anggota].map(([id, nama]) => ({ id, nama })).sort((a, b) => a.nama.localeCompare(b.nama, 'id')),
        progres: PROGRES, jalur: JALUR, statusInbox: STATUS_INBOX, kursBawaan: terakhir?.kurs ?? KURS_BAWAAN,
        studioLain: studioLain.map(x => ({ id: x.id, nama: x.nama.trim() })),
      },
      bolehUbah: !p.lihatSaja && !p.artDirector, artDirector: !!p.artDirector,
      target: { tahun: th, bulan: bl, unitUsd: tUnit?.targetUsd ?? null, akun: Object.fromEntries(tAkun.map(t => [t.akunId, t.targetUsd])), bolehUbah: !!bolehTarget },
    } })
  } catch {
    return gagal(res, 500, 'Gagal memuat Daily Sheet')
  }
}

function isiInbox(body) {
  const tanggal = tanggalSah(body.tanggal); if (!tanggal) return { galat: 'Tanggal harus diisi' }
  const klien = String(body.klien ?? '').trim().slice(0, 200); if (!klien) return { galat: 'Nama klien wajib diisi' }
  const agreedUsd = angkaUsd(body.agreedUsd), realUsd = angkaUsd(body.realUsd)
  if (agreedUsd === undefined || realUsd === undefined) return { galat: 'Nilai harus angka dolar 0 ke atas' }
  const status = STATUS_INBOX.includes(body.status) ? body.status : 'TANYA'
  const jalurBayar = body.jalurBayar ? String(body.jalurBayar).slice(0, 40) : null
  return { data: { tanggal: new Date(tanggal + 'T00:00:00.000Z'), klien, produk: String(body.produk ?? '').trim().slice(0, 200) || null, agreedUsd, realUsd, status, jalurBayar } }
}
async function akunSah(p, studioId, akunId) {
  if (!akunId) return null
  const a = await prisma.akunProduksi.findFirst({ where: { id: String(akunId), studioId }, select: { id: true } })
  if (!a || (p.akunAdmin && !p.akunAdmin.includes(a.id))) return undefined
  return a.id
}

// POST /api/circle/daily-sheet/inbox
export const tambahInbox = async (req, res) => {
  try {
    const { studioId } = req.body
    const p = await akses(req, res, studioId, true); if (!p) return
    const v = isiInbox(req.body); if (v.galat) return gagal(res, 422, v.galat)
    const akunId = await akunSah(p, studioId, req.body.akunId); if (akunId === undefined) return gagal(res, 422, 'Akun jualan bukan milik unit ini')
    const x = await prisma.inboxSheet.create({ data: { ...v.data, studioId, akunId, olehId: req.user.id } })
    return res.status(201).json({ success: true, data: { id: x.id } })
  } catch { return gagal(res, 500, 'Gagal mencatat inbox') }
}
// PATCH /api/circle/daily-sheet/inbox/:id
export const ubahInbox = async (req, res) => {
  try {
    const ada = await prisma.inboxSheet.findUnique({ where: { id: req.params.id } }); if (!ada) return gagal(res, 404, 'Inbox tidak ditemukan')
    const p = await akses(req, res, ada.studioId, true); if (!p) return
    const v = isiInbox({ ...ada, tanggal: ada.tanggal.toISOString().slice(0, 10), ...req.body }); if (v.galat) return gagal(res, 422, v.galat)
    const akunId = req.body.akunId !== undefined ? await akunSah(p, ada.studioId, req.body.akunId) : ada.akunId
    if (akunId === undefined) return gagal(res, 422, 'Akun jualan bukan milik unit ini')
    await prisma.inboxSheet.update({ where: { id: ada.id }, data: { ...v.data, akunId } })
    return res.json({ success: true, data: { id: ada.id } })
  } catch { return gagal(res, 500, 'Gagal mengubah inbox') }
}
// DELETE /api/circle/daily-sheet/inbox/:id
export const hapusInbox = async (req, res) => {
  try {
    const ada = await prisma.inboxSheet.findUnique({ where: { id: req.params.id } }); if (!ada) return gagal(res, 404, 'Inbox tidak ditemukan')
    const p = await akses(req, res, ada.studioId, true); if (!p) return
    if (p.akunAdmin && !p.akunAdmin.includes(ada.akunId)) return gagal(res, 403, 'Bukan akun yang kamu pegang')
    await prisma.inboxSheet.delete({ where: { id: ada.id } })
    return res.json({ success: true, data: { id: ada.id } })
  } catch { return gagal(res, 500, 'Gagal menghapus inbox') }
}

// POST /api/circle/daily-sheet/order { studioId, tanggal, klien, produk, akunId, executorId?, talent1Id, talent2Id?, deadline?, realUsd, kurs, progres, partialUsd?, tipUsd?, jalurBayar?, lunas? }
export const tambahOrder = async (req, res) => {
  try {
    const { studioId } = req.body
    const p = await akses(req, res, studioId, true); if (!p) return
    const tanggal = tanggalSah(req.body.tanggal); if (!tanggal) return gagal(res, 422, 'Tanggal harus diisi')
    const klien = String(req.body.klien ?? '').trim().slice(0, 200); if (!klien) return gagal(res, 422, 'Nama klien wajib diisi')
    const produk = String(req.body.produk ?? '').trim().slice(0, 250); if (!produk) return gagal(res, 422, 'Produk / jasa wajib diisi')
    const ph = req.body.akunId === 'INTERNAL'
    let realUsd = req.body.realUsd, nilaiRpPh = null, pelempar = null
    if (ph) {
      nilaiRpPh = rupiahSah(req.body.nilaiRp); if (!nilaiRpPh) return gagal(res, 422, 'Isi nilai order PH LTK dalam Rupiah')
      const k = Number(req.body.kurs); if (!(k >= 1000 && k <= 100000)) return gagal(res, 422, 'Kurs harus antara 1.000 dan 100.000')
      const sp = await studioPelempar(studioId, req.body.pelempar); if (sp.galat) return gagal(res, 422, sp.galat)
      pelempar = sp.studio; realUsd = r2(nilaiRpPh / k)
    }
    const galatUsd = validasiUsd({ mataUang: 'USD', nilaiUsd: realUsd, kurs: req.body.kurs }); if (galatUsd) return gagal(res, 422, galatUsd)
    const pilihAkun = await akunUntukOrder(studioId, req.body.akunId); if (pilihAkun.galat) return gagal(res, 422, pilihAkun.galat)
    if (p.akunAdmin && !p.akunAdmin.includes(pilihAkun.akun.id) && pilihAkun.akun.namaAkun !== AKUN_OTOMATIS) return gagal(res, 403, 'Bukan akun yang kamu pegang')
    const anggota = await anggotaStudio(studioId)
    // Order yang dikerjakan freelance (3 Des 2026, permintaan Kepala Circle): daftar { nama, peran?, fee? }, maks 3 orang per order.
    // Nama baru otomatis masuk Database Freelance; fee masuk Bayar freelance seperti Lempar Kerjaan.
    const fl = (Array.isArray(req.body.freelance) ? req.body.freelance : []).map(x => ({ nama: String(x?.nama ?? '').trim().slice(0, 200), peran: String(x?.peran ?? '').trim().slice(0, 60) || null, fee: x?.fee === '' || x?.fee == null ? null : Number(x.fee) })).filter(x => x.nama)
    if (fl.length > 3) return gagal(res, 422, 'Maksimal 3 freelancer per order')
    if (fl.some(x => x.fee != null && !(Number.isFinite(x.fee) && x.fee >= 0))) return gagal(res, 422, 'Fee freelancer harus angka rupiah 0 ke atas')
    if (new Set(fl.map(x => x.nama.toLowerCase())).size !== fl.length) return gagal(res, 422, 'Nama freelancer tidak boleh dobel')
    const talentIds = [...new Set([req.body.talent1Id, req.body.talent2Id].filter(Boolean))]
    if (!talentIds.length && !fl.length) return gagal(res, 422, 'Pilih Talent 1 atau isi freelancer yang mengerjakan')
    if (talentIds.some(id => !anggota.has(id))) return gagal(res, 422, 'Talent harus anggota studio ini')
    const executorId = req.body.executorId || null
    if (executorId && !anggota.has(executorId)) return gagal(res, 422, 'Executor harus anggota studio ini')
    const progres = PROGRES.includes(req.body.progres) ? req.body.progres : 'WIP'
    let partialUsd = angkaUsd(req.body.partialUsd), tipUsd = angkaUsd(req.body.tipUsd)
    if (ph && req.body.partialRp !== undefined && req.body.partialRp !== '' && req.body.partialRp != null) {
      const v = Number(req.body.partialRp); if (!(Number.isFinite(v) && v >= 0)) return gagal(res, 422, 'DP harus angka rupiah 0 ke atas')
      partialUsd = v > 0 ? r2(v / Number(req.body.kurs)) : null
    }
    if (partialUsd === undefined || tipUsd === undefined) return gagal(res, 422, 'Partial dan tip harus angka dolar 0 ke atas')
    const deadline = req.body.deadline ? tanggalSah(req.body.deadline) : null
    if (req.body.deadline && !deadline) return gagal(res, 422, 'Deadline tidak sah')
    const lunas = !!req.body.lunas
    const { tahap, status } = await tahapProgres(studioId, progres)
    const akun = pilihAkun.akun, nilai = ph ? nilaiRpPh : rupiahDariUsd(realUsd, req.body.kurs)
    const waktu = new Date(`${tanggal}T12:00:00+07:00`)
    const flData = []
    for (const x of fl) flData.push({ namaEksternal: x.nama, tipeEksternal: 'FREELANCER_PERORANGAN', talentEksternalId: await pastikanFreelancer(studioId, x.nama), peran: x.peran, feeTalent: x.fee })
    const order = await prisma.orderProduksi.create({ data: {
      studioId, akunId: akun.id, tipeKlien: !ph ? 'EKSTERNAL' : pelempar.id ? 'INTERNAL_EKOSISTEM' : 'INTERNAL_JRU_LAIN', klienStudioId: pelempar?.id ?? null, pelemparNama: pelempar?.nama ?? null, klien, judul: produk, kategori: produk,
      nilaiDisepakati: nilai, nilaiKotor: nilai, nilaiBersih: hitungNilaiBersih(nilai, akun.feePersen),
      mataUang: ph ? 'IDR' : 'USD', kurs: Number(req.body.kurs), nilaiUsd: Number(realUsd),
      status, subStatus: tahap?.nama ?? null, tahapId: tahap?.id ?? null, progresSheet: progres,
      partialUsd, tipUsd, jalurBayar: JALUR.includes(req.body.jalurBayar) ? req.body.jalurBayar : null,
      tanggalMasuk: waktu, tanggalSelesai: progres === 'DONE' ? waktu : null, deadline: deadline ? new Date(deadline + 'T00:00:00.000Z') : null,
      statusBayar: lunas ? 'LUNAS' : (partialUsd ?? 0) > 0 ? 'DP' : 'BELUM_LUNAS', tanggalLunas: lunas ? waktu : null,
      marketerId: executorId,
      assignments: { create: [...talentIds.map(userId => ({ userId })), ...flData] },
    } })
    await catatAudit(order.id, req.user.id, 'BUAT', [{ field: 'daily-sheet', dari: null, ke: ph ? `${produk} · PH LTK dari ${pelempar.nama} · Rp ${nilaiRpPh} (≈ USD ${realUsd}) · ${progres}` : `${produk} · ${akun.namaAkun} · USD ${req.body.realUsd} · ${progres}` }])
    await kartuDariOrder({ ...order, catatan: order.catatan ?? null }, { talentIds, olehNama: (await prisma.user.findUnique({ where: { id: req.user.id }, select: { nama: true } }))?.nama ?? null }) // Workspace (22 Des 2026)
    return res.status(201).json({ success: true, data: { id: order.id } })
  } catch { return gagal(res, 500, 'Gagal mencatat order') }
}

// PATCH /api/circle/daily-sheet/order/:id { progres?, partialUsd?, tipUsd?, jalurBayar?, lunas?, deadline?, executorId? }
export const ubahOrder = async (req, res) => {
  try {
    const o = await prisma.orderProduksi.findUnique({ where: { id: req.params.id }, select: { id: true, studioId: true, akunId: true, status: true, progresSheet: true, statusBayar: true, partialUsd: true, klien: true, kategori: true, judul: true, tanggalMasuk: true, nilaiUsd: true, kurs: true, nilaiKotor: true, klienStudioId: true, pelemparNama: true, akun: { select: { feePersen: true, namaAkun: true } }, assignments: { where: { berhentiPada: null }, select: { id: true, userId: true, statusBayar: true, dpAmount: true, feeTalent: true, peran: true } } } })
    if (!o || o.status === 'BATAL') return gagal(res, 404, 'Order tidak ditemukan')
    const p = await akses(req, res, o.studioId, 'ph'); if (!p) return
    if (p.artDirector && !orderPh(o)) return gagal(res, 403, 'Art Director hanya bisa mengubah order PH')
    if (!orderDalamAkun(p, o)) return gagal(res, 403, 'Bukan akun yang kamu pegang')
    const data = {}, jejak = []
    if (req.body.progres !== undefined) {
      if (!PROGRES.includes(req.body.progres)) return gagal(res, 422, 'Progres tidak dikenal')
      const { tahap, status } = await tahapProgres(o.studioId, req.body.progres)
      Object.assign(data, { progresSheet: req.body.progres, status, tahapId: tahap?.id ?? null, subStatus: tahap?.nama ?? null, tanggalSelesai: req.body.progres === 'DONE' ? new Date() : null })
      jejak.push({ field: 'progres', dari: o.progresSheet, ke: req.body.progres })
    }
    let phAkhir = o.akun?.namaAkun === AKUN_OTOMATIS // dipakai bila akun diganti di bawah
    for (const k of ['partialUsd', 'tipUsd']) if (req.body[k] !== undefined) {
      const v = angkaUsd(req.body[k]); if (v === undefined) return gagal(res, 422, 'Nilai harus angka dolar 0 ke atas'); data[k] = v
    }
    if (req.body.jalurBayar !== undefined) data.jalurBayar = JALUR.includes(req.body.jalurBayar) ? req.body.jalurBayar : null
    if (req.body.deadline !== undefined) { const d = req.body.deadline ? tanggalSah(req.body.deadline) : null; if (req.body.deadline && !d) return gagal(res, 422, 'Deadline tidak sah'); data.deadline = d ? new Date(d + 'T00:00:00.000Z') : null }
    if (req.body.executorId !== undefined) {
      if (req.body.executorId && !(await anggotaStudio(o.studioId)).has(req.body.executorId)) return gagal(res, 422, 'Executor harus anggota studio ini')
      data.marketerId = req.body.executorId || null
    }
    // UBAH DATA DASAR ORDER (3 Des 2026, permintaan Kepala Circle: salah isi talent/klien saat uji coba)
    if (req.body.klien !== undefined) { const v = String(req.body.klien ?? '').trim().slice(0, 200); if (!v) return gagal(res, 422, 'Nama klien wajib diisi'); data.klien = v; jejak.push({ field: 'klien', dari: o.klien, ke: v }) }
    if (req.body.produk !== undefined) { const v = String(req.body.produk ?? '').trim().slice(0, 250); if (!v) return gagal(res, 422, 'Produk / jasa wajib diisi'); Object.assign(data, { judul: v, kategori: v }); jejak.push({ field: 'produk', dari: o.kategori ?? o.judul, ke: v }) }
    if (req.body.tanggal !== undefined) { const t = tanggalSah(req.body.tanggal); if (!t) return gagal(res, 422, 'Tanggal tidak sah'); data.tanggalMasuk = new Date(`${t}T12:00:00+07:00`); jejak.push({ field: 'tanggal', dari: o.tanggalMasuk?.toISOString().slice(0, 10), ke: t }) }
    let feePersen = o.akun?.feePersen ?? 0
    if (req.body.akunId !== undefined && req.body.akunId !== o.akunId) {
      const pilih = await akunUntukOrder(o.studioId, req.body.akunId); if (pilih.galat) return gagal(res, 422, pilih.galat)
      if (p.akunAdmin && !p.akunAdmin.includes(pilih.akun.id) && pilih.akun.namaAkun !== AKUN_OTOMATIS) return gagal(res, 403, 'Bukan akun yang kamu pegang')
      data.akunId = pilih.akun.id; feePersen = pilih.akun.feePersen ?? 0; jejak.push({ field: 'akun', dari: o.akunId, ke: pilih.akun.id })
      phAkhir = pilih.akun.namaAkun === AKUN_OTOMATIS
    }
    // PH LTK: studio pelempar & nilai Rupiah → dolar
    if (phAkhir && (req.body.pelempar !== undefined || (data.akunId && !o.pelemparNama))) {
      const sp = await studioPelempar(o.studioId, req.body.pelempar ?? o.pelemparNama); if (sp.galat) return gagal(res, 422, sp.galat)
      Object.assign(data, { klienStudioId: sp.studio.id, pelemparNama: sp.studio.nama, tipeKlien: sp.studio.id ? 'INTERNAL_EKOSISTEM' : 'INTERNAL_JRU_LAIN' })
      if (sp.studio.nama !== o.pelemparNama) jejak.push({ field: 'studio pelempar', dari: o.pelemparNama, ke: sp.studio.nama })
    } else if (!phAkhir && data.akunId && (o.klienStudioId || o.pelemparNama)) Object.assign(data, { klienStudioId: null, pelemparNama: null, tipeKlien: 'EKSTERNAL' })
    if (phAkhir && (req.body.nilaiRp !== undefined || req.body.kurs !== undefined || data.akunId || req.body.partialRp !== undefined)) {
      const nilaiRp = req.body.nilaiRp !== undefined ? rupiahSah(req.body.nilaiRp) : Math.round(o.nilaiKotor)
      if (!nilaiRp) return gagal(res, 422, 'Isi nilai order PH LTK dalam Rupiah')
      const kursBaru = Number(req.body.kurs !== undefined ? req.body.kurs : o.kurs ?? KURS_BAWAAN)
      if (!(kursBaru >= 1000 && kursBaru <= 100000)) return gagal(res, 422, 'Kurs harus antara 1.000 dan 100.000')
      const usd = r2(nilaiRp / kursBaru)
      Object.assign(data, { mataUang: 'IDR', nilaiUsd: usd, kurs: kursBaru, nilaiDisepakati: nilaiRp, nilaiKotor: nilaiRp, nilaiBersih: hitungNilaiBersih(nilaiRp, feePersen) })
      if (req.body.partialRp !== undefined) {
        const v = req.body.partialRp === '' || req.body.partialRp == null ? 0 : Number(req.body.partialRp)
        if (!(Number.isFinite(v) && v >= 0)) return gagal(res, 422, 'DP harus angka rupiah 0 ke atas')
        data.partialUsd = v > 0 ? r2(v / kursBaru) : null
      }
      if (nilaiRp !== Math.round(o.nilaiKotor) || kursBaru !== o.kurs) jejak.push({ field: 'nilai', dari: `Rp ${Math.round(o.nilaiKotor)}`, ke: `Rp ${nilaiRp} (≈ USD ${usd})` })
    } else if (!phAkhir && (req.body.realUsd !== undefined || req.body.kurs !== undefined || data.akunId)) {
      const usdBaru = req.body.realUsd !== undefined ? req.body.realUsd : o.nilaiUsd, kursBaru = req.body.kurs !== undefined ? req.body.kurs : o.kurs
      const galat = validasiUsd({ mataUang: 'USD', nilaiUsd: usdBaru, kurs: kursBaru }); if (galat) return gagal(res, 422, galat)
      const nilai = rupiahDariUsd(usdBaru, kursBaru)
      Object.assign(data, { mataUang: 'USD', nilaiUsd: Number(usdBaru), kurs: Number(kursBaru), nilaiDisepakati: nilai, nilaiKotor: nilai, nilaiBersih: hitungNilaiBersih(nilai, feePersen) })
      if (Number(usdBaru) !== o.nilaiUsd || Number(kursBaru) !== o.kurs) jejak.push({ field: 'nilai', dari: `USD ${o.nilaiUsd} × ${o.kurs}`, ke: `USD ${usdBaru} × ${kursBaru}` })
    }
    let talentBaru = null
    if (req.body.talent1Id !== undefined || req.body.talent2Id !== undefined) {
      talentBaru = [...new Set([req.body.talent1Id, req.body.talent2Id].filter(Boolean))]
      const anggota = await anggotaStudio(o.studioId)
      if (talentBaru.some(id => !anggota.has(id))) return gagal(res, 422, 'Talent harus anggota studio ini')
    }
    // Freelancer dari form Ubah (3 Des 2026): tambah { nama, peran?, fee? } dan lepas (assignmentId). Dilepas = dihentikan (berhentiPada),
    // jadi fee & riwayat bayarnya tetap ada di Bayar freelance. Maks 3 freelancer aktif per order.
    const flLama = o.assignments.filter(a => !a.userId)
    const flLepas = (Array.isArray(req.body.freelanceLepas) ? req.body.freelanceLepas : []).map(String).filter(id => flLama.some(a => a.id === id))
    const flTambah = (Array.isArray(req.body.freelanceTambah) ? req.body.freelanceTambah : []).map(x => ({ nama: String(x?.nama ?? '').trim().slice(0, 200), peran: String(x?.peran ?? '').trim().slice(0, 60) || null, fee: x?.fee === '' || x?.fee == null ? null : Number(x.fee) })).filter(x => x.nama)
    if (flTambah.some(x => x.fee != null && !(Number.isFinite(x.fee) && x.fee >= 0))) return gagal(res, 422, 'Fee freelancer harus angka rupiah 0 ke atas')
    // Ubah fee/bagian freelancer yang sudah ada (3 Des 2026: dulu harus lepas + tambah → fee tampil dobel di Bayar freelance)
    const flUbah = (Array.isArray(req.body.freelanceUbah) ? req.body.freelanceUbah : []).map(x => ({ id: String(x?.assignmentId ?? ''), peran: x?.peran === undefined ? undefined : (String(x.peran ?? '').trim().slice(0, 60) || null), fee: x?.fee === undefined ? undefined : x.fee === '' || x.fee == null ? null : Number(x.fee) })).filter(x => flLama.some(a => a.id === x.id) && !flLepas.includes(x.id))
    if (flUbah.some(x => x.fee != null && x.fee !== undefined && !(Number.isFinite(x.fee) && x.fee >= 0))) return gagal(res, 422, 'Fee freelancer harus angka rupiah 0 ke atas')
    const flSisa = flLama.length - flLepas.length + flTambah.length
    if (flSisa > 3) return gagal(res, 422, 'Maksimal 3 freelancer per order')
    const timSisa = talentBaru ? talentBaru.length : o.assignments.filter(a => a.userId).length
    if (!timSisa && !flSisa) return gagal(res, 422, 'Order harus dikerjakan seseorang: pilih Talent 1 atau tambahkan freelancer')
    if (req.body.lunas !== undefined) {
      const lunas = !!req.body.lunas, partial = data.partialUsd ?? o.partialUsd ?? 0
      data.statusBayar = lunas ? 'LUNAS' : partial > 0 ? 'DP' : 'BELUM_LUNAS'; data.tanggalLunas = lunas ? new Date() : null
      jejak.push({ field: 'statusBayar', dari: o.statusBayar, ke: data.statusBayar })
    } else if (data.partialUsd !== undefined && o.statusBayar !== 'LUNAS') data.statusBayar = (data.partialUsd ?? 0) > 0 ? 'DP' : 'BELUM_LUNAS'
    const ops = [prisma.orderProduksi.update({ where: { id: o.id }, data })]
    if (flLepas.length) {
      // Belum dibayar sama sekali = salah isi → dihapus. Sudah DP/lunas → dihentikan saja supaya riwayat bayarnya tetap ada.
      const belum = flLama.filter(a => flLepas.includes(a.id) && a.statusBayar === 'BELUM_LUNAS' && !(a.dpAmount > 0)).map(a => a.id)
      const sudah = flLepas.filter(id => !belum.includes(id))
      if (belum.length) ops.push(prisma.assignmentProduksi.deleteMany({ where: { id: { in: belum } } }))
      if (sudah.length) ops.push(prisma.assignmentProduksi.updateMany({ where: { id: { in: sudah } }, data: { berhentiPada: new Date(), berhentiOleh: req.user.id, alasanBerhenti: 'Dilepas dari order (Daily Sheet)' } }))
      jejak.push({ field: 'freelance lepas', dari: flLepas.length, ke: null })
    }
    for (const x of flUbah) {
      const lama = flLama.find(a => a.id === x.id), d = {}
      if (x.fee !== undefined && x.fee !== lama.feeTalent) d.feeTalent = x.fee
      if (x.peran !== undefined && x.peran !== lama.peran) d.peran = x.peran
      if (Object.keys(d).length) { ops.push(prisma.assignmentProduksi.update({ where: { id: x.id }, data: d })); jejak.push({ field: 'freelance', dari: `${lama.peran ?? ''} ${lama.feeTalent ?? ''}`.trim(), ke: `${d.peran ?? lama.peran ?? ''} ${d.feeTalent ?? lama.feeTalent ?? ''}`.trim() }) }
    }
    for (const x of flTambah) { ops.push(prisma.assignmentProduksi.create({ data: { orderId: o.id, namaEksternal: x.nama, tipeEksternal: 'FREELANCER_PERORANGAN', talentEksternalId: await pastikanFreelancer(o.studioId, x.nama), peran: x.peran, feeTalent: x.fee } })); jejak.push({ field: 'freelance', dari: null, ke: x.nama }) }
    if (talentBaru) {
      const lama = o.assignments.filter(a => a.userId), lamaIds = lama.map(a => a.userId)
      const lepas = lama.filter(a => !talentBaru.includes(a.userId)).map(a => a.id), tambah = talentBaru.filter(id => !lamaIds.includes(id))
      if (lepas.length) ops.push(prisma.assignmentProduksi.updateMany({ where: { id: { in: lepas } }, data: { berhentiPada: new Date() } }))
      if (tambah.length) ops.push(prisma.assignmentProduksi.createMany({ data: tambah.map(userId => ({ orderId: o.id, userId })) }))
      if (lepas.length || tambah.length) jejak.push({ field: 'talent', dari: lamaIds.join(','), ke: talentBaru.join(',') })
    }
    await prisma.$transaction(ops)
    if (jejak.length) await catatAudit(o.id, req.user.id, 'UBAH', jejak)
    // 29 Des 2026: freelance ditambahkan ke order yang belum punya card → card dibuat (studio musik: masuk papan Freelance)
    if (flTambah.length) { const ob = await prisma.orderProduksi.findUnique({ where: { id: o.id } }); if (ob && ob.progresSheet !== 'DONE') await kartuDariOrder(ob, { olehNama: (await prisma.user.findUnique({ where: { id: req.user.id }, select: { nama: true } }))?.nama ?? null }) }
    return res.json({ success: true, data: { id: o.id } })
  } catch { return gagal(res, 500, 'Gagal mengubah order') }
}

// ── PERFORMA, BONUS & LEMBUR (Karsa Circle, 27 Nov 2026) ─────────────────────────────────────────────
// Pendapatan = earn order bulan ini (nilai SEMUA order, sudah dibayar maupun belum) + tip, sama dengan Milestone Total di Daily Sheet (27 Des 2026).
//   Admin: order dari akun yang dipegangnya. Artist: order yang ia kerjakan (dibagi rata bila ada Talent 2).
// Bonus  = bila target > 0 dan pendapatan ≥ target → dana bonus × persentase; selain itu "SEMANGAT" (0).
// Komisi = bila target > 0 dan pendapatan > target → (pendapatan − target) × komisi% × kurs; selain itu "KEJAR BONUS DULU YA!" (0).
// Mengubah setelan & mengirim ke slip = Koordinator ke atas unit (aturan keras 7). Admin unit melihat saja.
const r0 = (n) => Math.round(Number(n) || 0)
export function hitungBonusKomisi({ pendapatanUsd, targetUsd, pool, persen, komisiPersen, kurs }) {
  const ok = targetUsd > 0
  const bonus = ok && pendapatanUsd >= targetUsd ? r0((pool * persen) / 100) : null
  const komisi = ok && pendapatanUsd > targetUsd ? r0((pendapatanUsd - targetUsd) * (komisiPersen / 100) * kurs) : null
  return { bonus, komisi }
}
// Model PRODUCER (22 Des 2026, permintaan Kepala Circle untuk satu studio musik): admin = bonus + komisi seperti biasa;
// producer = bonus (dana × porsi target) + bonus kelipatan (tiap KELIPATAN_USD di atas target → BONUS_KELIPATAN), keduanya cair
// hanya bila produksi ≥ target DAN uang masuk studio bulan ini ≥ TARGET_STUDIO_USD. Produksi = nilai order yang dikirim final
// (Done) bulan ini, dibagi rata bila dikerjakan berdua; DP belum dihitung. PH LTK tidak dihitung ke target mana pun.
export const MODEL_PRODUCER = { targetStudioUsd: 2500, kelipatanUsd: 250, bonusKelipatan: 200_000, kurs: 17_000, komisiPersen: 5, poolAdmin: 1_500_000, poolArtis: 1_500_000 }
export function hitungBonusProducer({ produksiUsd, targetUsd, pool, persen, studioUsd, aturan = MODEL_PRODUCER }) {
  const capai = targetUsd > 0 && produksiUsd >= targetUsd
  const cair = capai && studioUsd >= aturan.targetStudioUsd
  const kelipatan = capai ? Math.floor((produksiUsd - targetUsd) / aturan.kelipatanUsd) : 0
  return {
    statusBonus: !capai ? 'SEMANGAT' : cair ? 'CAIR' : 'MENUNGGU_STUDIO', kelipatan,
    bonus: cair ? r0((pool * persen) / 100) : null,
    komisi: cair ? kelipatan * aturan.bonusKelipatan : null, // disimpan sebagai "komisi" supaya ikut ke slip gaji
  }
}
// Earn = semua order bulan ini (dibayar atau belum) + tip (27 Des 2026)
const uangMasukUsd = (o) => (!o.akun?.earnLunas || o.statusBayar === 'LUNAS' ? (usdOrder(o) + (o.tipUsd ?? 0)) * (o.akun?.earnLunas ? 1 - (o.akun.feePersen ?? 0) : 1) : 0)
const kunciPeriode = (bulan) => { const [t, b] = bulan.split('-').map(Number); return { tahun: t, bulan: b } }

async function hitungPerforma(studioId, bulanKunci) {
  const rentang = rentangBulan(bulanKunci), { tahun, bulan } = kunciPeriode(bulanKunci)
  const studioInfo = await prisma.studio.findUnique({ where: { id: studioId }, select: { modelBonus: true } })
  const producer = studioInfo?.modelBonus === 'PRODUCER'
  const [setelan, simpanan, orders, adminMarket, anggota, akun, terakhir, aturan, slip, lembur, ordersFinal] = await Promise.all([
    prisma.performaSheet.findUnique({ where: { studioId_tahun_bulan: { studioId, tahun, bulan } } }),
    prisma.performaOrang.findMany({ where: { studioId, tahun, bulan } }),
    prisma.orderProduksi.findMany({ where: { ...ORDER_KLIEN, studioId, status: { not: 'BATAL' }, tanggalMasuk: rentang }, select: { akunId: true, nilaiKotor: true, nilaiUsd: true, kurs: true, mataUang: true, statusBayar: true, partialUsd: true, tipUsd: true, akun: { select: { namaAkun: true, earnLunas: true, feePersen: true } }, assignments: { where: { berhentiPada: null, userId: { not: null } }, select: { userId: true } } } }),
    prisma.produksiAdminMarket.findMany({ where: { studioId }, select: { id: true, userId: true, akunIds: true } }),
    prisma.userRole.findMany({ where: { studioId, roleType: { not: 'DIGNITY' }, user: { statusAktif: true } }, select: { user: { select: { id: true, nama: true, posisi: true } } } }),
    prisma.akunProduksi.findMany({ where: { studioId, namaAkun: { not: AKUN_OTOMATIS } }, select: { id: true, namaAkun: true, platform: true }, orderBy: { namaAkun: 'asc' } }),
    prisma.orderProduksi.findFirst({ where: { studioId, mataUang: 'USD', kurs: { not: null } }, orderBy: { createdAt: 'desc' }, select: { kurs: true } }),
    prisma.pengaturanLembur.findUnique({ where: { studioId }, select: { mode: true } }),
    prisma.penggajian.findMany({ where: { studioId, tahun, bulan }, select: { userId: true, status: true } }),
    prisma.lemburKehadiran.findMany({ where: { studioId, tanggalKerja: { gte: new Date(`${bulanKunci}-01T00:00:00.000Z`), lt: new Date(rentang.lt.getTime() + 7 * 3600000) } }, orderBy: { tanggalKerja: 'desc' }, select: { id: true, userId: true, tanggalKerja: true, menit: true, catatan: true, status: true, nilaiProyek: true, nilaiUsulan: true, sumber: true, ditinjauOleh: true, penggajianId: true } }),
    producer ? prisma.orderProduksi.findMany({ where: { ...ORDER_KLIEN, studioId, status: { not: 'BATAL' }, tanggalSelesai: rentang, OR: [{ progresSheet: 'DONE' }, { progresSheet: null, status: 'SELESAI' }], NOT: { akun: { namaAkun: AKUN_OTOMATIS } } },
      select: { nilaiKotor: true, nilaiUsd: true, kurs: true, mataUang: true, kartuKerja: { select: { illustratorId: true, illustratorLain: true, jadwal: { select: { userId: true } } } }, assignments: { where: { berhentiPada: null, userId: { not: null } }, select: { userId: true } } } }) : [],
  ])
  const orang = new Map(); for (const r of anggota) orang.set(r.user.id, r.user)
  const M = MODEL_PRODUCER
  const set = producer
    ? { poolAdmin: setelan?.poolAdmin ?? M.poolAdmin, poolArtis: setelan?.poolArtis ?? M.poolArtis, komisiPersen: setelan?.komisiPersen ?? M.komisiPersen, kurs: setelan?.kurs ?? M.kurs, targetStudioUsd: M.targetStudioUsd, kelipatanUsd: M.kelipatanUsd, bonusKelipatan: M.bonusKelipatan }
    : { poolAdmin: setelan?.poolAdmin ?? 0, poolArtis: setelan?.poolArtis ?? 0, komisiPersen: setelan?.komisiPersen ?? 5, kurs: setelan?.kurs ?? terakhir?.kurs ?? KURS_BAWAAN }
  const studioUsd = r2(orders.filter(o => o.akun?.namaAkun !== AKUN_OTOMATIS).reduce((s, o) => s + uangMasukUsd(o), 0))
  // 2 Jan 2027 (Kepala Circle): order yang dikerjakan 2 orang dibagi rata. Tim order = talent di Daily Sheet + producer di card
  // Workspace-nya (producer utama, producer tambahan, dan yang dijadwalkan di "Dikerjakan oleh (per hari)").
  const timFinal = (o) => [...new Set([...o.assignments.map(a => a.userId), ...(o.kartuKerja ? [o.kartuKerja.illustratorId, ...(o.kartuKerja.illustratorLain ?? []), ...o.kartuKerja.jadwal.map(j => j.userId)] : [])].filter(u => u && orang.has(u)))]
  const prodArtis = (userId) => { let p = 0, n = 0; for (const o of ordersFinal) { const t = timFinal(o); if (!t.includes(userId)) continue; n++; p += usdOrder(o) / t.length } return { p: r2(p), n } }
  const pendAkun = (akunId) => r2(orders.filter(o => o.akunId === akunId).reduce((s, o) => s + uangMasukUsd(o), 0))
  const pendArtis = (userId) => { let p = 0, n = 0; for (const o of orders) { const t = o.assignments.map(a => a.userId); if (!t.includes(userId)) continue; n++; p += uangMasukUsd(o) / new Set(t).size } return { p: r2(p), n } }
  const slipDari = (userId) => slip.find(x => x.userId === userId)?.status ?? null
  // Admin: yang tersimpan + Admin Market unit (akun pertama yang dipegangnya)
  const adminIds = new Map(simpanan.filter(x => x.jenis === 'ADMIN').map(x => [x.userId, x]))
  for (const a of adminMarket) if (!adminIds.has(a.userId) && orang.has(a.userId)) adminIds.set(a.userId, { userId: a.userId, akunId: a.akunIds[0] ?? null, targetUsd: 0, persen: 0 })
  // Persentase bonus otomatis (2 Des 2026, permintaan Kepala Circle): porsi target orang itu dari total target kelompoknya,
  // jadi total selalu 100% dan yang targetnya lebih besar mendapat bagian dana bonus lebih besar.
  const persenDariTarget = (rows) => { const total = rows.reduce((a, x) => a + (x.targetUsd ?? 0), 0); return (x) => total > 0 ? r2(((x.targetUsd ?? 0) / total) * 100) : 0 }
  // Model PRODUCER: yang tidak memegang akun dan tidak punya target admin bulan ini tidak tampil di tabel admin
  // (mis. Koordinator/Art Director yang dulu admin).
  const pegangAwal = new Map(adminMarket.map(a => [a.userId, (a.akunIds ?? []).filter(id => akun.some(k => k.id === id)).length]))
  const adminRows = [...adminIds.values()].filter(x => orang.has(x.userId) && (!producer || (pegangAwal.get(x.userId) ?? 0) > 0 || (x.targetUsd ?? 0) > 0)), persenAdmin = persenDariTarget(adminRows)
  // Satu admin bisa memegang beberapa akun (3 Des 2026, Secondline Sorai pegang 2 akun): akun yang dicentang di kolom Akun Performa
  // (tersimpan sebagai akun Admin Market) → pendapatan = jumlah semua akun itu. Belum ada centang → akun lama di baris Performa.
  const pegang = new Map(adminMarket.map(a => [a.userId, (a.akunIds ?? []).filter(id => akun.some(k => k.id === id))]))
  const idAm = new Map(adminMarket.map(a => [a.userId, a.id]))
  const admin = adminRows.map(x => ({ ...x, persen: persenAdmin(x) })).map(x => {
    const banyak = (pegang.get(x.userId) ?? []).length ? pegang.get(x.userId) : null // akun yang dicentang di kolom Akun Performa
    const pend = banyak ? r2(banyak.reduce((t, id) => t + pendAkun(id), 0)) : x.akunId ? pendAkun(x.akunId) : 0
    return { userId: x.userId, nama: orang.get(x.userId).nama, akunId: x.akunId, akunIds: banyak, adminMarketId: idAm.get(x.userId) ?? null, targetUsd: x.targetUsd, persen: x.persen, pendapatanUsd: pend, slip: slipDari(x.userId),
      ...hitungBonusKomisi({ pendapatanUsd: pend, targetUsd: x.targetUsd, pool: set.poolAdmin, persen: x.persen, komisiPersen: set.komisiPersen, kurs: set.kurs }) }
  }).sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
  // Artist: yang tersimpan + siapa pun yang mengerjakan order bulan ini
  const artisIds = new Map(simpanan.filter(x => x.jenis === 'ARTIS').map(x => [x.userId, x]))
  for (const o of [...orders, ...ordersFinal]) for (const a of o.assignments) if (!artisIds.has(a.userId) && orang.has(a.userId)) artisIds.set(a.userId, { userId: a.userId, targetUsd: 0, persen: 0 })
  for (const o of ordersFinal) for (const u of timFinal(o)) if (!artisIds.has(u)) artisIds.set(u, { userId: u, targetUsd: 0, persen: 0 })
  // 2 Jan 2027 (Kepala Circle): model PRODUCER — siapa pun yang memakai KPI Producer di studio ini selalu tampil di tabel producer,
  // walau belum punya order bulan ini (mis. Art Director yang juga produksi)
  if (producer) {
    const kpiP = await prisma.kpiAnggota.findMany({ where: { studioId, daftar: { nama: { contains: 'producer', mode: 'insensitive' } } }, select: { userId: true } })
    for (const x of kpiP) if (!artisIds.has(x.userId) && orang.has(x.userId)) artisIds.set(x.userId, { userId: x.userId, targetUsd: 0, persen: 0 })
  }
  const artisRows = [...artisIds.values()].filter(x => orang.has(x.userId)), persenArtis = persenDariTarget(artisRows)
  const artis = artisRows.map(x => ({ ...x, persen: persenArtis(x) })).map(x => {
    if (producer) {
      const { p, n } = prodArtis(x.userId)
      return { userId: x.userId, nama: orang.get(x.userId).nama, peran: orang.get(x.userId).posisi ?? null, jumlahOrder: n, targetUsd: x.targetUsd, persen: x.persen, pendapatanUsd: p, slip: slipDari(x.userId),
        ...hitungBonusProducer({ produksiUsd: p, targetUsd: x.targetUsd, pool: set.poolArtis, persen: x.persen, studioUsd }) }
    }
    const { p, n } = pendArtis(x.userId)
    return { userId: x.userId, nama: orang.get(x.userId).nama, peran: orang.get(x.userId).posisi ?? null, jumlahOrder: n, targetUsd: x.targetUsd, persen: x.persen, pendapatanUsd: p, slip: slipDari(x.userId),
      ...hitungBonusKomisi({ pendapatanUsd: p, targetUsd: x.targetUsd, pool: set.poolArtis, persen: x.persen, komisiPersen: set.komisiPersen, kurs: set.kurs }) }
  }).sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
  return {
    tahun, bulan, setelan: set, admin, artis, model: producer ? 'PRODUCER' : null, studioUsd,
    lembur: lembur.map(l => ({ ...l, nama: orang.get(l.userId)?.nama ?? '—', durasiJam: l.menit ? r2(l.menit / 60) : null })),
    anggota: [...orang.values()].map(u => ({ id: u.id, nama: u.nama })).sort((a, b) => a.nama.localeCompare(b.nama, 'id')),
    akun: akun.map(a => ({ id: a.id, nama: a.namaAkun, platform: a.platform })),
    modeLembur: aturan?.mode ?? 'PER_PROYEK', // Karsa: bawaan lembur = fee pekerjaan (30 Nov 2026)
  }
}

// GET /api/circle/daily-sheet/performa?studioId&bulan=YYYY-MM
export const muatPerforma = async (req, res) => {
  try {
    const { studioId } = req.query
    if (!rentangBulan(req.query.bulan)) return gagal(res, 422, 'bulan (YYYY-MM) wajib diisi')
    const p = await akses(req, res, studioId); if (!p) return
    const koordinator = !p.lihatSaja && (await kelolaStudio(peranKerja(req), studioId))
    const d = await hitungPerforma(studioId, req.query.bulan)
    return res.json({ success: true, data: { ...d, bolehUbah: koordinator, bolehCatatLembur: !p.lihatSaja && !p.artDirector, saya: req.user.id } })
  } catch { return gagal(res, 500, 'Gagal memuat performa') }
}

async function koordinatorUnit(req, res, studioId) {
  const p = await akses(req, res, studioId, true); if (!p) return false
  if (!(await kelolaStudio(peranKerja(req), studioId))) { gagal(res, 403, 'Target, dana bonus, dan komisi hanya diatur Koordinator unit'); return false }
  return true
}
const angka = (v, maks) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= maks ? n : undefined }

// PUT /api/circle/daily-sheet/performa { studioId, bulan, setelan?: {poolAdmin, poolArtis, komisiPersen, kurs}, orang?: [{userId, jenis, akunId?, targetUsd, persen}] }
export const simpanPerforma = async (req, res) => {
  try {
    const { studioId } = req.body
    if (!rentangBulan(req.body.bulan)) return gagal(res, 422, 'bulan (YYYY-MM) wajib diisi')
    if (!(await koordinatorUnit(req, res, studioId))) return
    const { tahun, bulan } = kunciPeriode(req.body.bulan)
    const oleh = (await prisma.user.findUnique({ where: { id: req.user.id }, select: { nama: true } }))?.nama ?? null
    if (req.body.setelan) {
      const s = req.body.setelan, data = {}
      for (const [k, maks] of [['poolAdmin', 1e10], ['poolArtis', 1e10], ['komisiPersen', 100], ['kurs', 100000]]) {
        if (s[k] === undefined) continue
        const n = angka(s[k], maks); if (n === undefined) return gagal(res, 422, `${k} tidak sah`); data[k] = n
      }
      // Model PRODUCER: baris baru dimulai dari nilai bawaan model (dana bonus, kurs) supaya mengubah satu isian tidak menolkan yang lain
      const st = await prisma.studio.findUnique({ where: { id: studioId }, select: { modelBonus: true } })
      const awal = st?.modelBonus === 'PRODUCER' ? { poolAdmin: MODEL_PRODUCER.poolAdmin, poolArtis: MODEL_PRODUCER.poolArtis, komisiPersen: MODEL_PRODUCER.komisiPersen, kurs: MODEL_PRODUCER.kurs } : {}
      await prisma.performaSheet.upsert({ where: { studioId_tahun_bulan: { studioId, tahun, bulan } }, update: { ...data, diubahOleh: oleh }, create: { studioId, tahun, bulan, ...awal, ...data, diubahOleh: oleh } })
    }
    if (Array.isArray(req.body.orang)) {
      const anggota = await anggotaStudio(studioId)
      const akunUnit = new Set((await prisma.akunProduksi.findMany({ where: { studioId }, select: { id: true } })).map(a => a.id))
      for (const o of req.body.orang.slice(0, 100)) {
        if (!anggota.has(o.userId) || !['ADMIN', 'ARTIS'].includes(o.jenis)) return gagal(res, 422, 'Orang harus anggota unit ini')
        const targetUsd = angka(o.targetUsd ?? 0, 1e7), persen = angka(o.persen ?? 0, 100)
        if (targetUsd === undefined || persen === undefined) return gagal(res, 422, 'Target harus angka dolar, persentase 0–100')
        const akunId = o.jenis === 'ADMIN' && o.akunId && akunUnit.has(o.akunId) ? o.akunId : null
        const data = { targetUsd, persen, akunId }
        await prisma.performaOrang.upsert({ where: { studioId_tahun_bulan_userId_jenis: { studioId, tahun, bulan, userId: o.userId, jenis: o.jenis } }, update: data, create: { studioId, tahun, bulan, userId: o.userId, jenis: o.jenis, ...data } })
      }
    }
    return res.json({ success: true, message: 'Tersimpan' })
  } catch { return gagal(res, 500, 'Gagal menyimpan performa') }
}

// POST /api/circle/daily-sheet/performa/slip { studioId, bulan } — bonus & komisi bulan itu ditulis ke slip gaji DRAFT tiap orang
export const kirimKeSlip = async (req, res) => {
  try {
    const { studioId } = req.body
    if (!rentangBulan(req.body.bulan)) return gagal(res, 422, 'bulan (YYYY-MM) wajib diisi')
    if (!(await koordinatorUnit(req, res, studioId))) return
    const d = await hitungPerforma(studioId, req.body.bulan)
    const per = new Map()
    for (const x of [...d.admin, ...d.artis]) { const a = per.get(x.userId) ?? { nama: x.nama, bonus: 0, komisi: 0 }; a.bonus += x.bonus ?? 0; a.komisi += x.komisi ?? 0; per.set(x.userId, a) }
    const masuk = [], belumSlip = [], sudahFinal = []
    for (const [userId, v] of per) {
      const s = await prisma.penggajian.findFirst({ where: { userId, studioId, tahun: d.tahun, bulan: d.bulan } })
      if (!s) { if (v.bonus || v.komisi) belumSlip.push(v.nama); continue }
      if (s.status !== 'DRAFT') { if (v.bonus !== s.bonus || v.komisi !== s.komisi) sudahFinal.push(v.nama); continue }
      await prisma.penggajian.update({ where: { id: s.id }, data: { bonus: v.bonus, komisi: v.komisi } })
      const tunj = (await prisma.tunjanganPenggajian.aggregate({ where: { penggajianId: s.id }, _sum: { jumlah: true } }))._sum.jumlah ?? 0
      const baru = await prisma.penggajian.findUnique({ where: { id: s.id } })
      await prisma.penggajian.update({ where: { id: s.id }, data: { thp: hitungThp(baru, tunj) } })
      masuk.push(v.nama)
    }
    return res.json({ success: true, data: { masuk, belumSlip, sudahFinal } })
  } catch { return gagal(res, 500, 'Gagal mengirim ke slip gaji') }
}

// POST /api/circle/daily-sheet/lembur { studioId, userId, tanggal, catatan, durasiJam?, fee } — dicatat MENUNGGU, Koordinator menyetujui
// (lewat /lembur/:id/setujui yang sudah ada). Lembur = fee pekerjaan (aturan keras 11): fee usulan disimpan sebagai nilaiUsulan.
export const catatLembur = async (req, res) => {
  try {
    const { studioId, userId } = req.body
    const p = await akses(req, res, studioId, true); if (!p) return
    if (!(await anggotaStudio(studioId)).has(userId)) return gagal(res, 422, 'Pilih anggota unit ini')
    const tanggal = tanggalSah(req.body.tanggal); if (!tanggal) return gagal(res, 422, 'Tanggal harus diisi')
    const catatan = String(req.body.catatan ?? '').trim().slice(0, 300); if (!catatan) return gagal(res, 422, 'Tulis catatan pekerjaannya')
    const fee = angka(req.body.fee, 1e8); if (fee === undefined) return gagal(res, 422, 'Fee harus angka Rupiah 0 ke atas')
    const jam = req.body.durasiJam === '' || req.body.durasiJam == null ? 0 : angka(req.body.durasiJam, 24)
    if (jam === undefined) return gagal(res, 422, 'Durasi 0–24 jam')
    const waktu = new Date(`${tanggal}T12:00:00+07:00`)
    const l = await prisma.lemburKehadiran.create({ data: { userId, studioId, tanggalKerja: new Date(tanggal + 'T00:00:00.000Z'), sumber: 'MANUAL', mulai: waktu, selesai: waktu, menit: Math.round(jam * 60), catatan, status: 'MENUNGGU', nilaiUsulan: r0(fee), nilaiProyek: r0(fee) } })
    return res.status(201).json({ success: true, data: { id: l.id } })
  } catch { return gagal(res, 500, 'Gagal mencatat lembur') }
}

// GET /api/circle/daily-sheet/order-saya?studioId (Karsa, 30 Nov 2026): order Daily Sheet yang dikerjakan orang ini
// (Talent 1/2). Untuk semua anggota studio — TANPA nilai uang (Aturan Keras 2). Yang tampil: order yang belum Done,
// ditambah yang Done dalam 30 hari terakhir.
export const orderSaya = async (req, res) => {
  try {
    const { studioId } = req.query
    if (!studioId) return gagal(res, 422, 'studioId wajib diisi')
    if (!(await studioBolehDilihat(req, studioId))) return gagal(res, 403, 'Bukan studio dalam wewenangmu')
    const sebulan = new Date(Date.now() - 30 * 86400000)
    const order = await prisma.orderProduksi.findMany({
      where: { ...ORDER_KLIEN, studioId, status: { not: 'BATAL' }, assignments: { some: { userId: req.user.id } },
        OR: [{ progresSheet: { not: 'DONE' } }, { progresSheet: null, status: { not: 'SELESAI' } }, { tanggalSelesai: { gte: sebulan } }, { tanggalMasuk: { gte: sebulan } }] },
      select: { id: true, judul: true, klien: true, tanggalMasuk: true, tanggalSelesai: true, deadline: true, progresSheet: true, status: true,
        akun: { select: { namaAkun: true, platform: true } }, assignments: { select: { user: { select: { nama: true } } } } },
      orderBy: [{ deadline: 'asc' }, { tanggalMasuk: 'desc' }],
      take: 200,
    })
    const data = order.map(o => ({
      id: o.id, produk: o.judul, klien: o.klien, akun: o.akun ? `${o.akun.namaAkun} · ${o.akun.platform}` : null,
      tanggalMasuk: o.tanggalMasuk, deadline: o.deadline, progres: o.progresSheet ?? (o.status === 'SELESAI' ? 'DONE' : o.status === 'MASUK' ? 'WAITLIST' : 'WIP'),
      tim: o.assignments.map(a => a.user?.nama).filter(Boolean),
    }))
    return res.json({ success: true, data })
  } catch { return gagal(res, 500, 'Gagal memuat order') }
}

// POST /api/circle/ws/kartu/:id/daily-sheet (23 Des 2026) — card dari Form PH masuk Daily Sheet sebagai order PH LTK.
// Card yang sudah ada dipakai (tidak membuat card baru). Syarat: harga PH dan illustrator sudah diisi.
export const orderDariKartu = async (req, res) => {
  try {
    const k = await prisma.kartuKerja.findUnique({ where: { id: req.params.id } })
    if (!k) return gagal(res, 404, 'Card tidak ditemukan')
    const p = await akses(req, res, k.studioId, 'ph'); if (!p) return
    if (p.artDirector && !k.pelemparNama) return gagal(res, 403, 'Art Director hanya bisa memasukkan order PH ke Daily Sheet')
    if (k.orderId) return gagal(res, 409, 'Card ini sudah ada di Daily Sheet')
    if (!k.hargaPh) return gagal(res, 422, 'Isi harga PH dulu lewat Edit brief')
    const anggota = await anggotaStudio(k.studioId)
    if (!k.illustratorId || !anggota.has(k.illustratorId)) return gagal(res, 422, 'Pilih illustrator yang mengerjakan dulu (Dikerjakan oleh)')
    const sp = await studioPelempar(k.studioId, k.pelemparNama); if (sp.galat) return gagal(res, 422, sp.galat)
    const pilihAkun = await akunUntukOrder(k.studioId, 'INTERNAL'); if (pilihAkun.galat) return gagal(res, 422, pilihAkun.galat)
    const akun = pilihAkun.akun
    if (p.akunAdmin && !p.akunAdmin.includes(akun.id) && akun.namaAkun !== AKUN_OTOMATIS) return gagal(res, 403, 'Bukan akun yang kamu pegang')
    const kurs = KURS_BAWAAN, nilai = k.hargaPh, realUsd = r2(nilai / kurs)
    const progres = k.tahap === 'TODO' ? 'WAITLIST' : k.tahap === 'REVISI' ? 'REVISI' : k.tahap === 'DONE' ? 'DONE' : 'WIP'
    const { tahap, status } = await tahapProgres(k.studioId, progres)
    const waktu = new Date(), pelempar = sp.studio
    const produk = (k.jenis || 'Order PH').slice(0, 250), klien = (k.picNama || pelempar.nama).slice(0, 200)
    const order = await prisma.orderProduksi.create({ data: {
      studioId: k.studioId, akunId: akun.id, tipeKlien: pelempar.id ? 'INTERNAL_EKOSISTEM' : 'INTERNAL_JRU_LAIN', klienStudioId: pelempar.id ?? null, pelemparNama: pelempar.nama, klien, judul: produk, kategori: produk,
      nilaiDisepakati: nilai, nilaiKotor: nilai, nilaiBersih: hitungNilaiBersih(nilai, akun.feePersen),
      mataUang: 'IDR', kurs, nilaiUsd: realUsd,
      status, subStatus: tahap?.nama ?? null, tahapId: tahap?.id ?? null, progresSheet: progres,
      tanggalMasuk: waktu, tanggalSelesai: progres === 'DONE' ? waktu : null, deadline: k.deadline ?? null,
      statusBayar: 'BELUM_LUNAS', marketerId: anggota.has(req.user.id) ? req.user.id : null,
      assignments: { create: [k.illustratorId, ...(k.illustratorLain ?? [])].filter(u => anggota.has(u)).map(userId => ({ userId })) },
    } })
    await prisma.kartuKerja.update({ where: { id: k.id }, data: { orderId: order.id, perluDicek: false } })
    const nama = (await prisma.user.findUnique({ where: { id: req.user.id }, select: { nama: true } }))?.nama ?? null
    await prisma.kartuRiwayat.create({ data: { kartuId: k.id, teks: 'Dimasukkan ke Daily Sheet', olehNama: nama, olehId: req.user.id } })
    await catatAudit(order.id, req.user.id, 'BUAT', [{ field: 'daily-sheet', dari: null, ke: `${produk} · PH LTK dari ${pelempar.nama} · Rp ${nilai} (≈ USD ${realUsd}) · ${progres} · dari Form PH` }])
    return res.status(201).json({ success: true, data: { orderId: order.id } })
  } catch (e) { console.error('[ph-daily-sheet]', e?.message); return gagal(res, 500, 'Gagal memasukkan ke Daily Sheet') }
}

// ORDER PH DARI INVOICE MANUAL (26 Des 2026, keputusan Kepala Circle): baris invoice manual yang dicentang "Catat juga ke Daily Sheet"
// jadi order PH LTK (akun 'Order Internal'), tanpa card Workspace, progres DONE, belum lunas. Tanggal order dipilih admin supaya omset
// masuk ke bulan yang benar (omset dihitung dari tanggal order masuk dan hanya bila sudah dibayar).
export async function cekPelempar(studioId, nama) { return studioPelempar(studioId, nama) }
export async function buatOrderPhManual({ studioId, pelemparNama, judul, nilai, tanggal, userId }) {
  const sp = await studioPelempar(studioId, pelemparNama); if (sp.galat) return { galat: sp.galat }
  const pilihAkun = await akunUntukOrder(studioId, 'INTERNAL'); if (pilihAkun.galat) return { galat: pilihAkun.galat }
  const akun = pilihAkun.akun, kurs = KURS_BAWAAN, realUsd = r2(nilai / kurs)
  const { tahap, status } = await tahapProgres(studioId, 'DONE')
  const waktu = new Date(tanggal + 'T05:00:00.000Z') // ±12.00 WIB pada tanggal itu
  const anggota = await anggotaStudio(studioId)
  const produk = String(judul).slice(0, 250)
  const order = await prisma.orderProduksi.create({ data: {
    studioId, akunId: akun.id, tipeKlien: sp.studio.id ? 'INTERNAL_EKOSISTEM' : 'INTERNAL_JRU_LAIN', klienStudioId: sp.studio.id ?? null, pelemparNama: sp.studio.nama,
    klien: sp.studio.nama.slice(0, 200), judul: produk, kategori: produk,
    nilaiDisepakati: nilai, nilaiKotor: nilai, nilaiBersih: hitungNilaiBersih(nilai, akun.feePersen), mataUang: 'IDR', kurs, nilaiUsd: realUsd,
    status, subStatus: tahap?.nama ?? null, tahapId: tahap?.id ?? null, progresSheet: 'DONE',
    tanggalMasuk: waktu, tanggalSelesai: waktu, statusBayar: 'BELUM_LUNAS', marketerId: anggota.has(userId) ? userId : null,
  } })
  await catatAudit(order.id, userId, 'BUAT', [{ field: 'daily-sheet', dari: null, ke: `${produk} · PH LTK dari ${sp.studio.nama} · Rp ${nilai} · dari invoice manual` }])
  return { order, pelempar: sp.studio.nama }
}
