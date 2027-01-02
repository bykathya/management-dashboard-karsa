// EXECUTIVE SUMMARY BULANAN (Karsa Circle, tahap 7, 26 Nov 2026): data untuk PDF ringkasan circle yang dikirim tiap awal bulan.
// Semua angka DITURUNKAN dari data yang sudah ada (aturan "tidak menebak"):
//   pemasukan = order (OrderProduksi) tanggal masuk bulan itu · pengeluaran & kas akhir = buku besar web unit (hitung) ·
//   anggota = peran aktif di studio · Dana Tengah = centang setoran + saldo & pemakaian yang dicatat.
// Studio yang dibuka = wilayah keuangan peran (utils/lingkup.js); studio kolaborasi tidak ikut (STUDIO_DIHITUNG).
import prisma from '../prisma.js'
import { lingkupKeuangan } from '../utils/lingkup.js'
import { STUDIO_DIHITUNG } from '../utils/kolaborasi.js'
import { ORDER_KLIEN } from '../utils/produksi.js'
import { kotorUsd } from '../utils/uang.js'
import { hitung } from './circleBuku.js'
import { DANA_TENGAH_PER_BULAN } from '../config/ecosystem.js'
import { fotoDariTautan } from '../utils/fotoTautan.js'

const gagal = (res, kode, pesan) => res.status(kode).json({ success: false, message: pesan })
const bulanSah = (b) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(b ?? ''))
const wibAwal = (s) => new Date(s + 'T00:00:00+07:00')
const geser = (bulan, n) => { const [t, b] = bulan.split('-').map(Number); const x = t * 12 + (b - 1) + n; return `${Math.floor(x / 12)}-${String((x % 12) + 1).padStart(2, '0')}` }
const rentang = (bulan) => ({ gte: wibAwal(`${bulan}-01`), lt: wibAwal(`${geser(bulan, 1)}-01`) })
const r2 = (n) => Math.round(n * 100) / 100
const NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const PERAN_TOKOH = ['KEPALA_CIRCLE', 'KOORDINATOR', 'PENDAMPING']

async function pemasukan(studioIds, bulan) {
  const o = await prisma.orderProduksi.findMany({ where: { ...ORDER_KLIEN, studioId: { in: studioIds }, status: { not: 'BATAL' }, tanggalMasuk: rentang(bulan) }, select: { studioId: true, nilaiKotor: true, mataUang: true, kurs: true } })
  const per = new Map()
  for (const x of o) { const e = per.get(x.studioId) ?? { rp: 0, usd: 0, order: 0 }; e.rp += x.nilaiKotor ?? 0; e.usd += kotorUsd(x); e.order += 1; per.set(x.studioId, e) }
  return per
}

