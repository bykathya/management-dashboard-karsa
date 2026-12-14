// KPI ADMIN di Weekly Report (Kepala Circle Karsa, 9 Des 2026): halaman sendiri setelah Team, TERPISAH dari review SDM.
// Satu halaman = semua pemegang KPI di unit ini (maks. 2 kartu per halaman; satu orang = kartu melebar). Data dari
// GET /api/reports/mingguan → `kpi` (server: utils/kpi.js ringkasBulanKpi). Tanpa nilai uang.
// 14 Des 2026: semua lebar ditulis PASTI (piksel). @react-pdf tidak menghitung `flex: 1`/`flexGrow` pada teks dengan benar —
// nama & persen hilang, catatan turun satu kata per baris, label minggu menimpa angkanya. Pola sama dengan halaman Team.
import React from 'react'
import { View, Image } from '@react-pdf/renderer'
import { W, T, Stiker, HalamanIsi, useTema } from './primitif'
import { inisial } from './komponen'

const ISI_W = W - 88
const PAD = 18 // padding dalam kartu
const potong = (s, n) => { const x = String(s ?? '').trim(); return x.length > n ? `${x.slice(0, n - 1).trimEnd()}…` : x }
const STATUS = (p) => (p == null ? null : p >= 80 ? { teks: 'Bagus', k: 'baik' } : p >= 60 ? { teks: 'Cukup', k: 'perhatian' } : { teks: 'Perlu perhatian', k: 'kritis' })
const persenDari = (n, maks) => (maks ? Math.round((n / maks) * 100) : 0)

function Meter({ label, n, maks, warna, lebar }) {
  const t = useTema()
  const labelW = 104, angkaW = 52
  const barW = lebar - labelW - angkaW - 8
  const p = Math.min(100, persenDari(n, maks))
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', width: lebar, height: 18, marginBottom: 4 }}>
      <View style={{ width: labelW }}><T s={11} c={t.teks}>{label}</T></View>
      <View style={{ width: barW, height: 10, borderRadius: 5, borderWidth: 1.2, borderColor: t.gelap ? t.garis : t.tinta, backgroundColor: t.kartuSelang, overflow: 'hidden' }}>
        <View style={{ width: (barW - 2.4) * (p / 100), height: '100%', backgroundColor: warna }} />
      </View>
      <View style={{ width: angkaW + 8, alignItems: 'flex-end' }}><T f="judul" w={700} s={11.5} c={t.tinta}>{maks ? `${n}/${maks}` : '—'}</T></View>
    </View>
  )
}

