// ─────────────────────────────────────────────────────────────────────────
// WEEKLY REPORT SATU CIRCLE, slide 16:9 (16 Des 2026, permintaan Kepala Circle Karsa: laporan mingguan circle untuk
// mentor, acuan PDF "261213 Weekly Report Karsa Circle", tampilan = template Weekly Report studio).
// Halaman: Sampul → Omset Studio (W1–W4 per studio) → Posisi Kas & Ekuitas → per studio: Studio Report (kas, ekuitas,
// Financial Forecasting bercentang, estimasi pengeluaran/pendapatan, laba, Notes Update) + Tim Kerja & Monthly Revenue
// Growth → Terima Kasih. Angka per studio = data Weekly Report studio itu (GET /api/reports/mingguan); Notes Update dan
// Tim Kerja diisi/diubah di pembuat laporan (PembuatLaporanCircle). Tidak ada rumus uang baru.
// ─────────────────────────────────────────────────────────────────────────
import React from 'react'
import { Document, View } from '@react-pdf/renderer'
import { daftarkanFontPdf } from './fontPdf'
import { W, T, Stiker, Ikon, LencanaIkon, HalamanIsi, JudulHalaman, Kicker, rp, rpBertanda, usd, useTema, useMetrik } from './pdf/primitif'
import { TemaPdf, rakitTema } from './pdf/tema'
import { Sampul, Penutup } from './pdf/latar'
import { KartuAngka, GrafikOmset, Chip, usdRingkas } from './pdf/komponen'
import { ukuranPas } from './pdf/metrikHuruf'
import { DaftarCentang } from './LaporanMingguanPDF'
import { EKOSISTEM, EKOSISTEM_NAMA_PANJANG } from '../../config/ekosistem'

daftarkanFontPdf()

const ISI_W = W - 88
const ISI_H = 540 - 64 - 48

export const HALAMAN_CIRCLE = [
  { id: 'omset', label: 'Omset Studio (per minggu)' },
  { id: 'kas', label: 'Posisi Kas & Ekuitas' },
  { id: 'studio', label: 'Studio Report (kas, Financial Forecasting, laba, Notes Update)' },
  { id: 'tim', label: 'Tim Kerja & Monthly Revenue Growth' },
]

// Tabel bergaya Weekly Report: kolom [{ label, lebar, rata }], baris = array nilai, kaki = [{ isi: [..], besar }].
function Tabel({ kolom, baris, kaki = [], tinggiBaris = 30, sTeks = 10.5 }) {
  const t = useTema()
  const sorotIsi = t.gelap || t.bersih ? t.sorotGelap : t.sorot
  const sel = (v, k, j, gaya) => <T key={j} {...gaya} s={gaya?.s ?? sTeks} style={{ width: k.lebar, textAlign: k.rata ?? 'left', paddingHorizontal: 4 }}>{v}</T>
  return (
    <Stiker sudut={t.sudutKecil} isiStyle={{ overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', backgroundColor: t.kepalaTabel, paddingVertical: 8, paddingHorizontal: 6 }}>
        {kolom.map((k, j) => sel(k.label, k, j, { f: 'judul', w: 600, s: 10, c: t.teksKepalaTabel }))}
      </View>
      {baris.map((b, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', minHeight: tinggiBaris, paddingHorizontal: 6, borderTopWidth: i ? 1 : 0, borderTopColor: t.garisTipis, backgroundColor: i % 2 ? t.kartuSelang : t.kartu }}>
          {b.map((v, j) => sel(v, kolom[j], j, { w: j === 1 || j === kolom.length - 1 ? 700 : 500, c: v === '–' ? t.redup : (j === kolom.length - 1 ? t.tinta : t.teks) }))}
        </View>
      ))}
      {kaki.map((k, i) => (
        <View key={`k${i}`} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 7, paddingHorizontal: 6, borderTopWidth: i ? 1 : (t.bersih ? 1 : t.gelap ? 1.2 : 2), borderTopColor: i ? t.garisTipis : (t.bersih ? t.garis : t.tinta), backgroundColor: i ? t.kartu : sorotIsi }}>
          {k.isi.map((v, j) => sel(v, kolom[j], j, { f: j === 1 ? 'judul' : undefined, w: 800, s: k.besar ? 11.5 : 10.5, c: !i && t.gelap ? '#FFFFFF' : t.tinta }))}
        </View>
      ))}
    </Stiker>
  )
}