// GET /api/reports/executive-summary?bulan=YYYY-MM
export const getExecutiveSummary = async (req, res) => {
  try {
    const { bulan } = req.query
    if (!bulanSah(bulan)) return gagal(res, 422, 'bulan harus YYYY-MM')
    const lingkup = await lingkupKeuangan(req.userRoles)
    const studios = await prisma.studio.findMany({
      where: { ...STUDIO_DIHITUNG, ...(lingkup.semua ? {} : { id: { in: [...lingkup.studioIds] } }) },
      select: { id: true, nama: true, circleId: true, circle: { select: { nama: true } } }, orderBy: { nama: 'asc' },
    })
    if (!studios.length) return gagal(res, 403, 'Tidak ada studio dalam wewenangmu')
    const ids = studios.map(s => s.id)
    const bulanLalu = geser(bulan, -1)
    const enam = Array.from({ length: 6 }, (_, i) => geser(bulan, i - 5))
    const [ini, lalu, tren, peran, setor, saldo, pakai] = await Promise.all([
      pemasukan(ids, bulan), pemasukan(ids, bulanLalu),
      Promise.all(enam.map(async b => { const m = await pemasukan(ids, b); let rp = 0, usd = 0; for (const v of m.values()) { rp += v.rp; usd += v.usd } return { bulan: b, label: NAMA_BULAN[Number(b.slice(5)) - 1].slice(0, 3), rp: Math.round(rp), usd: r2(usd) } })),
      prisma.userRole.findMany({ where: { OR: [{ studioId: { in: ids } }, { circleId: { in: [...new Set(studios.map(s => s.circleId).filter(Boolean))] }, roleType: 'KEPALA_CIRCLE' }], roleType: { not: 'DIGNITY' }, user: { statusAktif: true } }, select: { roleType: true, studioId: true, user: { select: { id: true, nama: true, posisi: true } } } }),
      prisma.danaTengahSetor.findMany({ where: { bulan, studioId: { in: ids } }, select: { studioId: true } }),
      prisma.danaTengahSaldo.findFirst({ where: { tanggal: { lt: new Date(`${geser(bulan, 1)}-01T00:00:00Z`) } }, orderBy: [{ tanggal: 'desc' }, { createdAt: 'desc' }] }),
      prisma.danaTengahPakai.findMany({ where: { tanggal: { gte: new Date(`${bulan}-01T00:00:00Z`), lt: new Date(`${geser(bulan, 1)}-01T00:00:00Z`) } }, orderBy: { tanggal: 'asc' } }),
    ])
    const sudahSetor = new Set(setor.map(s => s.studioId))
    const baris = []
    for (const s of studios) {
      const h = await hitung(s.id, bulan)
      const a = ini.get(s.id) ?? { rp: 0, usd: 0, order: 0 }, b = lalu.get(s.id) ?? { rp: 0, usd: 0, order: 0 }
      const anggota = new Set(peran.filter(p => p.studioId === s.id).map(p => p.user.id))
      const koor = peran.filter(p => p.studioId === s.id && p.roleType === 'KOORDINATOR').map(p => p.user.nama)
      const keluarAda = h.baris.some(x => x.arus === 'EXPENSE')
      baris.push({
        studioId: s.id, nama: s.nama.trim(), koordinator: koor, anggota: anggota.size,
        pemasukanRp: Math.round(a.rp), pemasukanUsd: r2(a.usd), order: a.order,
        pemasukanLaluRp: Math.round(b.rp), perubahanPersen: b.rp > 0 ? Math.round(((a.rp - b.rp) / b.rp) * 1000) / 10 : null,
        pengeluaranRp: keluarAda ? Math.round(h.keluar) : null, labaRp: keluarAda ? Math.round(a.rp - h.keluar) : null,
        kasAkhirRp: h.kasAkhir != null ? Math.round(h.kasAkhir) : null, arusKasDiisi: keluarAda || h.kasAwal != null,
        danaTengah: sudahSetor.has(s.id), statusBuku: h.ditutup ? 'DITUTUP' : 'BERJALAN',
      })
    }
    const jml = (k) => baris.reduce((t, x) => t + (x[k] ?? 0), 0)
    const tokoh = new Map()
    for (const p of peran.filter(p => PERAN_TOKOH.includes(p.roleType))) {
      const e = tokoh.get(p.user.id) ?? { nama: p.user.nama, posisi: p.user.posisi, peran: new Set(), studio: new Set() }
      e.peran.add(p.roleType); if (p.studioId) e.studio.add(studios.find(s => s.id === p.studioId)?.nama.trim()); tokoh.set(p.user.id, e)
    }
    return res.json({ success: true, data: {
      bulan, labelBulan: `${NAMA_BULAN[Number(bulan.slice(5)) - 1]} ${bulan.slice(0, 4)}`, labelBulanLalu: NAMA_BULAN[Number(bulanLalu.slice(5)) - 1],
      circle: [...new Set(studios.map(s => s.circle?.nama).filter(Boolean))].join(', ') || null,
      studio: baris,
      total: { pemasukanRp: jml('pemasukanRp'), pemasukanUsd: r2(jml('pemasukanUsd')), pemasukanLaluRp: jml('pemasukanLaluRp'), order: jml('order'), anggota: new Set(peran.filter(p => p.studioId).map(p => p.user.id)).size,
        pengeluaranRp: jml('pengeluaranRp'), kasAkhirRp: jml('kasAkhirRp'), studioBelumArusKas: baris.filter(x => !x.arusKasDiisi).map(x => x.nama) },
      tren,
      danaTengah: { nominal: DANA_TENGAH_PER_BULAN, sudah: baris.filter(x => x.danaTengah).length, studio: baris.length,
        saldo: saldo ? { tanggal: saldo.tanggal.toISOString().slice(0, 10), jumlah: saldo.jumlah } : null,
        pakai: pakai.map(p => ({ tanggal: p.tanggal.toISOString().slice(0, 10), keperluan: p.keperluan, jumlah: p.jumlah, oleh: p.olehNama })) },
      tokohBawaan: [...tokoh.values()].map(t => ({ nama: t.nama, peran: t.peran.has('KEPALA_CIRCLE') ? 'Kepala Circle' : t.peran.has('KOORDINATOR') ? 'Koordinator' : 'Secondline', studio: [...t.studio].filter(Boolean).join(', ') }))
        .sort((a, b) => ['Kepala Circle', 'Koordinator', 'Secondline'].indexOf(a.peran) - ['Kepala Circle', 'Koordinator', 'Secondline'].indexOf(b.peran)),
    } })
  } catch {
    return gagal(res, 500, 'Gagal menyiapkan Executive Summary')
  }
}

