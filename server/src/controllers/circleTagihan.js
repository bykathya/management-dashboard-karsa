import prisma from '../prisma.js'
import { akses as aksesLtk, aksesPhStudio } from './circleLtk.js'
import * as T from '../utils/tagihan.js'
import { kelolaStudio } from '../utils/roles.js'
import { peranKerja, saringAkun } from './circle.js'
import { sinkronBayar } from './circleOrder.js'
import { muatPosisiTagih } from '../utils/posisiTagihDb.js'
import { randomBytes } from 'crypto'
import { buatOrderPhManual, cekPelempar } from './circleDailySheet.js'

// TAGIHAN KOMUNITAS web circle (21 Okt 2026) — adaptasi OGS CommunityInvoice, sisi staf. Gabung beberapa order SATU klien → satu tagihan.
// DRAFT → DITAGIH → LUNAS (lunas = status bayar order ikut LUNAS). Nilai tagihan = nilaiKotor order (Rp). Tanpa portal pihak luar.
// Tagihan menggabungkan nilai order beberapa orang → HANYA Koordinator ke atas unit itu (marketer talent tidak melihat uang orang lain, 21 Okt 2026).
const gagal = (res, kode, pesan) => res.status(kode).json({ success: false, message: pesan })
async function akses(req, res, studioId) {
  const p = await aksesLtk(req, res, studioId); if (!p) return null
  if (!p.manajer) { gagal(res, 403, 'Tagihan hanya untuk Koordinator ke atas unit ini'); return null }
  return p
}
const wrap = (isi) => async (req, res) => { try { return await isi(req, res) } catch (e) { if (e?.code === 'P2002') return gagal(res, 409, 'Data duplikat, coba lagi'); return gagal(res, 500, 'Terjadi kesalahan, coba lagi') } }
const r2 = (n) => Math.round(n * 100) / 100
const tglOk = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '') && !isNaN(new Date(s))

async function orderSudahDitagih(studioId, kecualiTagihanId = null) {
  const baris = await prisma.tagihanKomunitasItem.findMany({ where: { tagihan: { studioId, status: { not: 'BATAL' }, ...(kecualiTagihanId ? { id: { not: kecualiTagihanId } } : {}) } }, select: { orderId: true } })
  return new Set(baris.map(b => b.orderId))
}
// Admin per akun jualan (12 Nov 2026): order yang bisa ditagih hanya dari akunnya; tagihan hanya terlihat bila SEMUA ordernya dari akunnya.
async function semuaDalamAkun(t, p) {
  if (!p?.akunAdmin) return true
  const o = await prisma.orderProduksi.findMany({ where: { id: { in: t.item.map(i => i.orderId) } }, select: { akunId: true } })
  return o.every(x => p.akunAdmin.includes(x.akunId))
}
async function orderLayak(studioId, klien, kecualiTagihanId = null, p = null) {
  const [orders, sudah] = await Promise.all([prisma.orderProduksi.findMany({ where: { studioId, klien: { equals: klien.trim(), mode: 'insensitive' }, status: { not: 'BATAL' }, ...saringAkun(p) }, orderBy: { tanggalMasuk: 'asc' } }), orderSudahDitagih(studioId, kecualiTagihanId)])
  return orders.filter(o => T.layak(o, klien, sudah))
}
const rapi = (t, namaOrder = new Map()) => ({ id: t.id, nomor: t.nomor, studioId: t.studioId, klien: t.klien, status: t.status, labelStatus: T.STATUS[t.status], total: t.total, catatan: t.catatan, tautanBukti: t.tautanBukti, ditagihPada: t.ditagihPada, lunasPada: t.lunasPada, createdAt: t.createdAt, item: (t.item ?? []).sort((a, b) => a.urutan - b.urutan).map(i => ({ id: i.id, orderId: i.orderId, judul: `${namaOrder.get(i.orderId) ?? '—'}${i.keterangan ? ` — ${i.keterangan}` : ''}`, keterangan: i.keterangan ?? null, jumlah: i.jumlah })) })
async function muat(req, res) {
  const t = await prisma.tagihanKomunitas.findUnique({ where: { id: req.params.id }, include: { item: true } })
  if (!t) { gagal(res, 404, 'Tagihan tidak ditemukan'); return null }
  const p = await akses(req, res, t.studioId); if (!p) return null
  if (!(await semuaDalamAkun(t, p))) { gagal(res, 403, 'Tagihan ini memuat order di luar akun jualanmu'); return null }
  t._p = p
  return t
}
async function dengan(t) { const o = await prisma.orderProduksi.findMany({ where: { id: { in: t.item.map(i => i.orderId) } }, select: { id: true, judul: true } }); return rapi(t, new Map(o.map(x => [x.id, x.judul]))) }
async function nomorBaru() {
  const tahun = new Date(Date.now() + 7 * 3600000).getUTCFullYear()
  const last = await prisma.tagihanKomunitas.findFirst({ where: { nomor: { startsWith: `INV-${tahun}-` } }, orderBy: { nomor: 'desc' }, select: { nomor: true } })
  return T.nomorBerikut(tahun, last?.nomor)
}

