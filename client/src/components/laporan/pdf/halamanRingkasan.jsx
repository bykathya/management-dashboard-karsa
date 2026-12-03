// ─────────────────────────────────────────────────────────────────────────
// WEEKLY REPORT: halaman Ringkasan Kinerja Mingguan & Kinerja Omset per Akun
// (permintaan Kepala Circle 3 Des 2026, desain "ceria & visual" yang disetujui; kalimat
// formal karena dokumen dikirim ke mentor). Paling serasi dengan tema Ceria; di tema lain
// kartu memakai warna kartu biasa dan aksen tema.
// Angka apa adanya dari GET /api/reports/mingguan (omset, keuangan, forecasting, ringkasan).
// ─────────────────────────────────────────────────────────────────────────
import React from 'react'
import { View, Svg, Path, Circle, Line } from '@react-pdf/renderer'
import { T, Stiker, HalamanIsi, JudulHalaman, Kicker, LencanaIkon, rp, rpRingkas, usd, useTema, useMetrik } from './primitif'
import { usdRingkas } from './komponen'
import { ukuranPas } from './metrikHuruf'

const ISI_W = 872
const ISI_H = 428
const JARAK = 14

/** Warna kartu & isian bergantian. Tema Ceria: lime, pink, biru muda, oranye. */
function useWarna() {
  const t = useTema()
  const deret = t.warnaKartu ?? [t.palet.aksen, t.hias, t.hiasKedua, t.hiasKilau]
  return {
    isi: (i) => deret[i % deret.length],
    kartu: (i) => (t.warnaKartu ? t.warnaKartu[i % t.warnaKartu.length] : t.kartu),
    teksKartu: t.warnaKartu ? '#151515' : t.tinta,
    redupKartu: t.warnaKartu ? '#3A3A3A' : t.redup,
    garis: t.gelap ? t.garis : t.tinta,
  }
}

const jumlahDanaLain = (arr) => (Array.isArray(arr) ? arr : [])
  .map(b => ({ label: String(b?.label ?? '').trim() || 'Dana lain', jumlah: Math.round(Number(b?.jumlah) || 0) }))
  .filter(b => b.jumlah > 0)

/** Indeks minggu laporan yang memuat tanggal acuan (bulan berjalan = minggu ini). */
function mingguAcuan(data) {
  const acuan = new Date(data.tanggalAcuan ?? Date.now()).getTime()
  const m = data.minggu ?? []
  const pas = m.findIndex(x => acuan >= new Date(x.periodeAwal).getTime() && acuan < new Date(x.periodeAkhir).getTime() + 86400000)
  if (pas >= 0) return pas
  let akhir = 0
  m.forEach((x, i) => { if (new Date(x.periodeAwal).getTime() <= acuan) akhir = i })
  return akhir
}