// ─────────────────────────────────────────────────────────────────────────
// LEADER & KEY PERSON untuk Executive Summary model slide (16 Des 2026, permintaan Kepala Circle Karsa: isi seperti PDF
// Executive Summary Oktober). GET /api/reports/executive-summary/tokoh?studioIds=a,b
// Kepala Circle studio-studio itu = "Mentor", Secondline = "Pilar Pendamping", Koordinator = "Koordinator".
// Foto: foto akun (data URI) bila ada, bila tidak foto profil web kerja (tautan, diambil server). Hanya studio yang
// boleh dibuatkan Weekly Report oleh pemakai (bolehLaporanUnit) yang dibaca.
// ─────────────────────────────────────────────────────────────────────────
const fotoAman = (f) => (typeof f === 'string' && f.length <= 400_000 && /^data:image\/(jpeg|png|webp);base64,/.test(f) ? f : null)
const LABEL_TOKOH = { KEPALA_CIRCLE: 'Mentor', PENDAMPING: 'Pilar Pendamping', KOORDINATOR: 'Koordinator' }
const URUT_TOKOH = { KEPALA_CIRCLE: 0, PENDAMPING: 1, KOORDINATOR: 2 }

export const getTokohExsum = async (req, res) => {
  try {
    const ids = String(req.query.studioIds ?? '').split(',').map(x => x.trim()).filter(x => /^[A-Za-z0-9_-]{1,64}$/.test(x)).slice(0, 30)
    if (!ids.length) return gagal(res, 422, 'Pilih studio dulu')
    const { bolehLaporanUnit } = await import('./laporanMingguan.js')
    const studios = (await prisma.studio.findMany({ where: { id: { in: ids }, statusAktif: true },
      select: { id: true, nama: true, circleId: true, rumahUsahaId: true, indukId: true } })).filter(s => bolehLaporanUnit(req.userRoles ?? [], s))
    if (!studios.length) return gagal(res, 403, 'Tidak ada studio dalam wewenangmu')
    const circleIds = [...new Set(studios.map(s => s.circleId).filter(Boolean))]
    const peran = await prisma.userRole.findMany({
      where: { user: { statusAktif: true }, OR: [
        { roleType: { in: ['KOORDINATOR', 'PENDAMPING'] }, studioId: { in: studios.map(s => s.id) } },
        ...(circleIds.length ? [{ roleType: 'KEPALA_CIRCLE', circleId: { in: circleIds } }] : []),
      ] },
      select: { roleType: true, studioId: true, user: { select: { id: true, nama: true, fotoUrl: true } } },
    })
    const per = new Map()
    for (const p of peran) {
      const e = per.get(p.user.id) ?? { userId: p.user.id, nama: p.user.nama, urut: 9, roleType: null, studio: new Set(), fotoAkun: fotoAman(p.user.fotoUrl) }
      if (URUT_TOKOH[p.roleType] < e.urut) { e.urut = URUT_TOKOH[p.roleType]; e.roleType = p.roleType }
      if (p.studioId) e.studio.add(studios.find(s => s.id === p.studioId)?.nama?.trim())
      per.set(p.user.id, e)
    }
    const tanpaFoto = [...per.values()].filter(e => !e.fotoAkun).map(e => e.userId)
    const profil = tanpaFoto.length ? await prisma.profilAnggota.findMany({ where: { userId: { in: tanpaFoto }, fotoUrl: { not: null } }, select: { userId: true, fotoUrl: true } }) : []
    const fotoProfil = new Map()
    await Promise.all(profil.map(async p => { const d = await fotoDariTautan(p.fotoUrl); if (d) fotoProfil.set(p.userId, d) }))
    let anggaran = 3_000_000
    const tokoh = [...per.values()].sort((a, b) => a.urut - b.urut || a.nama.localeCompare(b.nama, 'id')).map(e => {
      let foto = e.fotoAkun ?? fotoProfil.get(e.userId) ?? null
      if (foto && foto.length > anggaran) foto = null
      else if (foto) anggaran -= foto.length
      return { userId: e.userId, nama: e.nama, peran: LABEL_TOKOH[e.roleType] ?? 'Pengurus', studio: [...e.studio].filter(Boolean).join(', '), foto }
    })
    // Weekly Report Circle (16 Des 2026): Koordinator & Secondline per studio, untuk kolom Koordinator dan Tim Kerja.
    const perStudio = {}
    for (const p of peran.filter(x => x.studioId)) {
      const d = perStudio[p.studioId] ?? (perStudio[p.studioId] = { koordinator: [], secondline: [] })
      ;(p.roleType === 'KOORDINATOR' ? d.koordinator : d.secondline).push({ userId: p.user.id, nama: p.user.nama })
    }
    return res.json({ success: true, data: { tokoh, perStudio } })
  } catch (e) {
    console.error('[laporanExsum] tokoh gagal:', e?.message)
    return gagal(res, 500, 'Gagal memuat Leader & Key Person')
  }
}

