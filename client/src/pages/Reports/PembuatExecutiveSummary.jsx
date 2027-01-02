// ─────────────────────────────────────────────────────────────────────────
// PEMBUAT EXECUTIVE SUMMARY (16 Des 2026, permintaan Kepala Circle Karsa): tampilan sama dengan pembuat Weekly Report
// (pilihan di kiri, Pratinjau Langsung di kanan), isi mengikuti PDF Executive Summary Oktober 2026.
// Langkah: 1 Circle · 2 Periode · 3 Studio yang masuk (urutan bisa diatur) · 4 Leader & Key Person · 5 Sampul & penutup ·
// 6 Halaman yang dicetak. Angka per studio diambil dari data Weekly Report studio itu (GET /api/reports/mingguan,
// ringkas), jadi sama persis dengan Weekly Report. Pilihan diingat di peramban ini; foto tidak diunggah ke server.
// ─────────────────────────────────────────────────────────────────────────
import { useEffect, useMemo, useRef, useState } from 'react'
import api from '../../services/api'
import { useApi } from '../../hooks/useApi'
import { formatRp } from '../../utils/format'
import PratinjauLangsung from './PratinjauLangsung'
import PilihanTampilan, { Langkah, gayaDari } from './PilihanTampilan'
import SampulMini from '../../components/laporan/SampulMini'
import { ambilDataMingguan, unduhBlob, pilihanTerakhir } from '../../components/laporan/buatProgressReport'
import { GAYA_FOTO, GAYA_BAWAAN, temaEfektif, cssFont, warnaHurufHex, skalaUkuran } from '../../components/laporan/gayaLatar'
import { EKOSISTEM, EKOSISTEM_NAMA_PANJANG } from '../../config/ekosistem'
import './pembuat-laporan.css'

const NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const SINGKAT = ['JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN', 'JUL', 'AGS', 'SEP', 'OKT', 'NOV', 'DES']
const HALAMAN = [
  { id: 'progres', label: 'Progres & Kondisi' },
  { id: 'tokoh', label: 'Leader & Key Person' },
  { id: 'omsetKas', label: 'Omset & Kas' },
  { id: 'studio', label: 'Studio Report (satu halaman per studio)' },
  { id: 'ff', label: 'Financial Forecasting (daftar pengeluaran per studio)' },
]
const PESAN_BAWAAN = 'Mohon bimbingannya!'
const ID_KELOMPOK = ['THP', 'SUPPORT', 'SUBSCRIPTION', 'LAINNYA', 'SHU', 'TAMBAHAN']

const baca = (k, awal) => { try { const v = JSON.parse(localStorage.getItem(k) ?? 'null'); return v ?? awal } catch { return awal } }
const simpan = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* penyimpanan penuh / mode privat */ } }

// Foto dari perangkat diperkecil dulu supaya PDF ringan dan muat disimpan di peramban.
function kecilkanFoto(file, maks) {
  return new Promise((ok, gagal) => {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { gagal(new Error('Foto harus JPG atau PNG')); return }
    const img = new Image(), url = URL.createObjectURL(file)
    img.onload = () => {
      const s = Math.min(1, maks / Math.max(img.width, img.height))
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.82))
    }
    img.onerror = () => { URL.revokeObjectURL(url); gagal(new Error('Foto tidak bisa dibaca')) }
    img.src = url
  })
}