function HalamanOmset({ d, bersama }) {
  const t = useTema()
  const n = d.minggu.length
  const lebarNo = 32, lebarStudio = 170, lebarKoor = 150, lebarTotal = 110
  const isi = ISI_W - 2 * t.tebalGaris - 12
  const lebarMg = (isi - lebarNo - lebarStudio - lebarKoor - lebarTotal) / n
  const kolom = [{ label: 'NO', lebar: lebarNo }, { label: 'STUDIO', lebar: lebarStudio }, { label: 'KOORDINATOR', lebar: lebarKoor },
    ...d.minggu.map(m => ({ label: `WEEK ${m.nomor}`, lebar: lebarMg, rata: 'center' })), { label: 'TOTAL', lebar: lebarTotal, rata: 'right' }]
  const sel = (v) => (v > 0 ? usd(v) : '–')
  const kecil = d.studio.length > 7
  return (
    <HalamanIsi bagian="Weekly Report" {...bersama}>
      <JudulHalaman judul="Omset Studio" sorot={d.labelBulan} ukuran={32} />
      <Tabel kolom={kolom} tinggiBaris={kecil ? 24 : 32} sTeks={kecil ? 9.4 : 10.5}
        baris={d.studio.map((x, i) => [`${i + 1}.`, x.nama, x.koordinator || '—', ...x.perMinggu.map(sel), usd(x.omsetUsd)])}
        kaki={[
          { isi: ['', 'TOTAL', '', ...d.totalMinggu.map(sel), usd(d.total.omsetUsd)], besar: true },
          { isi: ['', 'IDR', '', ...d.minggu.map(() => ''), rp(d.total.omsetIdr)] },
        ]} />
      <T s={8.6} c={t.redup} style={{ marginTop: 7 }}>{`Minggu Daily Sheet: ${d.minggu.map(m => `W${m.nomor} = ${m.label}`).join(' · ')} ${d.bulanNama}. Angka = uang masuk (USD) dari Daily Sheet: lunas, DP, dan tip. Rupiah memakai kurs tiap studio.`}</T>
    </HalamanIsi>
  )
}

function HalamanKas({ d, bersama }) {
  const t = useTema()
  const isi = ISI_W - 2 * t.tebalGaris - 12
  const kolom = [{ label: 'NO', lebar: 32 }, { label: 'STUDIO', lebar: 200 }, { label: 'KOORDINATOR', lebar: 180 },
    { label: 'KAS TABUNGAN', lebar: (isi - 412) / 2, rata: 'right' }, { label: 'EKUITAS (KAS + DANA DITAHAN)', lebar: (isi - 412) / 2, rata: 'right' }]
  const kecil = d.studio.length > 7
  return (
    <HalamanIsi bagian="Weekly Report" {...bersama}>
      <JudulHalaman judul="Posisi Kas & Ekuitas Usaha" sorot={d.labelBulan} ukuran={30} />
      <Tabel kolom={kolom} tinggiBaris={kecil ? 24 : 32} sTeks={kecil ? 9.4 : 10.5}
        baris={d.studio.map((x, i) => [`${i + 1}.`, x.nama, x.koordinator || '—', rp(x.kas), rp(x.ekuitas)])}
        kaki={[{ isi: ['', 'TOTAL', '', rp(d.total.kas), rp(d.total.ekuitas)], besar: true }]} />
      <T s={8.6} c={t.redup} style={{ marginTop: 7 }}>Kas tabungan = saldo rekening studio. Ekuitas = kas tabungan + dana ditahan (saldo di marketplace, uang dalam perjalanan).</T>
    </HalamanIsi>
  )
}

