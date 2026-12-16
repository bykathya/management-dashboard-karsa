// ─────────────────────────────────────────────────────────────────────────
// EXECUTIVE SUMMARY satu circle, model slide 16:9 (16 Des 2026, permintaan Kepala Circle Karsa: isi seperti PDF
// "Karsa Circle Executive Summary Oktober 2026"). Urutan halaman:
//   Sampul (foto + nama circle) · Pembatas "Executive Summary" · Progres & Kondisi · Leader & Key Person ·
//   Omset & Kas per studio · Pembatas "Studio Report" · satu halaman per studio (niche, market, kas, ekuitas,
//   pengeluaran, grafik omset 4 bulan) · Financial Forecasting per studio (daftar pengeluaran) · Terima kasih.
// Angka per studio = angka Weekly Report studio itu (GET /api/reports/mingguan, disusun di PembuatExecutiveSummary):
// tidak ada rumus uang baru. Warna hijau tua + krem tetap (keputusan pemilik, tidak ikut tema laporan lain).
// Lebar teks ditulis tegas (piksel), karena flex:1 pada teks membuat react-pdf memotong kata.
// ─────────────────────────────────────────────────────────────────────────
import React from 'react'
import { Document, Page, View, Text, Image, Svg, Polygon, Rect } from '@react-pdf/renderer'
import { daftarkanFontPdf } from './fontPdf'
import { HURUF } from './pdf/primitif'

daftarkanFontPdf()