/** Ringkas data Weekly Report satu studio jadi bahan Executive Summary. */
function ringkasStudio(r) {
  const kelompokAsal = r.forecasting?.kelompok ?? []
  const ff = kelompokAsal.flatMap(g => g.baris.map(b => ({ label: b.label, jumlah: b.jumlah })))
  const jumlahFf = ff.reduce((a, b) => a + (b.jumlah ?? 0), 0)
  // Kelompok Financial Forecasting Weekly Report → kolom rincian (warna per jenis, sama dengan Monthly Report).
  const kelompok = kelompokAsal.filter(g => g.baris.length).map(g => ({
    id: ID_KELOMPOK.includes(g.jenis) ? g.jenis : 'LAINNYA', label: g.judul,
    subtotal: g.baris.reduce((a, b) => a + (b.jumlah ?? 0), 0), isi: g.baris.map(b => ({ label: b.label, jumlah: b.jumlah })),
  }))
  return {
    id: r.unit.id, nama: String(r.unit.nama).trim(), niche: r.unit.bidangUsaha ?? null, market: r.unit.market ?? null,
    omsetUsd: r.omset?.totalUsd ?? 0, omsetIdr: r.omset?.totalIdr ?? 0,
    kas: r.keuangan?.kas?.bank ?? 0, ekuitas: r.keuangan?.kas?.total ?? 0, cpm: r.forecasting?.totalCpm ?? 0,
    pengeluaran: ff.length ? jumlahFf : (r.forecasting?.totalPengeluaran ?? 0), ff, kelompok,
    gajiDigabung: !r.forecasting?.gajiDirinci && kelompokAsal.some(g => g.jenis === 'THP'),
    riwayat: (r.omset?.riwayat ?? []).map(m => ({ bulan: m.bulan, tahun: m.tahun, idr: m.idr ?? 0, usd: m.usd ?? 0 })),
    logoCircle: r.lingkup?.logoUrl ?? null,
    // Total Tim Member (16 Des 2026, Kepala Circle): Koordinator, Secondline, Admin, Talent (Kader/Karyawan). Magang dihitung terpisah.
    tim: (r.tim ?? []).filter(t => t.label !== 'Magang').map(t => t.userId),
    magang: (r.tim ?? []).filter(t => t.label === 'Magang').map(t => t.userId),
  }
}