function Minggu({ orang, mingguKe, lebar, warna, garis }) {
  const t = useTema()
  const jarak = 6, kotakW = (lebar - jarak * 3) / 4
  return (
    <View style={{ flexDirection: 'row', width: lebar, marginTop: 4 }}>
      {[1, 2, 3, 4].map(w => {
        const m = orang.minggu.find(x => x.minggu === w)
        const ada = !!m?.mulai && w <= mingguKe && m.persen != null
        return (
          <View key={w} style={{ width: kotakW, height: 30, marginRight: w < 4 ? jarak : 0, borderWidth: 1.2, borderStyle: ada ? 'solid' : 'dashed', borderColor: ada ? garis : t.garisTipis, borderRadius: 7, backgroundColor: ada ? (w === mingguKe ? warna : t.kartuSelang) : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
            <T s={7.5} c={t.redup} style={{ lineHeight: 1.2 }}>{`W${w}`}</T>
            <T f="judul" w={700} s={11} c={ada ? t.tinta : t.redup} style={{ lineHeight: 1.2 }}>{ada ? `${m.persen}%` : '—'}</T>
          </View>
        )
      })}
    </View>
  )
}

function Catatan({ judul, isi, warna, latar, lebar, maks }) {
  const t = useTema()
  return (
    <View style={{ width: lebar, marginBottom: 6 }}>
      <View style={{ flexDirection: 'row', marginBottom: 3 }}>
        <View style={{ backgroundColor: latar, borderRadius: 4, paddingVertical: 2, paddingHorizontal: 6 }}><T w={700} s={9} c={warna}>{judul}</T></View>
      </View>
      {isi?.length ? isi.slice(0, 2).map((x, i) => (
        <View key={i} style={{ flexDirection: 'row', width: lebar, marginBottom: 2 }}>
          <View style={{ width: 10 }}><T s={10} c={t.teks} style={{ lineHeight: 1.3 }}>•</T></View>
          <View style={{ width: lebar - 10 }}><T s={10} c={t.teks} style={{ lineHeight: 1.3 }}>{potong(x, maks)}</T></View>
        </View>
      )) : <T s={10} c={t.redup}>Belum terlihat.</T>}
    </View>
  )
}

function KartuKpi({ orang, mingguKe, lebar, melebar }) {
  const t = useTema()
  const ini = orang.minggu.find(m => m.minggu === mingguKe) ?? {}
  const mulai = !!ini.mulai && ini.persen != null
  const status = STATUS(mulai ? ini.persen : null)
  const warna = t.warnaKartu ?? [t.sorot, t.hias, t.hiasKedua, t.hiasKilau]
  const garis = t.gelap || t.bersih ? t.garis : t.tinta
  const dalam = lebar - PAD * 2 - 6 // lebar isi kartu (6 = garis tepi)
  const kolom = melebar ? (dalam - 28) / 2 : dalam
  const kananW = 112
  const tengahW = dalam - 50 - 10 - kananW

  const angka = (
    <View style={{ width: kolom }}>
      <Meter label="Tugas harian" n={ini.harian ?? 0} maks={ini.harianMaks ?? 0} warna={warna[0]} lebar={kolom} />
      <Meter label="Target mingguan" n={ini.mingguan ?? 0} maks={ini.mingguanMaks ?? 0} warna={warna[2]} lebar={kolom} />
      <Minggu orang={orang} mingguKe={mingguKe} lebar={kolom} warna={warna[0]} garis={garis} />
    </View>
  )
  const catatan = (
    <View style={{ width: kolom }}>
      <Catatan judul="Sudah rutin" isi={ini.rutin} warna={t.vonis.baik} latar={t.vonis.baikLapis} lebar={kolom} maks={300} />
      <Catatan judul="Perlu dibantu" isi={ini.bantu} warna={t.vonis.kritis} latar={t.vonis.kritisLapis} lebar={kolom} maks={300} />
      <View style={{ width: kolom, backgroundColor: t.kartuSelang, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 10 }}>
        <T s={8} w={700} c={t.redup} style={{ marginBottom: 2 }}>EVALUASI DIRI</T>
        <T s={10} c={ini.evaluasi ? t.teks : t.redup} style={{ lineHeight: 1.25 }}>{ini.evaluasi ? `“${potong(ini.evaluasi, melebar ? 500 : 260)}”` : 'Belum mengisi evaluasi minggu ini.'}</T>
      </View>
    </View>
  )

  return (
    <Stiker style={{ width: lebar }} isiStyle={{ paddingVertical: 12, paddingHorizontal: PAD }}>
      {/* Kepala kartu: foto | nama + peran | persen + status (posisi tetap, tanpa flex) */}
      <View style={{ width: dalam, height: 48, position: 'relative', marginBottom: 8, borderBottomWidth: 1.2, borderBottomStyle: 'dashed', borderBottomColor: t.garisTipis }}>
        <View style={{ position: 'absolute', left: 0, top: 0, width: 44, height: 44, borderRadius: 10, borderWidth: 1.6, borderColor: garis, overflow: 'hidden', backgroundColor: warna[1], alignItems: 'center', justifyContent: 'center' }}>
          {orang.fotoUrl ? <Image src={orang.fotoUrl} style={{ width: 44, height: 44, objectFit: 'cover' }} /> : <T f="judul" w={700} s={17} c="#151515">{inisial(orang.nama)}</T>}
        </View>
        <View style={{ position: 'absolute', left: 56, top: 0, width: tengahW }}>
          <T f="judul" w={700} s={14} c={t.tinta} style={{ lineHeight: 1.15 }}>{potong(orang.nama, 24)}</T>
          <View style={{ flexDirection: 'row', marginTop: 4 }}>
            <View style={{ backgroundColor: t.lencana, borderWidth: 1, borderColor: t.lencanaGaris, borderRadius: 8, paddingVertical: 1.5, paddingHorizontal: 7 }}>
              <T w={700} s={8.5} c={t.gelap ? t.teks : '#151515'}>{potong(orang.peran, 44)}</T>
            </View>
          </View>
        </View>
        <View style={{ position: 'absolute', right: 0, top: 0, width: kananW, alignItems: 'flex-end' }}>
          <T f="judul" w={700} s={22} c={t.tinta} style={{ lineHeight: 1.1, textAlign: 'right' }}>{mulai ? `${ini.persen}%` : '—'}</T>
          {status ? (
            <View style={{ marginTop: 2, backgroundColor: t.vonis[`${status.k}Lapis`], borderWidth: 1, borderColor: t.vonis[status.k], borderRadius: 8, paddingVertical: 1.5, paddingHorizontal: 7 }}>
              <T w={700} s={8.5} c={t.vonis[status.k]}>{status.teks}</T>
            </View>
          ) : <T s={8.5} c={t.redup} style={{ marginTop: 2, textAlign: 'right' }}>Belum mulai</T>}
        </View>
      </View>
      {melebar ? (
        <View style={{ flexDirection: 'row', width: dalam }}>{angka}<View style={{ width: 28 }} />{catatan}</View>
      ) : (
        <View style={{ width: dalam }}>{angka}<View style={{ height: 8 }} />{catatan}</View>
      )}
    </Stiker>
  )
}

function Legenda() {
  const t = useTema()
  const titik = (k, teks) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: 12 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.vonis[`${k}Lapis`], borderWidth: 1, borderColor: t.vonis[k], marginRight: 4 }} />
      <T s={8.5} c={t.redup}>{teks}</T>
    </View>
  )
  return <View style={{ flexDirection: 'row' }}>{titik('baik', '80% ke atas: Bagus')}{titik('perhatian', '60–79%: Cukup')}{titik('kritis', 'di bawah 60%: Perlu perhatian')}</View>
}