const HIJAU = '#1f7354', KREM = '#f6f5ea', HITAM = '#16201b', REDUP = '#5d6b63', GARIS = '#d7dccf', PUTIH = '#ffffff'
const W = 960, H = 540, PAD = 40
const fmt = new Intl.NumberFormat('id-ID')
const rp = (n) => (n == null ? '—' : `${n < 0 ? '−' : ''}Rp ${fmt.format(Math.abs(Math.round(n)))}`)
const usd = (n) => (n == null ? '—' : '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
const ringkasJuta = (n) => (n >= 1e9 ? `${String(Math.round(n / 1e8) / 10).replace('.', ',')}M` : `${Math.round(n / 1e6)}jt`)

// Ikon kecil di pojok (persegi dengan takik), sama dengan PDF asal.
function Ikon({ warna = HIJAU }) {
  return (
    <Svg width={14} height={11} viewBox="0 0 14 11">
      <Rect x="0" y="0" width="14" height="11" fill={warna} />
      <Rect x="9" y="3" width="5" height="5" fill={warna === HIJAU ? KREM : HIJAU} />
    </Svg>
  )
}
function Panah({ warna = HIJAU }) {
  return (
    <Svg width={26} height={9} viewBox="0 0 26 9">
      {[0, 9, 18].map(x => <Polygon key={x} points={`${x},0 ${x + 7},4.5 ${x},9`} fill={warna} />)}
    </Svg>
  )
}

function Kepala({ d, terang = false }) {
  const w = terang ? KREM : HIJAU
  return (
    <View style={{ position: 'absolute', top: 22, left: PAD, width: W - PAD * 2, height: 14 }}>
      <View style={{ position: 'absolute', left: 0, top: 1 }}><Ikon warna={terang ? KREM : HIJAU} /></View>
      {!terang && <Text style={{ position: 'absolute', left: 34, top: 0, fontSize: 10.5, color: w }}>Executive Summary</Text>}
      <Text style={{ position: 'absolute', right: 0, top: 1, fontSize: 7.5, fontWeight: 700, color: terang ? KREM : HITAM }}>{d.circle}</Text>
    </View>
  )
}
function Kaki({ d, no, terang = false, panah = false }) {
  const w = terang ? KREM : HITAM
  return (
    <View style={{ position: 'absolute', bottom: 20, left: PAD, width: W - PAD * 2, height: 12 }}>
      <Text style={{ position: 'absolute', left: 0, top: 0, fontSize: 7.5, letterSpacing: 2, color: w }}>{d.labelKaki}</Text>
      {panah ? <View style={{ position: 'absolute', right: 0, top: 1 }}><Panah warna={terang ? KREM : HIJAU} /></View>
        : no ? <Text style={{ position: 'absolute', right: 0, top: 0, fontSize: 7.5, color: w }}>{no}</Text> : null}
    </View>
  )
}
const Hal = ({ d, no, children, latar = KREM }) => (
  <Page size={[W, H]} style={{ width: W, height: H, backgroundColor: latar, fontFamily: HURUF.jakarta, color: HITAM, position: 'relative' }}>
    <Kepala d={d} terang={latar === HIJAU} />
    {children}
    <Kaki d={d} no={no} terang={latar === HIJAU} />
  </Page>
)
const Judul = ({ children, top = 62, left = 70, size = 36, width = 800 }) => (
  <Text style={{ position: 'absolute', top, left, width, fontFamily: HURUF.sora, fontSize: size, fontWeight: 700, color: HIJAU, letterSpacing: -0.6 }}>{children}</Text>
)

function Sampul({ d, foto }) {
  return (
    <Page size={[W, H]} style={{ width: W, height: H, backgroundColor: KREM, fontFamily: HURUF.jakarta, position: 'relative' }}>
      <View style={{ position: 'absolute', top: 22, left: PAD }}><Ikon /></View>
      <View style={{ position: 'absolute', top: 64, left: PAD, width: 620, height: 330, borderRadius: 18, borderWidth: 3, borderColor: HIJAU, backgroundColor: HIJAU, overflow: 'hidden' }}>
        {foto ? <Image src={foto} style={{ width: 614, height: 324, objectFit: 'cover' }} /> : null}
      </View>
      <Text style={{ position: 'absolute', top: 362, left: PAD + 12, width: 860, fontFamily: HURUF.sora, fontSize: 54, fontWeight: 700, color: HIJAU, letterSpacing: -1.5 }}>{String(d.circle).toUpperCase()}</Text>
      <Text style={{ position: 'absolute', top: 434, left: PAD + 16, fontSize: 17, color: HIJAU, letterSpacing: 0.5 }}>PROGRESS REPORT</Text>
      <Text style={{ position: 'absolute', top: 480, left: PAD, fontSize: 11, color: HIJAU, letterSpacing: 3.5 }}>{d.labelKaki}</Text>
      <View style={{ position: 'absolute', top: 483, right: PAD }}><Panah /></View>
    </Page>
  )
}

function Pembatas({ d, judul }) {
  return (
    <Page size={[W, H]} style={{ width: W, height: H, backgroundColor: HIJAU, fontFamily: HURUF.jakarta, position: 'relative' }}>
      <Kepala d={d} terang />
      <Text style={{ position: 'absolute', top: 236, left: 116, width: 760, fontFamily: HURUF.sora, fontSize: 44, fontWeight: 700, color: KREM, letterSpacing: -1 }}>{judul}</Text>
      <Kaki d={d} terang panah />
    </Page>
  )
}

function Progres({ d, no }) {
  const t = d.total
  const kotak = (left, top, label, isi, besar = true) => (
    <View key={label} style={{ position: 'absolute', left, top, width: 250 }}>
      <Text style={{ fontSize: 12, letterSpacing: 0.6 }}>{label}</Text>
      <Text style={{ marginTop: 12, fontFamily: besar ? HURUF.sora : HURUF.jakarta, fontSize: besar ? 17 : 17, fontWeight: 700, letterSpacing: besar ? -0.3 : 1 }}>{isi}</Text>
    </View>
  )
  return (
    <Hal d={d} no={no}>
      <Judul top={68} left={84}>{`Progres dan Kondisi - ${d.bulanPendek}`}</Judul>
      {kotak(90, 196, 'Total Kas Usaha', rp(t.kas))}
      {kotak(370, 196, 'Total Ekuitas Usaha', rp(t.ekuitas))}
      {kotak(650, 196, 'Total CPM', rp(t.cpm))}
      {kotak(90, 340, 'Total Studio', `${t.studio} Studio`, false)}
      {kotak(370, 340, 'Total Tim Member', `${t.anggota} Anggota`, false)}
    </Hal>
  )
}

function Tokoh({ d, tokoh, no }) {
  const per = tokoh.length > 4 ? Math.ceil(tokoh.length / 2) : Math.max(tokoh.length, 1)
  const jarak = 18, lebarArea = W - PAD * 2 - 40
  const sisi = Math.min(150, Math.floor((lebarArea - jarak * (per - 1)) / per))
  const dua = tokoh.length > 4
  const tinggiFoto = dua ? Math.min(sisi, 118) : sisi
  return (
    <Hal d={d} no={no}>
      <Judul top={64} left={60}>Leader &amp; Key Person</Judul>
      <View style={{ position: 'absolute', top: dua ? 132 : 150, left: 60, width: lebarArea, flexDirection: 'row', flexWrap: 'wrap' }}>
        {tokoh.map((t, i) => (
          <View key={i} style={{ width: sisi, marginRight: (i + 1) % per === 0 ? 0 : jarak, marginBottom: 16, alignItems: 'center' }}>
            <View style={{ width: sisi, height: tinggiFoto, backgroundColor: HIJAU, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
              {t.foto ? <Image src={t.foto} style={{ width: sisi, height: tinggiFoto, objectFit: 'cover' }} />
                : <Text style={{ color: KREM, fontFamily: HURUF.sora, fontSize: 30, fontWeight: 700 }}>{(t.nama || '?').trim().split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase()}</Text>}
            </View>
            <View style={{ marginTop: 10, width: sisi, borderWidth: 1.2, borderColor: HITAM, borderRadius: 10, paddingVertical: 3 }}>
              <Text style={{ width: sisi - 3, fontSize: 9.5, textAlign: 'center', letterSpacing: 0.4 }}>{t.nama}</Text>
            </View>
            <Text style={{ marginTop: 5, width: sisi, fontSize: 8, textAlign: 'center', letterSpacing: 0.4 }}>{t.peran}</Text>
          </View>
        ))}
      </View>
    </Hal>
  )
}

// Tabel bergaris tipis dengan kepala hijau; kolom = [{ label, lebar, rata }].
function Tabel({ left, top, kolom, baris, kaki = [], tinggi = 26 }) {
  const lebar = kolom.reduce((a, k) => a + k.lebar, 0)
  const sel = (isi, k, i, gaya) => (
    <View key={i} style={{ width: k.lebar, height: tinggi, justifyContent: 'center', borderRightWidth: i === kolom.length - 1 ? 0 : 0.8, borderRightColor: HITAM, paddingHorizontal: 6 }}>
      <Text style={[{ width: k.lebar - 12, fontSize: 8.5, textAlign: k.rata ?? 'center', letterSpacing: 0.5 }, gaya]}>{isi}</Text>
    </View>
  )
  return (
    <View style={{ position: 'absolute', left, top, width: lebar, borderWidth: 0.8, borderColor: HITAM }}>
      <View style={{ flexDirection: 'row', backgroundColor: HIJAU }}>{kolom.map((k, i) => sel(k.label, k, i, { color: KREM, fontWeight: 700 }))}</View>
      {baris.map((b, r) => (
        <View key={r} style={{ flexDirection: 'row', borderTopWidth: 0.8, borderTopColor: HITAM }}>{b.map((v, i) => sel(v, kolom[i], i))}</View>
      ))}
      {kaki.map((b, r) => (
        <View key={`k${r}`} style={{ flexDirection: 'row', borderTopWidth: 0.8, borderTopColor: HITAM }}>
          <View style={{ width: lebar - kolom.at(-1).lebar, height: tinggi, justifyContent: 'center', borderRightWidth: 0.8, borderRightColor: HITAM }}>
            <Text style={{ width: lebar - kolom.at(-1).lebar, fontSize: 8.5, fontWeight: 700, textAlign: 'center', letterSpacing: 0.5 }}>{b[0]}</Text>
          </View>
          <View style={{ width: kolom.at(-1).lebar, height: tinggi, justifyContent: 'center', paddingHorizontal: 6 }}>
            <Text style={{ width: kolom.at(-1).lebar - 12, fontSize: 8.5, fontWeight: 700, textAlign: 'center' }}>{b[1]}</Text>
          </View>
        </View>
      ))}
    </View>
  )
}

function OmsetKas({ d, no }) {
  const nama = (x) => String(x.nama).toUpperCase()
  const tinggi = d.studio.length > 6 ? 21 : 26
  return (
    <Hal d={d} no={no}>
      <Judul top={62} left={96}>{`Omset & Kas - ${d.bulanNama}`}</Judul>
      <Tabel left={60} top={128} tinggi={tinggi}
        kolom={[{ label: 'NO', lebar: 48 }, { label: 'STUDIO', lebar: 146 }, { label: 'OMSET', lebar: 136 }]}
        baris={d.studio.map((x, i) => [`${i + 1}.`, nama(x), usd(x.omsetUsd)])}
        kaki={[['TOTAL', usd(d.total.omsetUsd)], ['IDR', rp(d.total.omsetIdr)]]} />
      <Tabel left={414} top={128} tinggi={tinggi}
        kolom={[{ label: 'NO', lebar: 46 }, { label: 'STUDIO', lebar: 138 }, { label: 'KAS', lebar: 168 }]}
        baris={d.studio.map((x, i) => [`${i + 1}.`, nama(x), rp(x.ekuitas)])}
        kaki={[['TOTAL', rp(d.total.ekuitas)]]} />
      <Text style={{ position: 'absolute', left: 414, top: 128 + tinggi * (d.studio.length + 2) + 10, width: 352, fontSize: 7.5, color: REDUP }}>Kas = total ekuitas (kas tabungan + dana ditahan).</Text>
    </Hal>
  )
}

function KotakHijau({ left, top, width, height = 80, judul, sub, isi }) {
  return (
    <View style={{ position: 'absolute', left, top, width, height, backgroundColor: HIJAU, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ width: width - 16, fontSize: 9.5, color: KREM, textAlign: 'center', letterSpacing: 0.5 }}>{judul}</Text>
      {sub ? <Text style={{ width: width - 16, fontSize: 6.5, color: KREM, textAlign: 'center', marginTop: 1 }}>{sub}</Text> : null}
      <Text style={{ width: width - 16, fontSize: 14, fontWeight: 700, color: KREM, textAlign: 'center', marginTop: 6 }}>{isi}</Text>
    </View>
  )
}

// Grafik batang omset 4 bulan (rupiah).
function Grafik({ left, top, width, height, data }) {
  const maks = Math.max(1, ...data.map(x => x.idr ?? 0))
  const langkahKasar = maks / 4
  const pangkat = Math.pow(10, Math.floor(Math.log10(langkahKasar)))
  const langkah = [1, 2, 2.5, 5, 10].map(k => k * pangkat).find(k => k >= langkahKasar)
  const atas = Math.ceil(maks / langkah) * langkah
  const garis = Array.from({ length: Math.round(atas / langkah) + 1 }, (_, i) => i * langkah)
  const sumbu = 40, plotW = width - sumbu, plotH = height - 22
  const kolom = plotW / data.length, batang = Math.min(110, kolom * 0.88)
  return (
    <View style={{ position: 'absolute', left, top, width, height }}>
      {garis.map(g => {
        const y = plotH - (g / atas) * plotH
        return (
          <View key={g} style={{ position: 'absolute', left: 0, top: y - 5, width, height: 10 }}>
            <Text style={{ position: 'absolute', left: 0, top: 1, width: sumbu - 8, fontSize: 7, textAlign: 'right' }}>{g === 0 ? '0' : ringkasJuta(g)}</Text>
            <View style={{ position: 'absolute', left: sumbu, top: 5, width: plotW, height: 0.6, backgroundColor: GARIS }} />
          </View>
        )
      })}
      {data.map((x, i) => {
        const h = Math.max(1, ((x.idr ?? 0) / atas) * plotH)
        const kiri = sumbu + kolom * i + (kolom - batang) / 2
        return (
          <View key={i}>
            <Text style={{ position: 'absolute', left: kiri - 10, top: plotH - h - 12, width: batang + 20, fontSize: 6.5, textAlign: 'center' }}>{x.idr ? rp(x.idr).toUpperCase() : '—'}</Text>
            <View style={{ position: 'absolute', left: kiri, top: plotH - h, width: batang, height: h, backgroundColor: HIJAU }} />
            <Text style={{ position: 'absolute', left: kiri, top: plotH + 6, width: batang, fontSize: 8, textAlign: 'center' }}>{x.label}</Text>
          </View>
        )
      })}
    </View>
  )
}

function Studio({ d, x, no }) {
  const label = (top, teks) => <Text style={{ position: 'absolute', left: 48, top, width: 230, fontSize: 11.5, color: HIJAU }}>{teks}</Text>
  const isi = (top, teks) => <Text style={{ position: 'absolute', left: 50, top, width: 230, fontSize: 11.5, fontWeight: 700, color: HIJAU }}>{teks || '—'}</Text>
  return (
    <Hal d={d} no={no}>
      <Text style={{ position: 'absolute', left: 44, top: 56, width: 280, fontFamily: HURUF.sora, fontSize: x.nama.length > 12 ? 26 : 32, fontWeight: 700, color: HIJAU, letterSpacing: -0.8 }}>{x.nama}</Text>
      {label(150, 'Niche')}
      {isi(174, x.niche)}
      {label(244, 'Market')}
      {isi(268, x.market)}
      <KotakHijau left={38} top={360} width={214} height={86} judul={`PENGELUARAN ${d.bulanNama.toUpperCase()}`} isi={rp(x.pengeluaran)} />
      <KotakHijau left={330} top={56} width={206} height={88} judul="TOTAL KAS TABUNGAN" isi={rp(x.kas)} />
      <KotakHijau left={550} top={56} width={206} height={88} judul="TOTAL EKUITAS" sub="(Kas + Dana Ditahan)" isi={rp(x.ekuitas)} />
      <Text style={{ position: 'absolute', left: 330, top: 162, width: 400, fontSize: 7.5, color: REDUP }}>Omset 4 bulan terakhir</Text>
      <Grafik left={290} top={190} width={600} height={300} data={x.riwayat} />
    </Hal>
  )
}

const BARIS_FF = 26
function Forecasting({ d, x, potong, ke, dari, no }) {
  const tinggi = 15.5, kolNo = 22, kolNama = 210, kolJml = 130, lebar = kolNo + kolNama + kolJml
  const sel = (isi, w, rata, tebal) => (
    <View style={{ width: w, height: tinggi, justifyContent: 'center', paddingHorizontal: 4, borderRightWidth: 0.5, borderRightColor: GARIS }}>
      <Text style={{ width: w - 8, fontSize: 6.8, textAlign: rata, fontWeight: tebal ? 700 : 400 }}>{isi}</Text>
    </View>
  )
  const terakhir = ke === dari
  return (
    <Hal d={d} no={no}>
      <Text style={{ position: 'absolute', left: 44, top: 140, width: 260, fontFamily: HURUF.sora, fontSize: x.nama.length > 12 ? 26 : 32, fontWeight: 700, color: HIJAU, letterSpacing: -0.8 }}>{x.nama}</Text>
      <Text style={{ position: 'absolute', left: 44, top: 236, width: 260, fontFamily: HURUF.sora, fontSize: 32, fontWeight: 700, color: HIJAU, letterSpacing: -0.8, lineHeight: 1.12 }}>{'Financial\nForecasting'}</Text>
      {dari > 1 ? <Text style={{ position: 'absolute', left: 46, top: 330, width: 240, fontSize: 9, color: REDUP }}>{`Halaman ${ke} dari ${dari}`}</Text> : null}
      <View style={{ position: 'absolute', left: 330, top: 46, width: lebar, borderWidth: 0.5, borderColor: GARIS, backgroundColor: PUTIH }}>
        <View style={{ height: 14, backgroundColor: HIJAU, justifyContent: 'center' }}><Text style={{ width: lebar, fontSize: 6.8, fontWeight: 700, color: KREM, textAlign: 'center', letterSpacing: 0.5 }}>PENGELUARAN</Text></View>
        {potong.map((b, i) => (
          <View key={i} style={{ flexDirection: 'row', borderTopWidth: 0.5, borderTopColor: GARIS }}>
            {sel(String(b.no), kolNo, 'center')}{sel(b.label, kolNama, 'left')}{sel(rp(b.jumlah), kolJml, 'right')}
          </View>
        ))}
        {terakhir && (
          <View style={{ flexDirection: 'row', borderTopWidth: 0.5, borderTopColor: GARIS }}>
            {sel('', kolNo, 'center')}{sel('TOTAL', kolNama, 'center', true)}{sel(rp(x.pengeluaran), kolJml, 'right', true)}
          </View>
        )}
      </View>
      {!x.ff.length && <Text style={{ position: 'absolute', left: 340, top: 80, width: 340, fontSize: 9, color: REDUP }}>Belum ada pengeluaran yang dicatat bulan ini.</Text>}
    </Hal>
  )
}

function Penutup({ d, pesan }) {
  return (
    <Page size={[W, H]} style={{ width: W, height: H, backgroundColor: HIJAU, fontFamily: HURUF.jakarta, position: 'relative' }}>
      <Kepala d={d} terang />
      <Text style={{ position: 'absolute', top: 206, left: 96, width: 760, fontFamily: HURUF.sora, fontSize: 52, fontWeight: 700, color: KREM, letterSpacing: -1.5 }}>TERIMA KASIH</Text>
      {pesan ? <Text style={{ position: 'absolute', top: 290, left: 98, width: 700, fontSize: 17, color: KREM, lineHeight: 1.4 }}>{pesan}</Text> : null}
      <Kaki d={d} terang panah />
    </Page>
  )
}

export const HALAMAN_EXSUM = [
  { id: 'progres', label: 'Progres & Kondisi' },
  { id: 'tokoh', label: 'Leader & Key Person' },
  { id: 'omsetKas', label: 'Omset & Kas' },
  { id: 'studio', label: 'Studio Report (per studio)' },
  { id: 'ff', label: 'Financial Forecasting (per studio)' },
]

export default function ExecutiveSummaryPDF({ data: d, tokoh = [], foto = null, pesan = '', halaman = {} }) {
  const aktif = (id) => halaman[id] !== false
  const ffPotong = d.studio.map(x => {
    const baris = x.ff.map((b, i) => ({ ...b, no: i + 1 }))
    const isi = []; for (let i = 0; i < baris.length; i += BARIS_FF) isi.push(baris.slice(i, i + BARIS_FF))
    return { x, isi: isi.length ? isi : [[]] }
  })
  let no = 2
  return (
    <Document title={`Executive Summary ${d.circle} ${d.labelBulan}`}>
      <Sampul d={d} foto={foto} />
      <Pembatas d={d} judul="EXECUTIVE SUMMARY" />
      {aktif('progres') && <Progres d={d} no={++no} />}
      {aktif('tokoh') && tokoh.length > 0 && <Tokoh d={d} tokoh={tokoh} no={++no} />}
      {aktif('omsetKas') && <OmsetKas d={d} no={++no} />}
      {(aktif('studio') || aktif('ff')) && d.studio.length > 0 && (() => { ++no; return <Pembatas d={d} judul="Studio Report" /> })()}
      {aktif('studio') && d.studio.map(x => <Studio key={x.id} d={d} x={x} no={++no} />)}
      {aktif('ff') && ffPotong.flatMap(({ x, isi }) => isi.map((p, i) => <Forecasting key={`${x.id}-${i}`} d={d} x={x} potong={p} ke={i + 1} dari={isi.length} no={++no} />))}
      <Penutup d={d} pesan={pesan} />
    </Document>
  )
}
