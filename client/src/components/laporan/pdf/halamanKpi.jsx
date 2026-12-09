// KPI ADMIN di Weekly Report (Kepala Circle Karsa, 9 Des 2026): halaman sendiri setelah Team, TERPISAH dari review SDM.
// Satu halaman = semua pemegang KPI di unit ini (maks. 2 kartu per halaman; satu orang = kartu melebar). Data dari
// GET /api/reports/mingguan → `kpi` (server: utils/kpi.js ringkasBulanKpi). Tanpa nilai uang.
import React from 'react'
import { View, Image } from '@react-pdf/renderer'
import { W, T, Stiker, HalamanIsi, useTema } from './primitif'
import { inisial } from './komponen'

const ISI_W = W - 88
const potong = (s, n) => { const x = String(s ?? '').trim(); return x.length > n ? `${x.slice(0, n - 1).trimEnd()}…` : x }
const STATUS = (p) => (p == null ? null : p >= 80 ? { teks: 'Bagus', k: 'baik' } : p >= 60 ? { teks: 'Cukup', k: 'perhatian' } : { teks: 'Perlu perhatian', k: 'kritis' })
const persenDari = (n, maks) => (maks ? Math.round((n / maks) * 100) : 0)

function Meter({ label, n, maks, warna }) {
  const t = useTema()
  const p = Math.min(100, persenDari(n, maks))
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
      <T s={11.5} c={t.teks} style={{ width: 108 }}>{label}</T>
      <View style={{ flexGrow: 1, height: 11, borderRadius: 6, borderWidth: t.gelap ? 1 : 1.3, borderColor: t.gelap ? t.garis : t.tinta, backgroundColor: t.kartuSelang, overflow: 'hidden' }}>
        <View style={{ width: `${p}%`, height: '100%', backgroundColor: warna }} />
      </View>
      <T f="judul" w={700} s={12} c={t.tinta} style={{ width: 54, textAlign: 'right' }}>{maks ? `${n}/${maks}` : '—'}</T>
    </View>
  )
}

function Lencana({ teks, isi, warna }) {
  return (
    <View style={{ alignSelf: 'flex-start', backgroundColor: isi, borderRadius: 4, paddingVertical: 2, paddingHorizontal: 6, marginRight: 7 }}>
      <T w={700} s={9.5} c={warna}>{teks}</T>
    </View>
  )
}

