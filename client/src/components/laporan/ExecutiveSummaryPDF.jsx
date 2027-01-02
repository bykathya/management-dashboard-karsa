// ─────────────────────────────────────────────────────────────────────────
// EXECUTIVE SUMMARY satu circle, slide 16:9 (16 Des 2026, permintaan Kepala Circle Karsa: isi seperti PDF
// "Karsa Circle Executive Summary Oktober 2026", tampilan sama dengan template Weekly Report, untuk dikirim ke mentor).
// Memakai komponen & tema laporan yang sama (pdf/primitif, pdf/komponen, pdf/tema, pdf/latar):
//   Sampul → Progres & Kondisi → Leader & Key Person → Omset & Kas → per studio: Studio Report (niche, market, kas,
//   ekuitas, pengeluaran, grafik omset 6 bulan) + Financial Forecasting (rincian pengeluaran) → Terima Kasih.
// Angka per studio = angka Weekly Report studio itu (GET /api/reports/mingguan, disusun di PembuatExecutiveSummary).
// Tidak ada rumus uang baru.
// ─────────────────────────────────────────────────────────────────────────
import React from 'react'
import { Document, View } from '@react-pdf/renderer'
import { daftarkanFontPdf } from './fontPdf'
import { W, T, Stiker, Stabilo, Ikon, HalamanIsi, JudulHalaman, Kicker, rp, usd, useTema, useMetrik } from './pdf/primitif'
import { TemaPdf, rakitTema } from './pdf/tema'
import { Sampul, Penutup } from './pdf/latar'
import { KartuAngka, TabelPeringkat, GrafikOmset, Chip, KartuTokoh, KolomRincian, BilahPorsi, warnaKelompok, rincianMuat } from './pdf/komponen'
import { ukuranPas } from './pdf/metrikHuruf'
import { EKOSISTEM, EKOSISTEM_NAMA_PANJANG } from '../../config/ekosistem'

daftarkanFontPdf()

const ISI_W = W - 88
const NAMA_BULAN_SINGKAT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const ISI_H = 540 - 64 - 48

// ── Progres & Kondisi ────────────────────────────────────────────────────
function HalamanProgres({ d, bersama }) {
  const t = d.total
  // 2 Jan 2027: + Dana Pengembangan & Dana PE → 4 kartu per baris
  const kolW = (ISI_W - 3 * 16) / 4
  const dpDari = t.danaPEDari ? ` · data ${NAMA_BULAN_SINGKAT[t.danaPEDari.bulan - 1]} ${t.danaPEDari.tahun}` : ''
  return (
    <HalamanIsi bagian="Executive Summary" {...bersama}>
      <JudulHalaman judul="Progres dan Kondisi" sorot={d.bulanPendek} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <KartuAngka e="🏦" label="Total Kas Usaha" nilai={rp(t.kas)} sub="Saldo rekening semua studio" lebar={kolW} tinggi={140} besar={22} />
        <KartuAngka e="💰" label="Total Ekuitas Usaha" nilai={rp(t.ekuitas)} sub="Kas + dana ditahan" lebar={kolW} tinggi={140} besar={22} sorot />
        <KartuAngka e="🌱" label="Dana Pengembangan" nilai={rp(t.danaPengembangan)} sub="Nilai terkini seluruh unit dana" lebar={kolW} tinggi={140} besar={22} />
        <KartuAngka e="💼" label="Dana PE" nilai={rp(t.danaPE)} sub={`Dana Private Equity${dpDari}`} lebar={kolW} tinggi={140} besar={22} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 24 }}>
        <KartuAngka ke={0} e="🧾" label="Total CPM" nilai={rp(t.cpm)} sub="Biaya bulanan semua studio" lebar={kolW} tinggi={124} besar={22} />
        <KartuAngka ke={1} e="🎨" label="Total Studio" nilai={`${t.studio} Studio`} sub={d.namaStudio} lebar={kolW} tinggi={124} besar={26} />
        <KartuAngka ke={2} e="👥" label="Total Tim Member" nilai={`${t.anggota} Anggota`} sub={`Koordinator, Secondline, Admin & Talent${t.magang ? ` · +${t.magang} magang` : ''}`} lebar={kolW} tinggi={124} besar={26} />
        <KartuAngka ke={3} e="📈" label={`Omset ${d.bulanNama}`} nilai={usd(t.omsetUsd)} sub={rp(t.omsetIdr)} lebar={kolW} tinggi={124} besar={24} />
      </View>
    </HalamanIsi>
  )
}