export const getDaftar = wrap(async (req, res) => {
  const { studioId, status } = req.query
  const p = await akses(req, res, studioId); if (!p) return
  if (p.akunAdmin) { // admin per akun: saring di sini (tagihan bisa memuat beberapa order)
    const semua = await prisma.tagihanKomunitas.findMany({ where: { studioId }, include: { item: true }, orderBy: { createdAt: 'desc' }, take: 500 })
    const milik = []; for (const t of semua) if (await semuaDalamAkun(t, p)) milik.push(t)
    const ringkasan = {}; for (const t of milik) { const e = ringkasan[t.status] ?? { jumlah: 0, total: 0 }; e.jumlah++; e.total = r2(e.total + t.total); ringkasan[t.status] = e }
    return res.json({ success: true, data: { tagihan: milik.filter(t => !(status && T.STATUS[status]) || t.status === status).slice(0, 200).map(t => rapi(t)), ringkasan } })
  }
  const daftar = await prisma.tagihanKomunitas.findMany({ where: { studioId, ...(status && T.STATUS[status] ? { status } : {}) }, include: { item: true }, orderBy: { createdAt: 'desc' }, take: 200 })
  const hit = await prisma.tagihanKomunitas.groupBy({ by: ['status'], where: { studioId }, _count: true, _sum: { total: true } })
  return res.json({ success: true, data: { tagihan: daftar.map(t => rapi(t)), ringkasan: Object.fromEntries(hit.map(h => [h.status, { jumlah: h._count, total: r2(h._sum.total ?? 0) }])) } })
})
// Klien yang punya order layak ditagih (untuk pilihan di formulir)
export const getKlien = wrap(async (req, res) => {
  const { studioId } = req.query
  const p = await akses(req, res, studioId); if (!p) return
  const [orders, sudah] = await Promise.all([prisma.orderProduksi.findMany({ where: { studioId, status: { not: 'BATAL' }, statusBayar: { not: 'LUNAS' }, nilaiKotor: { gt: 0 }, ...saringAkun(p) }, select: { id: true, klien: true, nilaiKotor: true } }), orderSudahDitagih(studioId)])
  const m = new Map(); for (const o of orders) { if (sudah.has(o.id)) continue; const k = o.klien.trim(); const e = m.get(k.toLowerCase()) ?? { klien: k, order: 0, total: 0 }; e.order++; e.total = r2(e.total + o.nilaiKotor); m.set(k.toLowerCase(), e) }
  return res.json({ success: true, data: [...m.values()].sort((a, b) => b.total - a.total) })
})
export const getLayak = wrap(async (req, res) => {
  const { studioId, klien, tagihanId } = req.query
  const p = await akses(req, res, studioId); if (!p) return
  if (!klien?.trim()) return gagal(res, 422, 'klien wajib diisi')
  const o = await orderLayak(studioId, klien, tagihanId || null, p)
  return res.json({ success: true, data: o.map(x => ({ id: x.id, judul: x.judul, nilaiKotor: x.nilaiKotor, statusBayar: x.statusBayar, tanggalMasuk: x.tanggalMasuk })) })
})
async function susunItem(studioId, klien, orderIds, kecualiTagihanId, p = null) {
  if (!Array.isArray(orderIds) || !orderIds.length) return { galat: 'Pilih minimal satu order.' }
  if (new Set(orderIds).size !== orderIds.length) return { galat: 'Ada order yang dipilih dua kali.' }
  const layak = await orderLayak(studioId, klien, kecualiTagihanId, p)
  const peta = new Map(layak.map(o => [o.id, o]))
  const tak = orderIds.filter(id => !peta.has(id))
  if (tak.length) return { galat: `${tak.length} order tidak layak ditagih (klien berbeda, sudah lunas/batal, atau sudah ada di tagihan lain).` }
  return { item: orderIds.map((id, i) => ({ orderId: id, jumlah: peta.get(id).nilaiKotor, urutan: i })) }
}
export const buat = wrap(async (req, res) => {
  const { studioId, klien, orderIds, catatan } = req.body ?? {}
  const p = await akses(req, res, studioId); if (!p) return
  if (!String(klien ?? '').trim()) return gagal(res, 422, 'Klien wajib diisi')
  const s = await susunItem(studioId, klien, orderIds, null, p); if (s.galat) return gagal(res, 422, s.galat)
  for (let i = 0; i < 3; i++) {
    try {
      const t = await prisma.tagihanKomunitas.create({ data: { nomor: await nomorBaru(), studioId, klien: String(klien).trim(), total: T.hitungTotal(s.item), catatan: catatan ? String(catatan).slice(0, 1000) : null, dibuatOlehId: req.user.id, item: { create: s.item } } })
      return res.status(201).json({ success: true, data: { id: t.id, nomor: t.nomor } })
    } catch (e) { if (e?.code !== 'P2002' || i === 2) throw e }
  }
})
// Penerbit invoice (9 Nov 2026): nama studio/PH + induknya + rekening & catatan kaki yang diisi koordinator (PengaturanInvoice).
async function penerbit(studioId) {
  const [s, p] = await Promise.all([
    prisma.studio.findUnique({ where: { id: studioId }, select: { nama: true, circle: { select: { nama: true } }, rumahUsaha: { select: { nama: true } } } }),
    prisma.pengaturanInvoice.findUnique({ where: { studioId } }),
  ])
  return { nama: (p?.namaPenerbit || s?.nama || '').trim(), induk: s?.circle?.nama ?? s?.rumahUsaha?.nama ?? null, rekening: p?.rekening ?? null, catatanKaki: p?.catatanKaki ?? null,
    alamat: p?.alamat ?? null, namaBank: p?.namaBank ?? null, nomorRekening: p?.nomorRekening ?? null, atasNama: p?.atasNama ?? null }
}
export const getDetail = wrap(async (req, res) => { const t = await muat(req, res); if (!t) return; return res.json({ success: true, data: { ...(await dengan(t)), penerbit: await penerbit(t.studioId) } }) })
export const getPengaturanInvoice = wrap(async (req, res) => {
  const { studioId } = req.query
  const p = await aksesPhStudio(req, res, studioId); if (!p) return
  const x = await prisma.pengaturanInvoice.findUnique({ where: { studioId } })
  const pengelola = await kelolaStudio(peranKerja(req), studioId)
  // 27 Des 2026 (keputusan Kepala Circle): Art Director juga boleh mengisi info transfer invoice PH
  const bolehUbah = pengelola || ((p.manajer || p.artDirector) && !p.lihatSaja)
  // Rekening Ekosistem (StudioRekening) untuk mengisi invoice — keputusan user 9 Nov 2026: boleh, asal aman. HANYA dikirim ke pengelola unit itu
  // (Koordinator/Secondline ke atas via kelolaStudio), hanya di endpoint ini; talent, marketer, Admin Market, pemilik & unit lain tidak menerimanya.
  const rekeningInternal = pengelola
    ? (await prisma.studioRekening.findMany({ where: { studioId }, orderBy: { createdAt: 'asc' }, select: { namaBank: true, nomorRekening: true, atasNama: true } })).map(r => ({ namaBank: r.namaBank, nomorRekening: r.nomorRekening, atasNama: r.atasNama }))
    : []
  // Siapa yang boleh mengisi (hanya nama): supaya yang tidak punya wewenang tahu harus meminta ke siapa (laporan tim 10 Nov 2026)
  const yangBoleh = bolehUbah ? [] : (await prisma.userRole.findMany({ where: { studioId, roleType: { in: ['KOORDINATOR', 'PENDAMPING'] }, user: { statusAktif: true } }, select: { user: { select: { nama: true } } } })).map(r => r.user.nama)
  return res.json({ success: true, data: { namaPenerbit: x?.namaPenerbit ?? '', rekening: x?.rekening ?? '', catatanKaki: x?.catatanKaki ?? '', alamat: x?.alamat ?? '', namaBank: x?.namaBank ?? '', nomorRekening: x?.nomorRekening ?? '', atasNama: x?.atasNama ?? '', bisaUbah: bolehUbah, yangBoleh: [...new Set(yangBoleh)], rekeningInternal, contoh: await penerbit(studioId) } })
})
// Hanya pengelola unit (Koordinator = CEO unit); Admin Market & pemilik tidak mengubah data penerima uang
export const simpanPengaturanInvoice = wrap(async (req, res) => {
  const { studioId } = req.query
  const p = await aksesPhStudio(req, res, studioId); if (!p) return
  // 26 Des 2026 (keputusan Kepala Circle): admin produksi unit yang mengurus invoice PH (Admin Market unit itu) juga boleh mengisi nama & rekening
  // di invoice. Rekening internal (StudioRekening) tetap hanya untuk pengelola unit.
  if (!((await kelolaStudio(peranKerja(req), studioId)) || ((p.manajer || p.artDirector) && !p.lihatSaja))) return gagal(res, 403, 'Hanya Koordinator atau admin unit yang bisa mengubah data penerbit invoice')
  const t = (v, maks) => { const s = String(v ?? '').trim(); return s ? s.slice(0, maks) : null }
  // Hanya field yang dikirim yang diubah (form Invoice PH mengirim info transfer saja)
  const data = { diubahOleh: req.user.id }
  for (const [k, n] of [['namaPenerbit', 120], ['rekening', 500], ['catatanKaki', 500], ['alamat', 500], ['namaBank', 60], ['nomorRekening', 40], ['atasNama', 120]]) if (req.body?.[k] !== undefined) data[k] = t(req.body[k], n)
  await prisma.pengaturanInvoice.upsert({ where: { studioId }, update: data, create: { studioId, ...data } })
  return res.json({ success: true, message: 'Penerbit invoice disimpan' })
})
export const ubah = wrap(async (req, res) => {
  const t = await muat(req, res); if (!t) return
  if (!T.bisaDiubah(t)) return gagal(res, 409, 'Hanya tagihan Draft yang bisa diubah')
  const b = req.body ?? {}, data = {}
  if (b.catatan !== undefined) data.catatan = b.catatan ? String(b.catatan).slice(0, 1000) : null
  if (b.orderIds !== undefined) {
    const s = await susunItem(t.studioId, t.klien, b.orderIds, t.id, t._p); if (s.galat) return gagal(res, 422, s.galat)
    data.total = T.hitungTotal(s.item)
    await prisma.$transaction([prisma.tagihanKomunitasItem.deleteMany({ where: { tagihanId: t.id } }), prisma.tagihanKomunitasItem.createMany({ data: s.item.map(i => ({ ...i, tagihanId: t.id })) }), prisma.tagihanKomunitas.update({ where: { id: t.id }, data })])
  } else await prisma.tagihanKomunitas.update({ where: { id: t.id }, data })
  return res.json({ success: true, message: 'Tagihan diperbarui' })
})
const pindah = (ke, siapkan) => wrap(async (req, res) => {
  const t = await muat(req, res); if (!t) return
  if (!T.bolehPindah(t.status, ke)) return gagal(res, 409, `Tagihan ${T.STATUS[t.status]} tidak bisa dipindah ke ${T.STATUS[ke]}`)
  const x = siapkan ? await siapkan(t, req) : {}
  if (x?.galat) return gagal(res, x.kode ?? 422, x.galat)
  await prisma.$transaction(async (tx) => {
    await tx.tagihanKomunitas.update({ where: { id: t.id }, data: { status: ke, ...(x?.data ?? {}) } })
    if (x?.sesudah) await x.sesudah(tx)
  })
  if (x?.setelah) await x.setelah()
  return res.json({ success: true, message: `Status: ${T.STATUS[ke]}` })
})
export const tagih = pindah('DITAGIH', (t) => (t.item.length ? { data: { ditagihPada: new Date() } } : { galat: 'Tagihan harus memiliki minimal satu order.' }))
export const kembaliDraft = pindah('DRAFT', () => ({ data: { ditagihPada: null } }))
export const batalkan = pindah('BATAL', (t) => (['DRAFT', 'DITAGIH'].includes(t.status) ? { data: { ditagihPada: t.ditagihPada } } : { galat: 'Tagihan yang sudah lunas tidak bisa dibatalkan.', kode: 409 }))
export const aktifkanLagi = pindah('DRAFT', async (t) => {
  const s = await susunItem(t.studioId, t.klien, t.item.map(i => i.orderId), t.id, t._p)
  return s.galat ? { galat: 'Sebagian order sudah tidak layak ditagih: ' + s.galat, kode: 409 } : {}
})
// Lunas (12 Nov 2026, masukan tim): pembayaran invoice DICATAT SEBAGAI CICILAN order (TerminBayarOrder, dibayar, tagihanId) → status bayar order
// dihitung ulang dari cicilan (sinkronBayar) — invoice DP membuat order berstatus DP, bukan dipaksa Lunas. Cicilan = uang diterima studio (setelah
// potongan platform), jadi jumlah invoice (harga ke klien) dikonversi dengan rasio nilai bersih/kotor. Invoice nilai penuh (tagihan gabungan lama)
// mencatat sisa yang belum diterima.
export const lunas = pindah('LUNAS', async (t, req) => {
  const b = req.body ?? {}
  if (b.tanggal && !tglOk(b.tanggal)) return { galat: 'tanggal harus YYYY-MM-DD' }
  if (b.tautanBukti && !/^https?:\/\//i.test(b.tautanBukti)) return { galat: 'Tautan bukti harus diawali http:// atau https://' }
  const waktu = b.tanggal ? new Date(b.tanggal + 'T00:00:00.000Z') : new Date(new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10) + 'T00:00:00.000Z')
  const orders = await prisma.orderProduksi.findMany({ where: { id: { in: t.item.map(i => i.orderId) } }, select: { id: true, nilaiKotor: true, nilaiBersih: true, terminBayar: { select: { jumlah: true, dibayarPada: true } } } })
  const peta = new Map(orders.map(o => [o.id, o]))
  const termin = []
  for (const i of t.item) {
    const o = peta.get(i.orderId); if (!o) continue
    const diterima = o.terminBayar.filter(x => x.dibayarPada).reduce((a, x) => a + x.jumlah, 0)
    const jumlah = i.keterangan ? r2(o.nilaiKotor > 0 ? i.jumlah * (o.nilaiBersih / o.nilaiKotor) : i.jumlah) : r2(Math.max(0, o.nilaiBersih - diterima))
    if (jumlah > 0) termin.push({ orderId: o.id, label: (i.keterangan ?? 'Pelunasan').slice(0, 60), jumlah, dibayarPada: waktu, tagihanId: t.id, catatan: `Invoice ${t.nomor}`, urutan: o.terminBayar.length })
  }
  return {
    data: { lunasPada: waktu, tautanBukti: b.tautanBukti || null },
    sesudah: (tx) => termin.length ? tx.terminBayarOrder.createMany({ data: termin }) : null,
    setelah: async () => { for (const id of new Set(termin.map(x => x.orderId))) await sinkronBayar(id) },
  }
})