// Dana PE & Dana Pengembangan untuk halaman "Progres dan Kondisi" (2 Jan 2027). Rumus SAMA dengan Executive Summary
// ekosistem (laporanProgres.js): Dana PE = Data Ekosistem bulan itu (belum diisi → data terakhir sebelumnya);
// Dana Pengembangan = ekuitas laporan terakhir tiap unit dana (s.d. akhir bulan) × kurs pool. Dana ekosistem → hanya
// wilayah keuangan seluruh ekosistem; peran lain menerima null (tampil "—").
export const getDanaExsum = async (req, res) => {
  try {
    const bulan = String(req.query.bulan ?? '')
    if (!bulanSah(bulan)) return gagal(res, 422, 'Bulan tidak sah')
    const lingkup = await lingkupKeuangan(req.userRoles ?? [])
    if (!lingkup.semua) return res.json({ success: true, data: { danaPE: null, danaPengembangan: null, danaPEDari: null, terbatas: true } })
    const [t, b] = bulan.split('-').map(Number)
    const akhirBulan = new Date(rentang(bulan).lt.getTime() - 1)
    const [dataBulan, dpUnits, dpPool] = await Promise.all([
      prisma.monthlyEcosystemData.findFirst({
        where: { OR: [{ tahun: { lt: t } }, { tahun: t, bulan: { lte: b } }] },
        orderBy: [{ tahun: 'desc' }, { bulan: 'desc' }], select: { danaPE: true, bulan: true, tahun: true },
      }),
      prisma.danaPengembanganUnit.findMany({
        select: { modalAwalUsd: true, laporan: { where: { periodeAwal: { lte: akhirBulan } }, orderBy: { periodeAwal: 'desc' }, take: 1, select: { equityUsd: true } } },
      }),
      prisma.danaPengembanganPool.findFirst({ select: { kurs: true, totalPoolUsd: true } }),
    ])
    // 2 Jan 2027: seluruh dana = nilai terkini semua unit + sisa Dana Awal yang belum dialokasikan ke unit
    const dpUsd = dpUnits.reduce((a, u) => a + (u.laporan[0]?.equityUsd ?? u.modalAwalUsd), 0)
      + Math.max(0, (dpPool?.totalPoolUsd ?? 0) - dpUnits.reduce((a, u) => a + u.modalAwalUsd, 0))
    return res.json({ success: true, data: {
      danaPE: Math.round(dataBulan?.danaPE ?? 0),
      danaPengembangan: Math.round(dpUsd * (dpPool?.kurs ?? 17000)),
      danaPEDari: dataBulan && !(dataBulan.bulan === b && dataBulan.tahun === t) ? { bulan: dataBulan.bulan, tahun: dataBulan.tahun } : null,
    } })
  } catch (err) {
    console.error('getDanaExsum:', err)
    return gagal(res, 500, 'Gagal memuat dana')
  }
}