// ── Leader & Key Person ──────────────────────────────────────────────────
function HalamanTokoh({ tokoh, bersama }) {
  const tampil = tokoh.slice(0, 8)
  const dua = tampil.length > 4
  const foto = dua ? 104 : 150
  const belah = Math.ceil(tampil.length / 2)
  const baris = dua ? [tampil.slice(0, belah), tampil.slice(belah)] : [tampil]
  return (
    <HalamanIsi bagian="Executive Summary" {...bersama}>
      <JudulHalaman judul="Leader & Key Person" />
      <View style={{ flexGrow: 1, justifyContent: 'center' }}>
        {baris.map((b, bi) => (
          <View key={bi} style={{ flexDirection: 'row', justifyContent: 'center', marginTop: bi ? 22 : 0 }}>
            {b.map((tk, i) => <KartuTokoh key={`${bi}-${i}`} tokoh={tk} i={bi * 4 + i} foto={foto} lebar={ISI_W / 4} />)}
          </View>
        ))}
      </View>
    </HalamanIsi>
  )
}

// ── Omset & Kas ──────────────────────────────────────────────────────────
function BilahPorsiStudio({ d }) {
  const t = useTema()
  const warna = (i) => (t.warnaKartu ? t.warnaKartu[i % t.warnaKartu.length] : [t.palet.aksen, t.palet.lapis, t.bilah, t.sorot][i % 4])
  return <BilahPorsi kosong="Belum ada data kas." bagian={d.studio.filter(x => x.ekuitas > 0).map((x, i) => ({ label: x.nama, nilai: x.ekuitas, warna: warna(i), teksNilai: rp(x.ekuitas) }))} />
}
function HalamanOmsetKas({ d, bersama }) {
  const lebar = (ISI_W - 24) / 2
  return (
    <HalamanIsi bagian="Executive Summary" {...bersama}>
      <JudulHalaman judul="Omset & Kas" sorot={d.labelBulan} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <TabelPeringkat lebar={lebar} judulKolom="STUDIO" nilaiKolom="OMSET (USD)" kosong="Belum ada studio."
          baris={d.studio.map(x => ({ nama: x.nama, sub: rp(x.omsetIdr), nilai: usd(x.omsetUsd), redup: !(x.omsetUsd > 0) }))}
          kaki={[{ label: 'TOTAL', nilai: usd(d.total.omsetUsd), besar: true }, { label: 'IDR', nilai: rp(d.total.omsetIdr) }]} />
        <TabelPeringkat lebar={lebar} judulKolom="STUDIO" nilaiKolom="KAS (EKUITAS)" kosong="Belum ada studio."
          baris={d.studio.map(x => ({ nama: x.nama, sub: `Kas tabungan ${rp(x.kas)}`, nilai: rp(x.ekuitas) }))}
          kaki={[{ label: 'TOTAL EKUITAS', nilai: rp(d.total.ekuitas), besar: true }, { label: 'Kas tabungan', nilai: rp(d.total.kas) }]} />
      </View>
      {d.studio.length <= 6 ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
          <Stiker isiStyle={{ paddingVertical: 11, paddingHorizontal: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
              <Ikon e="🏦" ukuran={13} />
              <T f="judul" w={600} s={12} style={{ marginLeft: 6 }}>Porsi Ekuitas per Studio</T>
            </View>
            <BilahPorsiStudio d={d} />
          </Stiker>
        </View>
      ) : null}
    </HalamanIsi>
  )
}

// ── Studio Report ────────────────────────────────────────────────────────
function HalamanStudio({ d, x, bersama }) {
  const t = useTema()
  const m = useMetrik()
  const kiri = 300
  const kanan = ISI_W - kiri - 26
  const sNama = ukuranPas(x.nama, m.judul700, kiri, 46, 22)
  const kartuW = (kanan - 18) / 2
  const market = String(x.market ?? '').split(/,|&|\/| dan /).map(s => s.trim()).filter(Boolean)
  return (
    <HalamanIsi bagian="Studio Report" {...bersama}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexGrow: 1 }}>
        <View style={{ width: kiri }}>
          <T pas f="judul" w={700} s={sNama} style={{ lineHeight: 1.02 }}>{x.nama}</T>
          <Kicker style={{ marginTop: 18 }}>Niche</Kicker>
          <T f="judul" w={600} s={16} style={{ marginTop: 3 }}>{x.niche || '—'}</T>
          <Kicker style={{ marginTop: 16, marginBottom: 7 }}>Market</Kicker>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {market.length ? market.map((mk, i) => <View key={i} style={{ marginBottom: 6 }}><Chip teks={mk} isi={i ? undefined : t.palet.lapis} c={i || t.gelap ? undefined : '#141414'} /></View>)
              : <T s={10} c={t.redup}>—</T>}
          </View>
          <View style={{ flexGrow: 1 }} />
          <Stiker isi={t.isiTinta} garis={t.isiTinta} bayang={0} isiStyle={{ paddingVertical: 12, paddingHorizontal: 15 }}>
            <Kicker c={t.teksDiTintaRedup}>{`Pengeluaran ${d.bulanNama}`}</Kicker>
            <T pas w={800} s={ukuranPas(rp(x.pengeluaran), m.angka, kiri - 34, 23, 14)} c={t.teksDiTinta} style={{ marginTop: 4 }}>{rp(x.pengeluaran)}</T>
            <T s={8.5} c={t.teksDiTintaRedup} style={{ marginTop: 3 }}>Rinciannya di halaman Financial Forecasting</T>
          </Stiker>
        </View>
        <View style={{ width: kanan }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <KartuAngka e="🏦" label="Total Kas Tabungan" nilai={rp(x.kas)} sub="Saldo rekening studio" lebar={kartuW} tinggi={96} besar={22} />
            <KartuAngka e="💰" label="Total Ekuitas" nilai={rp(x.ekuitas)} sub="Kas + dana ditahan" lebar={kartuW} tinggi={96} besar={22} sorot />
          </View>
          <Stiker style={{ marginTop: 18, flexGrow: 1 }} isiStyle={{ paddingTop: 10, paddingBottom: 10, paddingHorizontal: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Ikon e="📊" ukuran={13} />
                <T f="judul" w={600} s={12} style={{ marginLeft: 6 }}>{`Omset ${x.riwayat.length} Bulan Terakhir (Rp)`}</T>
              </View>
              <T w={700} s={9.5}>{`${d.bulanNama}: ${usd(x.omsetUsd)}`}</T>
            </View>
            <GrafikOmset riwayat={x.riwayat} lebar={kanan - 32} tinggi={ISI_H - 96 - 18 - 54} kosong="Belum ada omset 6 bulan terakhir." />
          </Stiker>
        </View>
      </View>
    </HalamanIsi>
  )
}

// ── Financial Forecasting (rincian pengeluaran) ──────────────────────────
function HalamanForecasting({ d, x, bersama }) {
  const t = useTema()
  const m = useMetrik()
  const kelompok = x.kelompok
  const tinggiTabel = ISI_H - 132
  const kolom = rincianMuat(kelompok, tinggiTabel, 2) ? 2 : 3
  return (
    <HalamanIsi bagian="Financial Forecasting" {...bersama}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ width: 420 }}>
          <T pas f="judul" w={700} s={ukuranPas(x.nama, m.judul700, 400, 34, 18)} style={{ lineHeight: 1.02 }}>{x.nama}</T>
          <Stabilo warna={t.gelap ? undefined : t.palet.lapis} style={{ marginTop: 6 }}>
            <T f="judul" w={700} s={20} c={t.gelap ? t.teksSorot : t.tinta}>Financial Forecasting</T>
          </Stabilo>
        </View>
        <View style={{ flexDirection: 'row' }}>
          <Stiker style={{ marginRight: 12 }} isiStyle={{ paddingVertical: 7, paddingHorizontal: 12 }}>
            <Kicker s={8}>Jumlah pos</Kicker>
            <T w={800} s={13} style={{ marginTop: 2 }}>{`${kelompok.reduce((a, k) => a + k.isi.length, 0)} pos`}</T>
          </Stiker>
          <Stiker isi={t.isiTinta} garis={t.isiTinta} bayang={0} isiStyle={{ paddingVertical: 7, paddingHorizontal: 14 }}>
            <Kicker s={8} c={t.teksDiTintaRedup}>{`Total Pengeluaran ${d.bulanNama}`}</Kicker>
            <T w={800} s={15} c={t.teksDiTinta} style={{ marginTop: 2 }}>{rp(x.pengeluaran)}</T>
          </Stiker>
        </View>
      </View>
      <View style={{ marginTop: 12 }}>
        <BilahPorsi tinggi={12} kosong="Belum ada pengeluaran tercatat." bagian={kelompok.map(k => ({ label: k.label, nilai: k.subtotal, warna: warnaKelompok(t, k.id) }))} />
      </View>
      <Stiker style={{ marginTop: 8, flexGrow: 1 }} isiStyle={{ paddingVertical: 10, paddingHorizontal: 12 }}>
        {kelompok.length ? (
          <KolomRincian kelompok={kelompok} lebar={ISI_W - 24 - 2 * t.tebalGaris} tinggi={tinggiTabel - 26} jumlahKolom={kolom} />
        ) : (
          <T s={10} c={t.redup}>Belum ada pengeluaran yang dicatat bulan ini.</T>
        )}
      </Stiker>
      {x.gajiDigabung ? <T s={7.8} c={t.redup} style={{ marginTop: 6 }}>Gaji anggota digabung per kelompok (tidak dirinci per orang).</T> : null}
    </HalamanIsi>
  )
}