// ── Invoice per order (12 Nov 2026, masukan tim): dari detail order, Invoice DP / Pelunasan langsung terbit (DITAGIH) & siap cetak —
// tanpa menyusun tagihan manual. Total semua invoice aktif satu order tidak boleh melebihi harga yang disepakati.
async function orderUntukInvoice(req, res) {
  const o = await prisma.orderProduksi.findUnique({ where: { id: req.params.id }, select: { id: true, studioId: true, akunId: true, klien: true, judul: true, status: true, nilaiKotor: true, nilaiDisepakati: true } })
  if (!o) { gagal(res, 404, 'Order tidak ditemukan'); return null }
  const p = await akses(req, res, o.studioId); if (!p) return null
  if (p.akunAdmin && !p.akunAdmin.includes(o.akunId)) { gagal(res, 403, 'Order ini di luar akun jualanmu'); return null }
  return o
}
async function invoiceOrder(orderId) {
  const item = await prisma.tagihanKomunitasItem.findMany({ where: { orderId, tagihan: { status: { not: 'BATAL' } } }, include: { tagihan: { select: { id: true, nomor: true, status: true, ditagihPada: true, lunasPada: true } } }, orderBy: { tagihan: { createdAt: 'asc' } } })
  return item.map(i => ({ id: i.tagihan.id, nomor: i.tagihan.nomor, status: i.tagihan.status, labelStatus: T.STATUS[i.tagihan.status], keterangan: i.keterangan ?? 'Nilai penuh', jumlah: i.jumlah, ditagihPada: i.tagihan.ditagihPada, lunasPada: i.tagihan.lunasPada }))
}
export const getInvoiceOrder = wrap(async (req, res) => {
  const o = await orderUntukInvoice(req, res); if (!o) return
  const [daftar, pos] = await Promise.all([invoiceOrder(o.id), muatPosisiTagih([o.id]).then(m => m.get(o.id))])
  return res.json({ success: true, data: { invoice: daftar, harga: pos.harga, sudahDitagih: pos.dalamTagihan, dibayarTanpaInvoice: pos.dibayarLangsung, belumDitagih: pos.belumDitagih } })
})
export const buatInvoiceOrder = wrap(async (req, res) => {
  const o = await orderUntukInvoice(req, res); if (!o) return
  if (o.status === 'BATAL') return gagal(res, 409, 'Order dibatalkan')
  const jenis = req.body?.jenis
  if (!['DP', 'CICILAN', 'PELUNASAN', 'LAIN'].includes(jenis)) return gagal(res, 422, 'jenis harus DP, CICILAN, PELUNASAN, atau LAIN')
  // Sisa = rumus bersama posisiTagih: harga − invoice aktif − cicilan yang sudah diterima tanpa invoice (mis. DP dicatat langsung)
  const pos = (await muatPosisiTagih([o.id])).get(o.id), harga = pos.harga, sisa = pos.belumDitagih
  if (!(harga > 0)) return gagal(res, 422, 'Harga order belum diisi')
  if (sisa <= 0.5) return gagal(res, 409, 'Seluruh harga order sudah ditagih atau sudah dibayar')
  const jumlah = r2(jenis === 'PELUNASAN' && req.body?.jumlah == null ? sisa : Number(req.body?.jumlah))
  if (!(jumlah > 0)) return gagal(res, 422, 'Jumlah invoice harus lebih dari 0')
  if (jumlah > sisa + 0.5) return gagal(res, 422, `Melebihi sisa yang belum ditagih (Rp ${Math.round(sisa).toLocaleString('id-ID')})`)
  // Cicilan bernomor otomatis (12 Nov 2026, masukan tim): Cicilan 1, 2, … dari invoice cicilan order ini yang sudah ada
  const nCicilan = jenis === 'CICILAN' ? (await invoiceOrder(o.id)).filter(x => /^Cicilan/i.test(x.keterangan)).length + 1 : 0
  const keterangan = jenis === 'DP' ? 'DP' : jenis === 'PELUNASAN' ? 'Pelunasan' : jenis === 'CICILAN' ? `Cicilan ${nCicilan}` : String(req.body?.keterangan ?? '').trim().slice(0, 60)
  if (!keterangan) return gagal(res, 422, 'Isi keterangan invoice')
  for (let i = 0; i < 3; i++) {
    try {
      const t = await prisma.tagihanKomunitas.create({ data: { nomor: await nomorBaru(), studioId: o.studioId, klien: o.klien, status: 'DITAGIH', ditagihPada: new Date(), total: jumlah, catatan: req.body?.catatan ? String(req.body.catatan).slice(0, 1000) : null, dibuatOlehId: req.user.id, item: { create: [{ orderId: o.id, jumlah, keterangan, urutan: 0 }] } } })
      return res.status(201).json({ success: true, data: { id: t.id, nomor: t.nomor }, message: `Invoice ${t.nomor} (${keterangan}) terbit` })
    } catch (e) { if (e?.code !== 'P2002' || i === 2) throw e }
  }
})