/** Halaman KPI Admin; `mingguKe` = minggu Daily Sheet laporan ini (1–4). */
export function HalamanKpi({ kpi, mingguKe, bersama }) {
  const t = useTema()
  if (!kpi?.length) return null
  const halaman = []
  for (let i = 0; i < kpi.length; i += 2) halaman.push(kpi.slice(i, i + 2))
  const jarak = 22
  return halaman.map((isi, h) => (
    <HalamanIsi key={h} bagian="KPI Admin" {...bersama}>
      <View style={{ width: ISI_W, height: 44, position: 'relative' }}>
        <View style={{ position: 'absolute', left: 0, top: 0, width: ISI_W - 380 }}>
          <T f="judul" w={700} s={24} c={t.tinta} style={{ lineHeight: 1.1 }}>{halaman.length > 1 ? `KPI Admin (${h + 1}/${halaman.length})` : 'KPI Admin'}</T>
          <T s={10} c={t.redup} style={{ marginTop: 2 }}>{`Hasil check-in pemegang akun, minggu ${mingguKe}`}</T>
        </View>
        <View style={{ position: 'absolute', right: 0, bottom: 4 }}><Legenda /></View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', marginTop: 8, width: ISI_W }}>
        {isi.map((o, i) => (
          <View key={o.userId} style={{ marginRight: i === 0 && isi.length > 1 ? jarak : 0 }}>
            <KartuKpi orang={o} mingguKe={mingguKe} lebar={isi.length === 1 ? ISI_W - 8 : (ISI_W - 8 - jarak) / 2} melebar={isi.length === 1} />
          </View>
        ))}
      </View>
    </HalamanIsi>
  ))
}