/**
 * @param data    { circle, slotWarna, logoUrl, labelBulan, bulanNama, bulanPendek, namaStudio, total, studio[] }
 * @param tokoh   [{ nama, label, fotoUrl }]
 * @param tema/font/skala/warnaHuruf/gaya/tataFoto/foto  pilihan tampilan (sama dengan Weekly & Monthly Report)
 * @param halaman { progres, tokoh, omsetKas, studio, ff } — false = tidak dicetak
 */
export default function ExecutiveSummaryPDF({ data: d, tokoh = [], pesan = '', halaman = {}, tema = 'ceria', font = 'tema', skala = 1, warnaHuruf = null, gaya = 'kisi', tataFoto = 'bingkai', foto = null }) {
  const temaAktif = rakitTema({ temaId: tema, fontId: font, slotWarna: d.slotWarna ?? 1, skala, warnaHuruf, identitas: { logoCircle: d.logoUrl ?? null, nama: d.circle } })
  const aktif = (id) => halaman[id] !== false
  const bersama = { lingkup: d.circle, bulanLabel: d.labelBulan }
  const latar = { gaya, tataFoto, foto }
  const ekoNama = EKOSISTEM?.nama ?? EKOSISTEM_NAMA_PANJANG
  return (
    <Document title={`${d.circle} — Executive Summary ${d.labelBulan}`} author={EKOSISTEM_NAMA_PANJANG} creator={EKOSISTEM_NAMA_PANJANG} producer={EKOSISTEM_NAMA_PANJANG}>
      <TemaPdf.Provider value={temaAktif}>
        <Sampul {...latar} nama={d.circle} judulDok="Executive Summary" bulanLabel={d.labelBulan} ekosistemNama={ekoNama} jenisLabel="Progress Report" />
        {aktif('progres') && <HalamanProgres d={d} bersama={bersama} />}
        {aktif('tokoh') && tokoh.length > 0 && <HalamanTokoh tokoh={tokoh} bersama={bersama} />}
        {aktif('omsetKas') && <HalamanOmsetKas d={d} bersama={bersama} />}
        {d.studio.map(x => (
          <React.Fragment key={x.id}>
            {aktif('studio') && <HalamanStudio d={d} x={x} bersama={bersama} />}
            {aktif('ff') && <HalamanForecasting d={d} x={x} bersama={bersama} />}
          </React.Fragment>
        ))}
        <Penutup {...latar} nama={d.circle} bulanLabel={d.labelBulan} slogan={null} ekosistemNama={ekoNama} judul="TERIMA KASIH" sub={pesan || 'Mohon bimbingannya!'} />
      </TemaPdf.Provider>
    </Document>
  )
}