// INVOICE PH PER STUDIO PELEMPAR (26 Des 2026, keputusan Kepala Circle): satu invoice menggabungkan semua order PH yang card-nya sudah Done
// dan belum ditagih, untuk satu studio pelempar (berapa pun bulannya). 26 Des 2026: order yang belum Done juga boleh ditagih (dipilih manual). Order yang sudah masuk tagihan (belum batal) tidak ikut lagi.
// Admin unit (Admin Market) boleh, termasuk yang dibatasi per akun jualan: order PH selalu tercatat di akun 'Order Internal'.
const MULAI_PH_BULANAN = new Date('2026-11-30T17:00:00Z') // 1 Des 2026 WIB
async function orderPhSiap(studioId, sampai = null) {
  const [orders, sudah] = await Promise.all([
    // Invoice PH bulanan (27 Des 2026): order PH di Daily Sheet biasanya langsung bertanda Lunas, jadi untuk tampilan per bulan yang dipakai
    // "belum ditagih", bukan status bayar. Order sebelum Desember 2026 (sebelum fitur ini) yang sudah Lunas tidak ikut terbawa.
    prisma.orderProduksi.findMany({ where: { studioId, pelemparNama: { not: null }, status: { not: 'BATAL' }, nilaiKotor: { gt: 0 },
      ...(sampai ? { tanggalMasuk: { lt: sampai }, OR: [{ statusBayar: { not: 'LUNAS' } }, { tanggalMasuk: { gte: MULAI_PH_BULANAN } }] } : { statusBayar: { not: 'LUNAS' } }) },
      select: { id: true, judul: true, klien: true, pelemparNama: true, nilaiKotor: true, tanggalSelesai: true, tanggalMasuk: true, progresSheet: true, status: true, kartuKerja: { select: { judul: true, selesaiPada: true, tahap: true } } }, orderBy: { tanggalMasuk: 'asc' } }),
    orderSudahDitagih(studioId),
  ])
  return orders.filter(o => !sudah.has(o.id))
}
async function aksesPh(req, res, studioId) {
  const p = await aksesPhStudio(req, res, studioId); if (!p) return null
  if (p.lihatSaja) { gagal(res, 403, 'Mode lihat saja tidak bisa membuat invoice'); return null }
  return p
}
// GET /api/circle/tagihan/ph?studioId — daftar per studio pelempar + invoice PH terakhir
export const daftarPh = wrap(async (req, res) => {
  const { studioId } = req.query
  if (!(await aksesPh(req, res, studioId))) return
  // 27 Des 2026: ?bulan=YYYY-MM → order PH yang masuk sampai akhir bulan itu (WIB) dan belum ditagih; yang belum ditagih dari bulan lalu ikut terbawa
  const bulan = /^\d{4}-\d{2}$/.test(String(req.query.bulan ?? '')) ? req.query.bulan : null
  const sampai = bulan ? (() => { const [y, m] = bulan.split('-').map(Number); return new Date(Date.UTC(y, m, 1) - 7 * 3600000) })() : null
  const awal = bulan ? (() => { const [y, m] = bulan.split('-').map(Number); return new Date(Date.UTC(y, m - 1, 1) - 7 * 3600000) })() : null
  const siap = await orderPhSiap(studioId, sampai)
  const grup = new Map()
  for (const o of siap) {
    const g = grup.get(o.pelemparNama) ?? { pelempar: o.pelemparNama, order: [], total: 0 }
    const progres = o.progresSheet ?? (o.status === 'SELESAI' ? 'DONE' : o.status === 'MASUK' ? 'WAITLIST' : 'WIP')
    g.order.push({ id: o.id, judul: o.kartuKerja?.judul ?? `${o.klien} - ${o.judul}`, nilai: o.nilaiKotor, selesai: o.kartuKerja?.selesaiPada ?? o.tanggalSelesai, tahap: o.kartuKerja?.tahap ?? null, tanggalMasuk: o.tanggalMasuk, progres, bulanLalu: !!(awal && o.tanggalMasuk < awal) })
    g.total += o.nilaiKotor; grup.set(o.pelemparNama, g)
  }
  // Invoice PH lama dicari dari ORDER-nya (bukan nama klien): invoice yang dibuat dari card dulu memakai nama PIC sebagai klien
  const phOrder = await prisma.orderProduksi.findMany({ where: { studioId, pelemparNama: { not: null } }, select: { id: true, pelemparNama: true } })
  const pelemparDari = new Map(phOrder.map(o => [o.id, o.pelemparNama]))
  const lalu = await prisma.tagihanKomunitas.findMany({ where: { studioId, status: { not: 'BATAL' }, item: { some: { OR: [{ orderId: { in: phOrder.map(o => o.id) } }, { orderId: { startsWith: MANUAL } }] } } }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, nomor: true, klien: true, total: true, status: true, ditagihPada: true, createdAt: true, item: { select: { orderId: true } } } })
  return res.json({ success: true, data: { grup: [...grup.values()].sort((a, b) => a.pelempar.localeCompare(b.pelempar, 'id')), invoice: lalu.map(t => ({ id: t.id, nomor: t.nomor, klien: pelemparDari.get(t.item[0]?.orderId) ?? t.klien, total: t.total, status: t.status, tanggal: t.ditagihPada ?? t.createdAt, jumlahOrder: t.item.length })) } })
})
// POST /api/circle/tagihan/ph { studioId, pelempar, orderIds } — buat satu invoice untuk studio pelempar itu
export const buatPh = wrap(async (req, res) => {
  const { studioId, pelempar, orderIds } = req.body ?? {}
  if (!(await aksesPh(req, res, studioId))) return
  if (!String(pelempar ?? '').trim()) return gagal(res, 422, 'Pilih studio pelempar')
  if (!Array.isArray(orderIds) || !orderIds.length) return gagal(res, 422, 'Pilih minimal satu order')
  if (new Set(orderIds).size !== orderIds.length) return gagal(res, 422, 'Ada order yang dipilih dua kali')
  const peta = new Map((await orderPhSiap(studioId, new Date(Date.now() + 400 * 86400000))).filter(o => o.pelemparNama === pelempar).map(o => [o.id, o])) // aturan sama dengan daftar bulanan
  const tak = orderIds.filter(id => !peta.has(id))
  if (tak.length) return gagal(res, 422, `${tak.length} order tidak bisa ditagih (sudah ditagih, sudah lunas, atau bukan dari studio ini). Muat ulang halaman.`)
  if (orderIds.some(id => (peta.get(id).progresSheet ?? (peta.get(id).status === 'MASUK' ? 'WAITLIST' : '')) === 'WAITLIST')) return gagal(res, 422, 'Order Waitlist belum bisa ditagih')
  const item = orderIds.map((id, i) => ({ orderId: id, jumlah: peta.get(id).nilaiKotor, urutan: i }))
  let t = null
  for (let i = 0; i < 3 && !t; i++) {
    try { t = await prisma.tagihanKomunitas.create({ data: { nomor: await nomorBaru(), studioId, klien: pelempar, total: T.hitungTotal(item), status: 'DITAGIH', ditagihPada: new Date(), dibuatOlehId: req.user.id, item: { create: item } }, include: { item: true } }) } catch (e) { if (e?.code !== 'P2002' || i === 2) throw e }
  }
  return res.status(201).json({ success: true, data: { ...(await denganPh(t)), penerbit: await penerbit(studioId) } })
})
// GET /api/circle/tagihan/ph/:id — buka lagi invoice PH (untuk cetak ulang)
export const detailPh = wrap(async (req, res) => {
  const t = await prisma.tagihanKomunitas.findUnique({ where: { id: req.params.id }, include: { item: true } })
  if (!t) return gagal(res, 404, 'Invoice tidak ditemukan')
  if (!(await aksesPh(req, res, t.studioId))) return
  const o = await prisma.orderProduksi.findMany({ where: { id: { in: t.item.map(i => i.orderId) } }, select: { pelemparNama: true } })
  const manual = t.item.filter(i => i.orderId.startsWith(MANUAL)).length
  if (o.length + manual !== t.item.length || o.some(x => !x.pelemparNama)) return gagal(res, 403, 'Ini bukan invoice PH')
  return res.json({ success: true, data: { ...(await denganPh(t)), penerbit: await penerbit(t.studioId) } })
})
// Judul baris invoice = judul card (lebih jelas untuk studio pelempar daripada kategori order)
async function denganPh(t) {
  const d = await dengan(t)
  const kartu = new Map((await prisma.kartuKerja.findMany({ where: { orderId: { in: t.item.map(i => i.orderId) } }, select: { orderId: true, judul: true } })).map(k => [k.orderId, k.judul]))
  const oo = await prisma.orderProduksi.findMany({ where: { id: { in: t.item.map(i => i.orderId) } }, select: { id: true, tanggalMasuk: true, klien: true, judul: true } })
  const masuk = new Map(oo.map(o => [o.id, o.tanggalMasuk]))
  // Tanpa card: deskripsi = "klien - pekerjaan" (seperti contoh invoice PH dari Kepala Circle)
  for (const o of oo) if (!kartu.has(o.id)) kartu.set(o.id, `${o.klien} - ${o.judul}`)
  // "Kepada" di invoice PH = studio pelempar
  const pel = (await prisma.orderProduksi.findFirst({ where: { id: { in: t.item.map(i => i.orderId) }, pelemparNama: { not: null } }, select: { pelemparNama: true } }))?.pelemparNama
  return { ...d, klien: pel ?? d.klien, item: d.item.map(x => ({ ...x, tanggalMasuk: masuk.get(x.orderId) ?? null, judul: x.orderId.startsWith(MANUAL) ? (x.keterangan ?? '—') : (kartu.get(x.orderId) ?? x.judul) })) }
}