function HalamanStudio({ d, x, bersama }) {
  const t = useTema()
  const m = useMetrik()
  const kiri = 222, kanan = 206, celah = 16
  const tengah = ISI_W - kiri - kanan - celah * 2
  const ada = x.catatan.length > 0
  const tinggiAtas = ada ? ISI_H - 118 : ISI_H
  const market = String(x.market ?? '').split(/,|&|\/| dan /).map(s => s.trim()).filter(Boolean)
  const untung = x.laba >= 0
  const tinggiKartu = (tinggiAtas - 2 * 12) / 3
  return (
    <HalamanIsi bagian="Studio Report" {...bersama}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', height: tinggiAtas }}>
        <View style={{ width: kiri }}>
          <T pas f="judul" w={700} s={ukuranPas(x.nama, m.judul700, kiri, 34, 18)} style={{ lineHeight: 1.02 }}>{x.nama}</T>
          <Kicker style={{ marginTop: 10 }}>Niche</Kicker>
          <T f="judul" w={600} s={12.5} style={{ marginTop: 2 }}>{x.niche || '—'}</T>
          <Kicker style={{ marginTop: 9, marginBottom: 5 }}>Market</Kicker>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {market.length ? market.map((mk, i) => <View key={i} style={{ marginBottom: 5 }}><Chip teks={mk} isi={i ? undefined : t.palet.lapis} c={i || t.gelap ? undefined : '#141414'} /></View>)
              : <T s={10} c={t.redup}>—</T>}
          </View>
          <View style={{ flexGrow: 1 }} />
          <KartuAngka e="🏦" label="Total Kas Tabungan" nilai={rp(x.kas)} sub="Saldo rekening studio" lebar={kiri} tinggi={78} besar={18} padat />
          <View style={{ height: 10 }} />
          <KartuAngka e="💰" label="Total Ekuitas" nilai={rp(x.ekuitas)} sub="Kas + dana ditahan" lebar={kiri} tinggi={78} besar={18} padat sorot />
        </View>
        <Stiker style={{ width: tengah, height: tinggiAtas }} isiStyle={{ paddingVertical: 9, paddingHorizontal: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
            <LencanaIkon e="🧾" ukuran={20} bayang={0} />
            <T f="judul" w={600} s={11} style={{ marginLeft: 6 }}>{`Financial Forecasting · ${d.bulanNama}`}</T>
          </View>
          {x.kelompok.length ? (
            <DaftarCentang kelompok={x.kelompok} lebar={tengah - 20 - 2 * t.tebalGaris} tinggi={tinggiAtas - 52} jumlahKolom={x.kelompok.reduce((a, k) => a + k.baris.length + 1, 0) > Math.floor((tinggiAtas - 52) / 12) ? 2 : 1} />
          ) : <T s={9.5} c={t.redup}>Belum ada pos pengeluaran bulan ini.</T>}
          <View style={{ flexGrow: 1 }} />
          <T s={7.6} c={t.redup}>Centang = pos sudah dibayar atau sudah tercatat.</T>
        </Stiker>
        <View style={{ width: kanan, justifyContent: 'space-between' }}>
          <KartuAngka ke={0} e="📤" label="Estimasi Pengeluaran" nilai={rp(x.pengeluaran)} sub="Biaya rutin + tambahan" lebar={kanan} tinggi={tinggiKartu} besar={17} padat warnaNilai={t.warnaKartu ? undefined : t.vonis.kritis} />
          <KartuAngka ke={1} e="📥" label="Estimasi Pendapatan" nilai={rp(x.pendapatan)} sub={`Omset ${d.bulanNama} ${usd(x.omsetUsd)}`} lebar={kanan} tinggi={tinggiKartu} besar={17} padat warnaNilai={t.warnaKartu ? undefined : t.vonis.baik} />
          <Stiker isi={untung ? t.vonis.baikLapis : t.vonis.kritisLapis} style={{ width: kanan, height: tinggiKartu }} isiStyle={{ paddingVertical: 10, paddingHorizontal: 11, justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <LencanaIkon e={untung ? '🌱' : '💸'} ukuran={20} bayang={0} />
              <Kicker s={8} c={t.tinta} style={{ marginLeft: 7 }}>Laba</Kicker>
            </View>
            <T pas w={800} s={ukuranPas(rpBertanda(x.laba), m.angka, kanan - 26, 17, 10)} c={untung ? t.vonis.baik : t.vonis.kritis}>{rpBertanda(x.laba)}</T>
            <T s={8} c={t.redup}>{untung ? 'Pendapatan menutup pengeluaran' : 'Pengeluaran melebihi pendapatan'}</T>
          </Stiker>
        </View>
      </View>
      {ada ? (
        <Stiker style={{ marginTop: 12, height: 106 }} isiStyle={{ paddingVertical: 9, paddingHorizontal: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
            <Ikon e="📝" ukuran={12} />
            <Kicker c={t.tinta} style={{ marginLeft: 6 }}>Notes Update</Kicker>
          </View>
          {x.catatan.slice(0, 6).map((c, i) => (
            <View key={i} style={{ flexDirection: 'row', marginTop: 2 }}>
              <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: t.palet.aksen, marginTop: 4, marginRight: 7, borderWidth: t.gelap ? 0 : 0.8, borderColor: t.tinta }} />
              <T s={x.catatan.length > 4 ? 8.6 : 9.4} style={{ width: ISI_W - 2 * t.tebalGaris - 28 - 12, lineHeight: 1.3 }}>{c}</T>
            </View>
          ))}
        </Stiker>
      ) : null}
    </HalamanIsi>
  )
}

function HalamanTim({ d, x, bersama }) {
  const t = useTema()
  const m = useMetrik()
  const kiri = 270
  const kanan = ISI_W - kiri - 22
  const baris = x.tim.reduce((a, g) => a + 1 + g.isi.length, 0)
  const sOrang = baris > 12 ? 9.4 : 10.6
  return (
    <HalamanIsi bagian="Studio Report" {...bersama}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexGrow: 1 }}>
        <View style={{ width: kiri }}>
          <T pas f="judul" w={700} s={ukuranPas(x.nama, m.judul700, kiri, 34, 18)} style={{ lineHeight: 1.02 }}>{x.nama}</T>
          <Stiker style={{ marginTop: 12, flexGrow: 1 }} isiStyle={{ paddingVertical: 11, paddingHorizontal: 13 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
              <LencanaIkon e="👥" ukuran={22} bayang={0} />
              <T f="judul" w={700} s={13} style={{ marginLeft: 7 }}>Tim Kerja</T>
            </View>
            {x.tim.length ? x.tim.map((g, gi) => (
              <View key={gi} style={{ marginTop: gi ? 8 : 2 }}>
                <Kicker s={8.4} c={t.tinta}>{g.judul}</Kicker>
                {g.isi.map((o, i) => (
                  <View key={i} style={{ flexDirection: 'row', marginTop: 3 }}>
                    <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: t.palet.aksen, marginTop: 4.5, marginRight: 7, borderWidth: t.gelap ? 0 : 0.8, borderColor: t.tinta }} />
                    <T s={sOrang} style={{ width: kiri - 26 - 12 - 2 * t.tebalGaris, lineHeight: 1.3 }}>{o}</T>
                  </View>
                ))}
              </View>
            )) : <T s={9.5} c={t.redup}>Belum ada anggota tim.</T>}
          </Stiker>
        </View>
        <Stiker style={{ width: kanan }} isiStyle={{ paddingTop: 10, paddingBottom: 10, paddingHorizontal: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Ikon e="📊" ukuran={13} />
              <T f="judul" w={600} s={12} style={{ marginLeft: 6 }}>{`Monthly Revenue Growth · ${x.riwayat.length} Bulan Terakhir (Rp)`}</T>
            </View>
            <T w={700} s={9.5}>{`${d.bulanNama}: ${usdRingkas(x.omsetUsd)}`}</T>
          </View>
          <GrafikOmset riwayat={x.riwayat} lebar={kanan - 32} tinggi={ISI_H - 50} kosong="Belum ada omset 6 bulan terakhir." />
        </Stiker>
      </View>
    </HalamanIsi>
  )
}

/**
 * @param data    { circle, slotWarna, logoUrl, labelBulan, bulanNama, sampulLabel, minggu[], totalMinggu[], total, studio[] }
 * @param halaman { omset, kas, studio, tim } — false = tidak dicetak
 */
export default function LaporanCirclePDF({ data: d, halaman = {}, penutup = {}, tema = 'ceria', font = 'tema', skala = 1, warnaHuruf = null, gaya = 'kisi', tataFoto = 'bingkai', foto = null }) {
  const temaAktif = rakitTema({ temaId: tema, fontId: font, slotWarna: d.slotWarna ?? 1, skala, warnaHuruf, identitas: { logoCircle: d.logoUrl ?? null, nama: d.circle } })
  const aktif = (id) => halaman[id] !== false
  const bersama = { lingkup: d.circle, bulanLabel: d.labelBulan }
  const latar = { gaya, tataFoto, foto }
  const ekoNama = EKOSISTEM?.nama ?? EKOSISTEM_NAMA_PANJANG
  return (
    <Document title={`${d.circle} — Weekly Report ${d.sampulLabel}`} author={EKOSISTEM_NAMA_PANJANG} creator={EKOSISTEM_NAMA_PANJANG} producer={EKOSISTEM_NAMA_PANJANG}>
      <TemaPdf.Provider value={temaAktif}>
        <Sampul {...latar} nama={d.circle} judulDok="Weekly Report" bulanLabel={d.sampulLabel} ekosistemNama={ekoNama} jenisLabel="Laporan Circle" />
        {aktif('omset') && <HalamanOmset d={d} bersama={bersama} />}
        {aktif('kas') && <HalamanKas d={d} bersama={bersama} />}
        {d.studio.map(x => (
          <React.Fragment key={x.id}>
            {aktif('studio') && <HalamanStudio d={d} x={x} bersama={bersama} />}
            {aktif('tim') && <HalamanTim d={d} x={x} bersama={bersama} />}
          </React.Fragment>
        ))}
        <Penutup {...latar} nama={d.circle} bulanLabel={d.labelBulan} slogan={null} ekosistemNama={ekoNama} judul={penutup.judul || 'TERIMA KASIH'} sub={penutup.sub || 'Mohon bimbingannya!'} />
      </TemaPdf.Provider>
    </Document>
  )
}