/** Busur lingkaran dari sudut a0 ke a1 (radian, 0 = atas, searah jarum jam). */
function busur(cx, cy, r, a0, a1) {
  const x0 = cx + r * Math.sin(a0), y0 = cy - r * Math.cos(a0)
  const x1 = cx + r * Math.sin(a1), y1 = cy - r * Math.cos(a1)
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`
}

function Cincin({ persen, ukuran = 62, warna, alas, garis }) {
  const c = ukuran / 2, r = c - 6
  const p = Math.max(0, Math.min(1, persen))
  return (
    <Svg width={ukuran} height={ukuran}>
      <Circle cx={c} cy={c} r={r} stroke={alas} strokeWidth={9} fill="none" />
      {p >= 0.999 ? <Circle cx={c} cy={c} r={r} stroke={warna} strokeWidth={9} fill="none" />
        : p > 0 ? <Path d={busur(c, c, r, 0, p * 2 * Math.PI)} stroke={warna} strokeWidth={9} fill="none" strokeLinecap="round" /> : null}
      <Circle cx={c} cy={c} r={r + 4.5} stroke={garis} strokeWidth={1.5} fill="none" />
      <Circle cx={c} cy={c} r={r - 4.5} stroke={garis} strokeWidth={1.5} fill="none" />
    </Svg>
  )
}

/** Kartu angka berwarna (satu dari empat di baris atas). */
function KartuWarna({ ke, e, label, nilai, sub, sub2, lebar, tinggi, kanan = null }) {
  const t = useTema()
  const m = useMetrik()
  const w = useWarna()
  const lebarNilai = lebar - 32 - (kanan ? 70 : 0)
  return (
    <Stiker style={{ width: lebar, height: tinggi }} isi={w.kartu(ke)} isiStyle={{ paddingVertical: 12, paddingHorizontal: 14, justifyContent: 'space-between' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <LencanaIkon e={e} ukuran={20} isi="#FFFFFF" warnaIkon="#151515" bayang={0} />
        <Kicker s={8} c={w.teksKartu} style={{ marginLeft: 7, flexShrink: 1, letterSpacing: 1 }}>{label}</Kicker>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {kanan}
        <View style={{ flexShrink: 1, marginLeft: kanan ? 10 : 0 }}>
          <T pas w={800} s={ukuranPas(String(nilai), m.angka, lebarNilai, 24, 11)} c={w.teksKartu} style={{ lineHeight: 1.1 }}>{nilai}</T>
          {kanan && sub ? <T s={8.4} c={w.redupKartu} style={{ marginTop: 2 }}>{sub}</T> : null}
        </View>
      </View>
      <View>
        {!kanan && sub ? <T s={8.4} c={w.redupKartu} style={{ lineHeight: 1.3 }}>{sub}</T> : null}
        {sub2 ? <T s={8.4} c={w.redupKartu} style={{ lineHeight: 1.3 }}>{sub2}</T> : null}
      </View>
    </Stiker>
  )
}

function JudulKartu({ e, teks, kanan }) {
  const t = useTema()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
      <LencanaIkon e={e} ukuran={20} bayang={0} />
      <Kicker s={8.6} c={t.tinta} style={{ marginLeft: 7, letterSpacing: 1.2 }}>{teks}</Kicker>
      <View style={{ flexGrow: 1 }} />
      {kanan ? <T s={8} c={t.redup}>{kanan}</T> : null}
    </View>
  )
}

/** Grafik batang omset per minggu (USD) + garis target per minggu. */
function GrafikMinggu({ data, targetMinggu, kini, lebar, tinggi }) {
  const t = useTema()
  const w = useWarna()
  const nilai = data.omset.perMinggu ?? []
  const n = Math.max(1, nilai.length)
  const atas = Math.max(...nilai, targetMinggu ?? 0, 1) * 1.18
  const sumbuBawah = 30, ruangAtas = 16
  const tinggiBilah = tinggi - sumbuBawah - ruangAtas
  const kolom = lebar / n
  const lebarBatang = Math.min(64, kolom * 0.56)
  const yTarget = targetMinggu > 0 ? ruangAtas + tinggiBilah * (1 - targetMinggu / atas) : null
  return (
    <View style={{ width: lebar, height: tinggi, position: 'relative' }}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: ruangAtas + tinggiBilah, height: 2, backgroundColor: w.garis }} />
      {nilai.map((v, i) => {
        const h = v > 0 ? Math.max(4, (v / atas) * tinggiBilah) : 0
        const x = kolom * i + (kolom - lebarBatang) / 2
        const mg = data.minggu[i]
        return (
          <React.Fragment key={i}>
            {v > 0 ? (
              <View style={{ position: 'absolute', left: x - 10, width: lebarBatang + 20, top: ruangAtas + tinggiBilah - h - 13, alignItems: 'center' }}>
                <T w={800} s={8.6} c={t.tinta}>{usdRingkas(v)}</T>
              </View>
            ) : null}
            {h > 0 ? (
              <View style={{ position: 'absolute', left: x, width: lebarBatang, top: ruangAtas + tinggiBilah - h, height: h, backgroundColor: w.isi(i), borderWidth: t.bersih ? 0 : 2, borderColor: w.garis, borderTopLeftRadius: 8, borderTopRightRadius: 8 }} />
            ) : null}
            <View style={{ position: 'absolute', left: kolom * i, width: kolom, top: ruangAtas + tinggiBilah + 5, alignItems: 'center' }}>
              <T f="judul" w={i === kini ? 700 : 600} s={9} c={i === kini ? t.tinta : t.redup}>{`Minggu ${mg?.nomor ?? i + 1}`}</T>
              <T s={7.4} c={t.redup}>{mg?.label ?? ''}</T>
            </View>
          </React.Fragment>
        )
      })}
      {yTarget != null ? (
        <>
          <Svg width={lebar} height={4} style={{ position: 'absolute', left: 0, top: yTarget - 2 }}>
            <Line x1={0} y1={2} x2={lebar} y2={2} stroke={t.tinta} strokeWidth={1.4} strokeDasharray="5 4" />
          </Svg>
          <View style={{ position: 'absolute', right: 0, top: yTarget - 14 }}>
            <T w={700} s={8} c={t.tinta}>{`Target per minggu ${usdRingkas(targetMinggu)}`}</T>
          </View>
        </>
      ) : null}
    </View>
  )
}

/** Donat komposisi kas & ekuitas + keterangan. */
function DonatKas({ bagian, total, lebar, tinggi }) {
  const t = useTema()
  const w = useWarna()
  const d = Math.min(150, tinggi - 10)
  const c = d / 2, r = c - 16
  let sudut = 0
  const busurList = bagian.map((b, i) => {
    const a0 = sudut, a1 = sudut + (b.jumlah / total) * 2 * Math.PI
    sudut = a1
    return { ...b, a0, a1, warna: w.isi(i) }
  })
  const lebarKet = lebar - d - 16
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', height: tinggi }}>
      <View style={{ width: d, height: d, position: 'relative' }}>
        <Svg width={d} height={d}>
          {busurList.length === 1 ? <Circle cx={c} cy={c} r={r} stroke={busurList[0].warna} strokeWidth={24} fill="none" />
            : busurList.map((b, i) => (b.a1 - b.a0 > 0.001 ? <Path key={i} d={busur(c, c, r, b.a0, b.a1)} stroke={b.warna} strokeWidth={24} fill="none" /> : null))}
          {t.bersih ? null : <Circle cx={c} cy={c} r={r + 12} stroke={w.garis} strokeWidth={2} fill="none" />}
          {t.bersih ? null : <Circle cx={c} cy={c} r={r - 12} stroke={w.garis} strokeWidth={2} fill="none" />}
        </Svg>
        <View style={{ position: 'absolute', left: 0, right: 0, top: c - 8, alignItems: 'center' }}>
          <T pas w={800} s={ukuranPas(rpRingkas(total), 'jakarta-800', (r - 14) * 2, 12, 7)} c={t.tinta}>{rpRingkas(total)}</T>
        </View>
      </View>
      <View style={{ width: lebarKet, marginLeft: 16 }}>
        {busurList.map((b, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', marginTop: i ? 7 : 0 }}>
            <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: b.warna, borderWidth: t.bersih ? 0 : 1.5, borderColor: w.garis, marginRight: 7 }} />
            <T s={9.4} c={t.teks} style={{ flexGrow: 1, flexShrink: 1 }}>{b.label}</T>
            <T w={800} s={9.4} c={t.tinta} style={{ marginLeft: 6 }}>{rpRingkas(b.jumlah)}</T>
          </View>
        ))}
      </View>
    </View>
  )
}

// ── Halaman 1: Ringkasan Kinerja Mingguan ───────────────────────────────
export function HalamanRingkasan({ data, kustom, bersama }) {
  const t = useTema()
  const w = useWarna()
  const o = data.omset
  const k = data.keuangan
  const r = data.ringkasan ?? {}
  const kini = mingguAcuan(data)
  const mg = data.minggu[kini]
  const omsetMinggu = o.perMinggu?.[kini] ?? 0
  const target = r.targetUsd > 0 ? r.targetUsd : null
  const persen = target ? o.totalUsd / target : 0
  const sisa = target ? Math.max(0, target - o.totalUsd) : null
  const danaLain = jumlahDanaLain(kustom?.danaLain)
  const totalDanaLain = danaLain.reduce((a, b) => a + b.jumlah, 0)
  const equity = k.kas ? k.kas.total + totalDanaLain : (totalDanaLain || null)
  const biaya = data.forecasting.totalPengeluaran
  const bulanNama = data.labelBulan.split(' ')[0]

  // Komposisi: rekening & dana luar kas (saldo > 0) + dana lain isian pembuat; maksimal 5 baris.
  let bagian = [
    ...(k.rekening ?? []).map(x => ({ label: x.nama, jumlah: Math.round(x.saldo) })),
    ...danaLain.map(x => ({ label: x.label, jumlah: x.jumlah })),
  ].filter(x => x.jumlah > 0).sort((a, b) => b.jumlah - a.jumlah)
  if (bagian.length > 5) {
    const sisaBagian = bagian.slice(4)
    bagian = [...bagian.slice(0, 4), { label: `Lainnya (${sisaBagian.length} sumber)`, jumlah: sisaBagian.reduce((a, b) => a + b.jumlah, 0) }]
  }
  const totalBagian = bagian.reduce((a, b) => a + b.jumlah, 0)

  const kartuW = (ISI_W - 3 * JARAK) / 4
  const kartuH = 112
  const grafikW = 500
  const donatW = ISI_W - grafikW - JARAK - 6
  const bawahH = ISI_H - 56 - kartuH - JARAK - 6
  return (
    <HalamanIsi bagian="Ringkasan Kinerja" {...bersama}>
      <JudulHalaman judul="Ringkasan Kinerja Mingguan" sorot={mg ? `Minggu ${mg.nomor}, ${mg.label}` : data.labelBulan} ukuran={30} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <KartuWarna ke={0} e="💰" label="Omset Minggu Ini" nilai={usd(omsetMinggu)} lebar={kartuW} tinggi={kartuH}
          sub={mg ? `Minggu ${mg.nomor} (${mg.label})` : null} sub2={`Total ${bulanNama}: ${usd(o.totalUsd)}`} />
        <KartuWarna ke={1} e="🎯" label="Capaian Target Bulanan" nilai={target ? usdRingkas(target) : '—'} lebar={kartuW} tinggi={kartuH}
          sub={target ? (sisa > 0 ? `Sisa target ${usdRingkas(sisa)}` : 'Target tercapai') : 'Target belum diisi'}
          sub2={target ? `Omset ${bulanNama}: ${usd(o.totalUsd)}` : 'Isi target di Daily Sheet'}
          kanan={target ? (
            <View style={{ width: 58, height: 58, position: 'relative' }}>
              <Cincin persen={persen} ukuran={58} warna={t.warnaKartu ? '#151515' : t.palet.aksen} alas="#FFFFFF" garis={w.garis} />
              <View style={{ position: 'absolute', left: 0, right: 0, top: 22, alignItems: 'center' }}>
                <T w={800} s={10} c={w.teksKartu}>{`${Math.round(persen * 100)}%`}</T>
              </View>
            </View>
          ) : null} />
        <KartuWarna ke={2} e="🏦" label="Kas dan Ekuitas" nilai={equity != null ? rp(equity) : '—'} lebar={kartuW} tinggi={kartuH}
          sub={equity != null ? 'Posisi awal bulan' : 'Belum ada data kas'}
          sub2={k.estKasAkhir != null ? `Estimasi akhir bulan ${rpRingkas(k.estKasAkhir + totalDanaLain)}` : null} />
        <KartuWarna ke={3} e="🧾" label="Biaya Bulan Ini" nilai={rp(biaya)} lebar={kartuW} tinggi={kartuH}
          sub="Sesuai Financial Forecasting" sub2={`CPM ${rpRingkas(data.forecasting.totalCpm)} + tambahan ${rpRingkas(data.forecasting.totalTambahan)}`} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: JARAK + 4 }}>
        <Stiker style={{ width: grafikW, height: bawahH }} isiStyle={{ paddingVertical: 12, paddingHorizontal: 16 }}>
          <JudulKartu e="📈" teks="Omset per Minggu (USD)" kanan={o.sumber === 'daily-sheet' ? 'Sumber: Daily Sheet (uang masuk)' : `Sumber: laporan omset mingguan ${bulanNama}`} />
          {(o.perMinggu ?? []).some(v => v > 0) ? (
            <GrafikMinggu data={data} targetMinggu={target ? target / Math.max(1, data.minggu.length) : null} kini={kini} lebar={grafikW - 36} tinggi={bawahH - 54} />
          ) : (
            <View style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center' }}><T s={10} c={t.redup}>Belum ada omset bulan ini.</T></View>
          )}
        </Stiker>
        <Stiker style={{ width: donatW, height: bawahH }} isiStyle={{ paddingVertical: 12, paddingHorizontal: 16 }}>
          <JudulKartu e="🗂" teks="Komposisi Kas dan Ekuitas" />
          {totalBagian > 0 ? (
            <DonatKas bagian={bagian} total={totalBagian} lebar={donatW - 36} tinggi={bawahH - 54} />
          ) : (
            <View style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center' }}><T s={10} c={t.redup}>Belum ada saldo Sumber Dana.</T></View>
          )}
        </Stiker>
      </View>
    </HalamanIsi>
  )
}

const STATUS = [
  { id: 'WAITLIST', label: 'Antrean' },
  { id: 'WIP', label: 'Proses' },
  { id: 'REVISI', label: 'Revisi' },
  { id: 'DONE', label: 'Selesai' },
]

// ── Halaman 2: Kinerja Omset per Akun ───────────────────────────────────
export function HalamanAkun({ data, kustom, bersama }) {
  const t = useTema()
  const w = useWarna()
  const m = useMetrik()
  const r = data.ringkasan ?? {}
  const dariSheet = (r.akun ?? []).length > 0
  let akun = dariSheet
    ? r.akun.map(a => ({ nama: a.nama, platform: a.platform, usd: a.usd, order: a.order }))
    : (data.omset.baris ?? []).map(b => ({ nama: b.akun ?? b.marketLabel, platform: null, usd: b.totalUsd, order: null }))
  akun = akun.filter(a => a.usd > 0)
  const total = akun.reduce((a, b) => a + b.usd, 0)
  const MAKS = 6
  if (akun.length > MAKS) {
    const lain = akun.slice(MAKS - 1)
    akun = [...akun.slice(0, MAKS - 1), { nama: `Akun lainnya (${lain.length})`, platform: null, usd: lain.reduce((a, b) => a + b.usd, 0), order: lain.reduce((a, b) => a + (b.order ?? 0), 0) || null, gabungan: true }]
  }
  const teratas = akun.find(a => !a.gabungan) ?? null
  const tertinggi = Math.max(...akun.map(a => a.usd), 1)
  const catatan = String(kustom?.catatan ?? '').trim()
  const st = r.statusOrder ?? null
  const adaStatus = st && STATUS.some(s => st[s.id] > 0)

  const kiriW = 500
  const kananW = ISI_W - kiriW - JARAK - 6
  const catatanH = catatan ? 50 : 0
  const atasH = ISI_H - 56 - (catatan ? catatanH + JARAK + 4 : 0) - 6
  const rowH = akun.length ? Math.min(56, (atasH - 54) / akun.length) : 40
  const lebarNama = kiriW - 36 - 90
  return (
    <HalamanIsi bagian="Kinerja Omset per Akun" {...bersama}>
      <JudulHalaman judul="Kinerja Omset per Akun" sorot={data.labelBulan} ukuran={30} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Stiker style={{ width: kiriW, height: atasH }} isiStyle={{ paddingVertical: 12, paddingHorizontal: 16 }}>
          <JudulKartu e="🏆" teks="Omset Bulan Berjalan per Akun (USD)" kanan={dariSheet ? 'Sumber: Daily Sheet (uang masuk)' : 'Sumber: laporan omset mingguan'} />
          {akun.length ? akun.map((a, i) => (
            <View key={i} style={{ height: rowH, justifyContent: 'center' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                <View style={{ width: 17, height: 17, borderRadius: 9, backgroundColor: i < 3 && !a.gabungan ? w.isi(i) : t.kartuSelang, borderWidth: t.bersih ? 1 : 1.5, borderColor: w.garis, alignItems: 'center', justifyContent: 'center', marginRight: 7 }}>
                  <T w={800} s={8} c="#151515">{a.gabungan ? '+' : String(i + 1)}</T>
                </View>
                <T pas w={700} s={ukuranPas(a.nama + (a.platform ? `  ${a.platform}` : ''), m.judul700, lebarNama, 10.5, 8)} c={t.tinta} style={{ flexShrink: 1 }}>{a.nama}</T>
                {a.platform ? <T s={8.4} c={t.redup} style={{ marginLeft: 6 }}>{a.platform}</T> : null}
                <View style={{ flexGrow: 1 }} />
                {a.order ? <T s={8} c={t.redup} style={{ marginRight: 8 }}>{`${a.order} order`}</T> : null}
                <T w={800} s={10.5} c={t.tinta}>{usd(a.usd)}</T>
              </View>
              <View style={{ height: Math.min(14, rowH * 0.28), borderRadius: 7, borderWidth: t.bersih ? 1 : 1.5, borderColor: t.bersih ? t.garis : w.garis, backgroundColor: t.kartu, overflow: 'hidden' }}>
                <View style={{ width: `${Math.max(2, (a.usd / tertinggi) * 100)}%`, height: '100%', backgroundColor: w.isi(i + 1) }} />
              </View>
            </View>
          )) : (
            <View style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center' }}><T s={10} c={t.redup}>Belum ada omset bulan ini.</T></View>
          )}
        </Stiker>
        <View style={{ width: kananW, height: atasH, justifyContent: 'space-between' }}>
          <Stiker isi={t.isiTinta} garis={t.isiTinta} style={{ height: adaStatus ? atasH - JARAK - 4 - 104 : atasH }} isiStyle={{ paddingVertical: 14, paddingHorizontal: 16, justifyContent: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <LencanaIkon e="⭐" ukuran={20} isi={t.sorot} warnaIkon="#151515" bayang={0} />
              <Kicker s={8.4} c={t.teksDiTinta} style={{ marginLeft: 7, letterSpacing: 1.1, flexShrink: 1 }}>Akun dengan Kontribusi Tertinggi</Kicker>
            </View>
            {teratas ? (
              <>
                <T pas f="judul" w={700} s={ukuranPas(teratas.nama, m.judul700, kananW - 36, 28, 13)} c={t.warnaKartu ? t.sorot : t.teksDiTinta} style={{ marginTop: 8, lineHeight: 1.05 }}>{teratas.nama}</T>
                <T s={9} c={t.teksDiTintaRedup} style={{ marginTop: 4 }}>
                  {`${total > 0 ? Math.round((teratas.usd / total) * 100) : 0}% dari total omset akun (${usd(teratas.usd)})${teratas.order ? `, ${teratas.order} order` : ''}`}
                </T>
              </>
            ) : <T s={9.5} c={t.teksDiTintaRedup} style={{ marginTop: 8 }}>Belum ada data omset per akun.</T>}
          </Stiker>
          {adaStatus ? (
            <Stiker style={{ height: 104 }} isiStyle={{ paddingVertical: 12, paddingHorizontal: 16 }}>
              <JudulKartu e="🎨" teks="Status Order" kanan="Daily Sheet" />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 }}>
                {STATUS.map((s, i) => (
                  <View key={s.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 5, paddingHorizontal: 11, borderRadius: 16, borderWidth: t.bersih ? 1 : 1.5, borderColor: t.bersih ? t.garis : w.garis, backgroundColor: w.kartu(i === 0 ? 2 : i === 1 ? 0 : i === 2 ? 1 : 3), marginRight: 7, marginBottom: 7 }}>
                    <T w={800} s={12} c={w.teksKartu}>{String(st[s.id] ?? 0)}</T>
                    <T f="judul" w={600} s={10} c={w.teksKartu} style={{ marginLeft: 5 }}>{s.label}</T>
                  </View>
                ))}
              </View>
            </Stiker>
          ) : null}
        </View>
      </View>
      {catatan ? (
        <Stiker isi={w.kartu(1)} style={{ marginTop: JARAK + 4, height: catatanH }} isiStyle={{ paddingVertical: 8, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center' }}>
          <LencanaIkon e="💬" ukuran={20} isi="#FFFFFF" warnaIkon="#151515" bayang={0} />
          <T f="judul" w={700} s={11} c={w.teksKartu} style={{ marginLeft: 8, marginRight: 12 }}>Catatan Koordinator</T>
          <T s={9.6} c={w.teksKartu} style={{ flexShrink: 1, lineHeight: 1.3 }}>{catatan.slice(0, 260)}</T>
        </Stiker>
      ) : null}
    </HalamanIsi>
  )
}