export default function PembuatExecutiveSummary() {
  const { data, loading, error } = useApi('/api/reports/mingguan/unit')
  const kini = useMemo(() => new Date(), [])
  const lalu = new Date(kini.getFullYear(), kini.getMonth() - 1, 1)
  // Organisasi (circle / rumah usaha) dari daftar unit yang boleh dibuatkan laporan.
  const org = useMemo(() => {
    const peta = new Map()
    for (const u of data?.unit ?? []) {
      if (!u.organisasi) continue
      const k = `${u.organisasi.jenis}:${u.organisasi.id}`
      if (!peta.has(k)) peta.set(k, { kunci: k, nama: u.organisasi.nama, slotWarna: u.organisasi.slotWarna ?? 1, situs: u.organisasi.situs ?? null, unit: [] })
      peta.get(k).unit.push(u)
    }
    return [...peta.values()]
  }, [data])
  const [kunciOrg, setKunciOrg] = useState(null)
  const [bulan, setBulan] = useState(lalu.getMonth() + 1), [tahun, setTahun] = useState(lalu.getFullYear())
  const [rinciGaji, setRinciGaji] = useState(false)
  const [hasil, setHasil] = useState({}) // studioId -> { r } | { galat }
  const [tokohServer, setTokohServer] = useState(null), [perStudio, setPerStudio] = useState({})
  const [galat, setGalat] = useState(null), [proses, setProses] = useState(false)
  const hasilTerakhir = useRef(null)

  useEffect(() => {
    if (kunciOrg || !org.length) return
    const milik = data?.unit?.find(u => u.id === data?.bawaan)?.organisasi
    setKunciOrg(milik ? `${milik.jenis}:${milik.id}` : org[0].kunci)
  }, [org, data, kunciOrg])
  const o = org.find(x => x.kunci === kunciOrg) ?? null

  // Pilihan yang diingat per circle: urutan & studio yang dikeluarkan, daftar tokoh, halaman, pesan, foto sampul.
  const kunciSimpan = (n) => `exsum2:${kunciOrg}:${n}`
  const [urutan, setUrutan] = useState([]), [keluar, setKeluar] = useState([])
  const [tokoh, setTokoh] = useState(null), [halaman, setHalaman] = useState({}), [pesan, setPesan] = useState(PESAN_BAWAAN)
  // Tema, huruf, warna & ukuran ikut pilihan Weekly Report; latar sampul & foto ikut Monthly Report (tingkat circle).
  const [tampilan, setTampilan] = useState(() => {
    const mg = pilihanTerakhir(null, 'mingguan'), pr = pilihanTerakhir()
    return { tema: mg.tema, font: mg.font, ukuran: mg.ukuran, warna: mg.warna, warnaKustom: mg.warnaKustom, tataFoto: pr.tataFoto, gayaLatar: pr.gayaLatar, pakaiFoto: pr.pakaiFoto, foto: null }
  })
  const gaya = gayaDari(tampilan)
  const temaEf = temaEfektif(tampilan.tema, o?.situs)
  useEffect(() => {
    if (!kunciOrg) return
    setUrutan(baca(kunciSimpan('urutan'), [])); setKeluar(baca(kunciSimpan('keluar'), []))
    setTokoh(baca(kunciSimpan('tokoh'), null)); setHalaman(baca(kunciSimpan('halaman'), {}))
    setPesan(baca(kunciSimpan('pesan'), PESAN_BAWAAN))
  }, [kunciOrg]) // eslint-disable-line react-hooks/exhaustive-deps
  const ingat = (n, setter) => (v) => { setter(v); if (kunciOrg) simpan(kunciSimpan(n), v) }

  const unitUrut = useMemo(() => {
    if (!o) return []
    const pos = (id) => { const i = urutan.indexOf(id); return i < 0 ? 999 : i }
    return [...o.unit].sort((a, b) => pos(a.id) - pos(b.id) || a.nama.localeCompare(b.nama, 'id'))
  }, [o, urutan])
  const geser = (id, arah) => {
    const ids = unitUrut.map(u => u.id), i = ids.indexOf(id), j = i + arah
    if (j < 0 || j >= ids.length) return
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    ingat('urutan', setUrutan)(ids)
  }
  const masuk = unitUrut.filter(u => !keluar.includes(u.id))

  // Data Weekly Report tiap studio di circle ini (paralel, ringkas: tanpa foto & KPI).
  useEffect(() => {
    if (!o) return
    let batal = false
    setHasil({})
    const jeda = setTimeout(() => {
      for (const u of o.unit) {
        ambilDataMingguan({ studioId: u.id, bulan, tahun, rinciGaji, ringkas: true })
          .then(r => { if (!batal) setHasil(h => ({ ...h, [u.id]: { r } })) })
          .catch(e => { if (!batal) setHasil(h => ({ ...h, [u.id]: { galat: e?.response?.data?.message || 'Gagal dimuat' } })) })
      }
    }, 250)
    return () => { batal = true; clearTimeout(jeda) }
  }, [o, bulan, tahun, rinciGaji])

  // Leader & Key Person bawaan (Kepala Circle, Secondline, Koordinator) dengan foto.
  useEffect(() => {
    if (!o) return
    let batal = false
    setTokohServer(null)
    api.get('/api/reports/executive-summary/tokoh', { params: { studioIds: o.unit.map(u => u.id).join(',') } })
      .then(res => { if (!batal) { setTokohServer(res.data.data.tokoh); setPerStudio(res.data.data.perStudio ?? {}) } })
      .catch(() => { if (!batal) setTokohServer([]) })
    return () => { batal = true }
  }, [o])
  // Dana PE & Dana Pengembangan (ekosistem) untuk halaman Progres dan Kondisi — server mengirim null di luar wilayah.
  const [dana, setDana] = useState(null)
  useEffect(() => {
    let batal = false
    setDana(null)
    api.get('/api/reports/executive-summary/dana', { params: { bulan: `${tahun}-${String(bulan).padStart(2, '0')}` } })
      .then(res => { if (!batal) setDana(res.data.data) })
      .catch(() => { if (!batal) setDana({ danaPE: null, danaPengembangan: null }) })
    return () => { batal = true }
  }, [bulan, tahun])
  const fotoServer = useMemo(() => new Map((tokohServer ?? []).map(t => [t.userId, t.foto])), [tokohServer])
  // Daftar tokoh: yang tersimpan, atau bawaan dari server (Mentor + Pilar Pendamping tercentang, Koordinator tidak).
  const daftarTokoh = useMemo(() => tokoh ?? (tokohServer ?? []).map(t => ({ kunci: t.userId, userId: t.userId, nama: t.nama, peran: t.peran, aktif: t.peran !== 'Koordinator', fotoManual: null })), [tokoh, tokohServer])
  const ubahTokoh = (v) => ingat('tokoh', setTokoh)(v)
  const ubahSatu = (i, k, v) => ubahTokoh(daftarTokoh.map((t, j) => (j === i ? { ...t, [k]: v } : t)))
  const geserTokoh = (i, arah) => { const a = [...daftarTokoh], j = i + arah; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; ubahTokoh(a) }
  const tokohPdf = daftarTokoh.filter(t => t.aktif && t.nama?.trim()).slice(0, 8)
    .map(t => ({ nama: t.nama.trim(), label: t.peran?.trim() ?? '', fotoUrl: t.fotoManual ?? (t.userId ? fotoServer.get(t.userId) : null) ?? null }))

  const semuaDimuat = o && o.unit.every(u => hasil[u.id])
  const studio = masuk.map(u => hasil[u.id]?.r).filter(Boolean).map(ringkasStudio)
  const labelBulan = `${NAMA_BULAN[bulan - 1]} ${tahun}`
  const dataPdf = useMemo(() => {
    if (!o) return null
    const jml = (k) => studio.reduce((a, x) => a + (x[k] ?? 0), 0)
    // Koordinator & Secondline yang juga Kepala Circle tidak ada di daftar tim Weekly Report, jadi diambil dari peran studionya.
    const pengurus = studio.flatMap(x => [...(perStudio[x.id]?.koordinator ?? []), ...(perStudio[x.id]?.secondline ?? [])].map(o => o.userId))
    const orang = new Set([...studio.flatMap(x => x.tim), ...pengurus])
    const magang = new Set(studio.flatMap(x => x.magang).filter(id => !orang.has(id)))
    return {
      circle: o.nama, slotWarna: o.slotWarna, logoUrl: studio.find(x => x.logoCircle)?.logoCircle ?? null,
      labelBulan, bulanNama: NAMA_BULAN[bulan - 1], bulanPendek: `${SINGKAT[bulan - 1]} ${tahun}`, namaStudio: studio.map(x => x.nama).join(' · '),
      total: { kas: jml('kas'), ekuitas: jml('ekuitas'), cpm: jml('cpm'), studio: studio.length, anggota: orang.size, magang: magang.size, omsetUsd: Math.round(jml('omsetUsd') * 100) / 100, omsetIdr: jml('omsetIdr'),
        danaPE: dana?.danaPE ?? null, danaPengembangan: dana?.danaPengembangan ?? null, danaPEDari: dana?.danaPEDari ?? null },
      studio,
    }
  }, [o, JSON.stringify(studio), perStudio, bulan, tahun, dana]) // eslint-disable-line react-hooks/exhaustive-deps

  const kunci = JSON.stringify({ d: dana, k: kunciOrg, bulan, tahun, rinciGaji, s: studio.map(x => [x.id, x.omsetUsd, x.pengeluaran, x.ff.length]), t: tokohPdf.map(t => [t.nama, t.label, t.fotoUrl?.length ?? 0]), h: halaman, p: pesan, v: { ...tampilan, foto: tampilan.foto?.length ?? 0 } })
  const susun = async () => {
    const [{ pdf }, { default: ExecutiveSummaryPDF }] = await Promise.all([import('@react-pdf/renderer'), import('../../components/laporan/ExecutiveSummaryPDF')])
    const foto = gaya === GAYA_FOTO ? tampilan.foto : null
    const blob = await pdf(<ExecutiveSummaryPDF data={dataPdf} tokoh={tokohPdf} pesan={pesan.trim()} halaman={halaman}
      tema={temaEf} font={tampilan.font} skala={skalaUkuran(tampilan.ukuran)} warnaHuruf={warnaHurufHex(tampilan.warna, temaEf, tampilan.warnaKustom)}
      gaya={gaya === GAYA_FOTO && !foto ? GAYA_BAWAAN : gaya} tataFoto={tampilan.tataFoto} foto={foto} />).toBlob()
    return { blob, namaFile: `${o.nama} - Executive Summary - ${labelBulan}.pdf`.replace(/[\\/:*?"<>|]/g, '') }
  }
  async function unduh() {
    if (!semuaDimuat || proses) return
    setGalat(null); setProses(true)
    try {
      const h = hasilTerakhir.current?.kunci === kunci ? hasilTerakhir.current : await susun()
      unduhBlob(h.blob, h.namaFile)
    } catch (e) { setGalat(e?.message || 'Gagal menyusun PDF') } finally { setProses(false) }
  }

  const pilihFotoTokoh = async (i, e) => {
    const f = e.target.files?.[0]; e.target.value = ''
    if (!f) return
    try { ubahSatu(i, 'fotoManual', await kecilkanFoto(f, 360)) } catch (err) { setGalat(err.message) }
  }
  const tahunPilihan = [kini.getFullYear() - 1, kini.getFullYear()]

  return (
    <section className="card pembuat-laporan">
      <header className="pl-kepala">
        <span className="pl-ikon" aria-hidden>📊</span>
        <div>
          <h2>Executive Summary</h2>
          <p>Slide satu circle satu bulan: kas, ekuitas, CPM, leader, omset & kas per studio, Studio Report, dan Financial Forecasting.</p>
        </div>
      </header>

      <div className="pl-tubuh">
        <div className="pl-kiri">
          <Langkah no={1} judul="Pilih Circle" ket={o ? `${o.nama} · ${o.unit.length} studio` : 'Circle yang kamu pimpin.'}>
            {loading ? <div className="pl-muat"><span className="spinner" /> Memuat…</div>
              : error ? <div className="login-error">Daftar circle gagal dimuat.</div>
              : !org.length ? <p className="pl-pesan">Belum ada circle yang kamu pimpin.</p>
              : (
                <select className="form-input" value={kunciOrg ?? ''} onChange={e => setKunciOrg(e.target.value)} aria-label="Circle">
                  {org.map(x => <option key={x.kunci} value={x.kunci}>{x.nama}</option>)}
                </select>
              )}
          </Langkah>

          <Langkah no={2} judul="Periode" ket={dataPdf && semuaDimuat ? `${studio.length} studio · ${dataPdf.total.anggota} anggota` : 'Biasanya bulan lalu, dikirim tiap awal bulan.'}>
            <div className="pl-periode">
              <select className="form-input" value={bulan} onChange={e => setBulan(Number(e.target.value))} aria-label="Bulan">
                {NAMA_BULAN.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
              <select className="form-input" value={tahun} onChange={e => setTahun(Number(e.target.value))} aria-label="Tahun">
                {tahunPilihan.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              {dataPdf && semuaDimuat && (
                <span className="pl-periode-ringkas">Omset <b>{formatRp(dataPdf.total.omsetIdr)}</b> · Ekuitas <b>{formatRp(dataPdf.total.ekuitas)}</b> · CPM <b>{formatRp(dataPdf.total.cpm)}</b></span>
              )}
            </div>
          </Langkah>

          <Langkah no={3} judul="Studio yang masuk" ket="Centang studio yang ikut dilaporkan. Panah untuk mengatur urutan.">
            {!o ? null : (
              <div className="pl-evaluasi">
                {unitUrut.map((u, i) => {
                  const h = hasil[u.id], x = h?.r ? ringkasStudio(h.r) : null, ikut = !keluar.includes(u.id)
                  return (
                    <div key={u.id} className={`pl-evaluasi-baris${ikut ? '' : ' keluar'}`}>
                      <label className="pl-evaluasi-cek">
                        <input type="checkbox" checked={ikut} aria-label={`${u.nama} masuk laporan`}
                          onChange={e => ingat('keluar', setKeluar)(e.target.checked ? keluar.filter(k => k !== u.id) : [...keluar, u.id])} />
                      </label>
                      <div className="pl-evaluasi-orang">
                        <b>{u.nama}</b>
                        <span className="pl-catatan">
                          {!h ? 'Memuat…' : h.galat ? h.galat : `Omset ${formatRp(x.omsetIdr)} · Pengeluaran ${formatRp(x.pengeluaran)} · ${x.ff.length} pos`}
                        </span>
                      </div>
                      <div className="pl-evaluasi-aksi">
                        <button type="button" className="btn btn-ghost" onClick={() => geser(u.id, -1)} disabled={i === 0} aria-label={`Naikkan ${u.nama}`}>↑</button>
                        <button type="button" className="btn btn-ghost" onClick={() => geser(u.id, 1)} disabled={i === unitUrut.length - 1} aria-label={`Turunkan ${u.nama}`}>↓</button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
            <p className="pl-catatan">Niche dan Market diambil dari data studio. Angka sama dengan Weekly Report tiap studio.</p>
          </Langkah>

          <Langkah no={4} judul="Leader & Key Person" ket="Centang yang tampil (maksimal 8). Nama, peran, dan foto bisa diganti.">
            {tokohServer == null && !tokoh ? <div className="pl-muat"><span className="spinner" /> Memuat…</div> : (
              <div className="pl-evaluasi">
                {daftarTokoh.map((t, i) => {
                  const f = t.fotoManual ?? (t.userId ? fotoServer.get(t.userId) : null)
                  return (
                    <div key={t.kunci ?? i} className={`pl-evaluasi-baris${t.aktif ? '' : ' keluar'}`}>
                      <label className="pl-evaluasi-cek"><input type="checkbox" checked={!!t.aktif} onChange={e => ubahSatu(i, 'aktif', e.target.checked)} aria-label={`${t.nama} tampil`} /></label>
                      <div className="pl-evaluasi-orang">
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                          {f ? <img src={f} alt="" style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 8 }} />
                            : <span style={{ width: 40, height: 40, borderRadius: 8, background: 'var(--bg-input)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 11 }}>foto</span>}
                          <input className="form-input" style={{ flex: '1 1 140px', minWidth: 0 }} value={t.nama} onChange={e => ubahSatu(i, 'nama', e.target.value)} placeholder="Nama" aria-label="Nama" />
                          <input className="form-input" style={{ flex: '1 1 120px', minWidth: 0 }} value={t.peran} onChange={e => ubahSatu(i, 'peran', e.target.value)} placeholder="Peran, mis. Mentor" aria-label="Peran" />
                        </div>
                        <span className="pl-catatan">
                          <label className="pl-tautan" style={{ cursor: 'pointer' }}>Ganti foto<input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => pilihFotoTokoh(i, e)} /></label>
                          {t.fotoManual && <> · <button type="button" className="pl-tautan" onClick={() => ubahSatu(i, 'fotoManual', null)}>Pakai foto profil</button></>}
                          {!t.userId && <> · <button type="button" className="pl-tautan" onClick={() => ubahTokoh(daftarTokoh.filter((_, j) => j !== i))}>Hapus</button></>}
                        </span>
                      </div>
                      <div className="pl-evaluasi-aksi">
                        <button type="button" className="btn btn-ghost" onClick={() => geserTokoh(i, -1)} disabled={i === 0} aria-label="Naikkan">↑</button>
                        <button type="button" className="btn btn-ghost" onClick={() => geserTokoh(i, 1)} disabled={i === daftarTokoh.length - 1} aria-label="Turunkan">↓</button>
                      </div>
                    </div>
                  )
                })}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-ghost" onClick={() => ubahTokoh([...daftarTokoh, { kunci: `m${Date.now()}`, userId: null, nama: '', peran: '', aktif: true, fotoManual: null }])}>+ Tambah orang</button>
                  {tokoh && <button type="button" className="btn btn-ghost" onClick={() => { setTokoh(null); try { localStorage.removeItem(kunciSimpan('tokoh')) } catch { /* abaikan */ } }}>Kembalikan dari data peran</button>}
                </div>
              </div>
            )}
          </Langkah>

          <PilihanTampilan noAwal={5} nilai={tampilan} onUbah={setTampilan}
            kunciFoto={kunciOrg} situs={o?.situs} slotWarna={o?.slotWarna ?? 1} nama={o?.nama ?? 'Nama Circle'} namaFoto={o?.nama} judulDok="Executive Summary" />

          <Langkah no={7} judul="Penutup" ket="Kalimat di bawah TERIMA KASIH.">
            <input className="form-input" value={pesan} maxLength={160} onChange={e => ingat('pesan', setPesan)(e.target.value)} aria-label="Kalimat penutup" />
          </Langkah>

          <Langkah no={8} judul="Halaman yang dicetak" ket="Sampul dan Terima Kasih selalu ada.">
            <div style={{ display: 'grid', gap: 8 }}>
              {HALAMAN.map(h => (
                <label key={h.id} className="pl-centang">
                  <input type="checkbox" checked={halaman[h.id] !== false} onChange={e => ingat('halaman', setHalaman)({ ...halaman, [h.id]: e.target.checked })} />
                  <span>{h.label}</span>
                </label>
              ))}
            </div>
          </Langkah>
        </div>

        <aside className="pl-kanan" aria-label="Pratinjau Executive Summary">
          <PratinjauLangsung kunci={kunci} siap={!!(semuaDimuat && dataPdf && tokohServer)} susun={susun}
            onBlob={(h) => { hasilTerakhir.current = h }}
            judul={`Executive Summary · ${o?.nama ?? ''}`} sub={labelBulan}
            cadangan={<SampulMini gaya={gaya} tema={temaEf} tataFoto={tampilan.tataFoto} font={cssFont(tampilan.font, temaEf)} warnaHuruf={warnaHurufHex(tampilan.warna, temaEf, tampilan.warnaKustom)}
              slotWarna={o?.slotWarna ?? 1} skala={skalaUkuran(tampilan.ukuran)} nama={o?.nama ?? 'Nama Circle'} bulanLabel={labelBulan} jenisLabel="Progress Report"
              kopNama={EKOSISTEM?.nama ?? EKOSISTEM_NAMA_PANJANG} foto={tampilan.foto} />} />
          <ul className="pl-fakta">
            <li><span aria-hidden>🖼️</span> 16:9 siap presentasi</li>
            <li><span aria-hidden>🗓</span> {labelBulan}</li>
          </ul>
          <label className="pl-centang" title="Hanya untuk pengurus. Jangan bagikan dokumen yang memuat gaji anggota.">
            <input type="checkbox" checked={rinciGaji} onChange={e => setRinciGaji(e.target.checked)} />
            <span>Rinci gaji per orang di Financial Forecasting <b>(dokumen internal)</b></span>
          </label>
          {galat && <div className="login-error" role="alert">{galat}</div>}
          <div className="pl-aksi">
            <button type="button" className="btn btn-primary" onClick={unduh} disabled={!semuaDimuat || proses}>
              {proses ? <><span className="spinner" /> Menyusun PDF…</> : <>⬇ Unduh Executive Summary</>}
            </button>
          </div>
          <p className="pl-catatan">Nomor rekening tidak pernah dicetak.</p>
        </aside>
      </div>
    </section>
  )
}