// INVOICE PH MANUAL (26 Des 2026): admin menulis sendiri tujuan, baris pekerjaan & harga. Tanpa centang = dokumen saja (baris disimpan
// dengan kode MANUAL-…, tidak menyentuh Daily Sheet/omset). Dengan centang "Catat juga ke Daily Sheet" = tiap baris jadi order PH LTK
// pada tanggal order yang dipilih.
const MANUAL = 'MANUAL-'
export const buatPhManual = wrap(async (req, res) => {
  const { studioId, kepada, baris, catatan, catat, tanggal } = req.body ?? {}
  if (!(await aksesPh(req, res, studioId))) return
  const ke = String(kepada ?? '').trim().replace(/\s+/g, ' ').slice(0, 120)
  if (!ke) return gagal(res, 422, 'Isi nama studio tujuan')
  if (!Array.isArray(baris) || !baris.length || baris.length > 30) return gagal(res, 422, 'Isi 1 sampai 30 baris pekerjaan')
  const isi = []
  for (const b of baris) {
    const p = String(b?.pekerjaan ?? '').trim().slice(0, 200), h = Number(String(b?.harga ?? '').replace(/[^\d]/g, ''))
    if (!p || !Number.isSafeInteger(h) || h <= 0 || h > 2_000_000_000) return gagal(res, 422, 'Setiap baris perlu nama pekerjaan dan harga')
    isi.push({ p, h })
  }
  const cat = String(catatan ?? '').trim().slice(0, 500) || null
  let tujuan = ke, item
  if (catat) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(tanggal ?? '')) || Number.isNaN(Date.parse(tanggal))) return gagal(res, 422, 'Pilih tanggal order untuk Daily Sheet')
    const cek = await cekPelempar(studioId, ke); if (cek.galat) return gagal(res, 422, cek.galat)
    item = []
    for (const [i, x] of isi.entries()) {
      const r = await buatOrderPhManual({ studioId, pelemparNama: ke, judul: x.p, nilai: x.h, tanggal, userId: req.user.id })
      if (r.galat) return gagal(res, 422, r.galat)
      tujuan = r.pelempar
      item.push({ orderId: r.order.id, jumlah: x.h, urutan: i })
    }
  } else {
    item = isi.map((x, i) => ({ orderId: MANUAL + randomBytes(9).toString('hex'), keterangan: x.p, jumlah: x.h, urutan: i }))
  }
  let t = null
  for (let i = 0; i < 3 && !t; i++) {
    try { t = await prisma.tagihanKomunitas.create({ data: { nomor: await nomorBaru(), studioId, klien: tujuan, total: T.hitungTotal(item), catatan: cat, status: 'DITAGIH', ditagihPada: new Date(), dibuatOlehId: req.user.id, item: { create: item } }, include: { item: true } }) } catch (e) { if (e?.code !== 'P2002' || i === 2) throw e }
  }
  return res.status(201).json({ success: true, data: { ...(await denganPh(t)), penerbit: await penerbit(studioId) } })
})