function KartuKpi({ orang, mingguKe, lebar, melebar }) {
  const t = useTema()
  const ini = orang.minggu.find(m => m.minggu === mingguKe) ?? {}
  const status = STATUS(ini.mulai ? ini.persen : null)
  const warna = t.warnaKartu ?? [t.sorot, t.hias, t.hiasKedua, t.hiasKilau]
  const garis = t.gelap || t.bersih ? t.garis : t.tinta
  const kiri = (
    <View>
      <Meter label="Tugas harian" n={ini.harian ?? 0} maks={ini.harianMaks ?? 0} warna={warna[0]} />
      <Meter label="Target mingguan" n={ini.mingguan ?? 0} maks={ini.mingguanMaks ?? 0} warna={warna[2]} />
      <View style={{ flexDirection: 'row', marginTop: 3 }}>
        {[1, 2, 3, 4].map(w => {
          const m = orang.minggu.find(x => x.minggu === w)
          const ada = m?.mulai && w <= mingguKe
          return (
            <View key={w} style={{ flexGrow: 1, flexBasis: 0, marginRight: w < 4 ? 5 : 0, borderWidth: 1.2, borderStyle: ada ? 'solid' : 'dashed', borderColor: ada ? garis : t.garisTipis, borderRadius: 6, paddingVertical: 5, alignItems: 'center', backgroundColor: ada ? (w === mingguKe ? warna[0] : t.kartuSelang) : 'transparent' }}>
              <T s={8.5} c={t.redup}>{`W${w}`}</T>
              <T f="judul" w={700} s={12} c={ada ? t.tinta : t.redup}>{ada && m.persen != null ? `${m.persen}%` : '—'}</T>
            </View>
          )
        })}
      </View>
    </View>
  )
  const kanan = (
    <View style={{ flexGrow: 1 }}>
      <View style={{ flexDirection: 'row', marginBottom: 8 }}>
        <Lencana teks="Sudah rutin" isi={t.vonis.baikLapis} warna={t.vonis.baik} />
        <T s={11} c={t.teks} style={{ flex: 1, lineHeight: 1.3 }}>{ini.rutin?.length ? potong(ini.rutin.join(', '), melebar ? 120 : 90) : '—'}</T>
      </View>
      <View style={{ flexDirection: 'row', marginBottom: 12 }}>
        <Lencana teks="Perlu dibantu" isi={t.vonis.kritisLapis} warna={t.vonis.kritis} />
        <T s={11} c={t.teks} style={{ flex: 1, lineHeight: 1.3 }}>{ini.bantu?.length ? potong(ini.bantu.join(', '), melebar ? 120 : 90) : '—'}</T>
      </View>
      <View style={{ marginTop: melebar ? 4 : 'auto', backgroundColor: t.kartuSelang, borderRadius: 8, paddingVertical: 10, paddingHorizontal: 12 }}>
        {ini.evaluasi
          ? <T s={melebar ? 13 : 11.5} c={t.teks} style={{ fontStyle: 'italic', lineHeight: 1.35 }}>{`“${potong(ini.evaluasi, melebar ? 360 : 200)}”`}</T>
          : <T s={11} c={t.redup} style={{ lineHeight: 1.3 }}>Belum mengisi evaluasi minggu ini.</T>}
        <T s={8.5} c={t.redup} style={{ marginTop: 4 }}>Evaluasi diri</T>
      </View>
    </View>
  )
  return (
    <Stiker style={{ width: lebar, ...(melebar ? { alignSelf: 'flex-start' } : { height: '100%' }) }} isiStyle={{ paddingVertical: 16, paddingHorizontal: 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingBottom: 12, marginBottom: 16, borderBottomWidth: 1.2, borderBottomStyle: 'dashed', borderBottomColor: t.garisTipis }}>
        <View style={{ width: 44, height: 44, borderRadius: 10, borderWidth: 1.6, borderColor: garis, overflow: 'hidden', backgroundColor: warna[1], alignItems: 'center', justifyContent: 'center' }}>
          {orang.fotoUrl ? <Image src={orang.fotoUrl} style={{ width: 44, height: 44, objectFit: 'cover' }} /> : <T f="judul" w={700} s={17} c="#151515">{inisial(orang.nama)}</T>}
        </View>
        <View style={{ flex: 1, marginLeft: 10 }}>
          <T f="judul" w={700} s={14.5} c={t.tinta}>{potong(orang.nama, 26)}</T>
          <View style={{ alignSelf: 'flex-start', marginTop: 3, backgroundColor: t.lencana, borderWidth: 1, borderColor: t.lencanaGaris, borderRadius: 8, paddingVertical: 1.5, paddingHorizontal: 7 }}>
            <T w={700} s={8.5} c={t.gelap ? t.teks : '#151515'}>{potong(orang.peran, 40)}</T>
          </View>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <T f="judul" w={700} s={26} c={t.tinta} style={{ lineHeight: 1 }}>{status ? `${ini.persen}%` : '—'}</T>
          {status ? (
            <View style={{ marginTop: 4, backgroundColor: t.vonis[`${status.k}Lapis`], borderWidth: 1, borderColor: t.vonis[status.k], borderRadius: 8, paddingVertical: 1.5, paddingHorizontal: 7 }}>
              <T w={700} s={8.5} c={t.vonis[status.k]}>{status.teks}</T>
            </View>
          ) : <T s={8.5} c={t.redup} style={{ marginTop: 4 }}>Minggu belum mulai</T>}
        </View>
      </View>
      {melebar ? (
        <View style={{ flexDirection: 'row' }}>
          <View style={{ width: '47%', paddingTop: 4 }}>{kiri}</View>
          <View style={{ width: '6%' }} />
          <View style={{ width: '47%', flexDirection: 'column' }}>{kanan}</View>
        </View>
      ) : (
        <View style={{ flexGrow: 1, flexDirection: 'column' }}>
          {kiri}
          <View style={{ height: 16 }} />
          {kanan}
        </View>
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
  return halaman.map((isi, h) => (
    <HalamanIsi key={h} bagian="KPI Admin" {...bersama}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <View>
          <T f="judul" w={700} s={26} c={t.tinta} style={{ lineHeight: 1.05 }}>{halaman.length > 1 ? `KPI Admin (${h + 1}/${halaman.length})` : 'KPI Admin'}</T>
          <T s={10} c={t.redup} style={{ marginTop: 3 }}>{`Hasil check-in pemegang akun, minggu ${mingguKe}`}</T>
        </View>
        <Legenda />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 14, flexGrow: 1, paddingRight: 6, paddingBottom: 6 }}>
        {isi.map(o => <KartuKpi key={o.userId} orang={o} mingguKe={mingguKe} lebar={isi.length === 1 ? ISI_W - 6 : (ISI_W - 6 - 22) / 2} melebar={isi.length === 1} />)}
      </View>
    </HalamanIsi>
  ))
}
