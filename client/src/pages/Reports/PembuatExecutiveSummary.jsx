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
import { Langkah } from './PilihanTampilan'
import { ambilDataMingguan, unduhBlob } from '../../components/laporan/buatProgressReport'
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
  const ff = (r.forecasting?.kelompok ?? []).flatMap(g => g.baris.map(b => ({ label: b.label, jumlah: b.jumlah })))
  const jumlahFf = ff.reduce((a, b) => a + (b.jumlah ?? 0), 0)
  return {
    id: r.unit.id, nama: String(r.unit.nama).trim(), niche: r.unit.bidangUsaha ?? null, market: r.unit.market ?? null,
    omsetUsd: r.omset?.totalUsd ?? 0, omsetIdr: r.omset?.totalIdr ?? 0,
    kas: r.keuangan?.kas?.bank ?? 0, ekuitas: r.keuangan?.kas?.total ?? 0, cpm: r.forecasting?.totalCpm ?? 0,
    pengeluaran: ff.length ? jumlahFf : (r.forecasting?.totalPengeluaran ?? 0), ff,
    riwayat: (r.omset?.riwayat ?? []).slice(-4).map(m => ({ label: SINGKAT[m.bulan - 1], idr: m.idr ?? 0 })),
    tim: (r.tim ?? []).map(t => t.userId),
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
      if (!peta.has(k)) peta.set(k, { kunci: k, nama: u.organisasi.nama, unit: [] })
      peta.get(k).unit.push(u)
    }
    return [...peta.values()]
  }, [data])
  const [kunciOrg, setKunciOrg] = useState(null)
  const [bulan, setBulan] = useState(lalu.getMonth() + 1), [tahun, setTahun] = useState(lalu.getFullYear())
  const [rinciGaji, setRinciGaji] = useState(false)
  const [hasil, setHasil] = useState({}) // studioId -> { r } | { galat }
  const [tokohServer, setTokohServer] = useState(null)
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
  const [tokoh, setTokoh] = useState(null), [halaman, setHalaman] = useState({}), [pesan, setPesan] = useState(PESAN_BAWAAN), [foto, setFoto] = useState(null)
  useEffect(() => {
    if (!kunciOrg) return
    setUrutan(baca(kunciSimpan('urutan'), [])); setKeluar(baca(kunciSimpan('keluar'), []))
    setTokoh(baca(kunciSimpan('tokoh'), null)); setHalaman(baca(kunciSimpan('halaman'), {}))
    setPesan(baca(kunciSimpan('pesan'), PESAN_BAWAAN)); setFoto(baca(kunciSimpan('foto'), null))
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
      .then(res => { if (!batal) setTokohServer(res.data.data.tokoh) })
      .catch(() => { if (!batal) setTokohServer([]) })
    return () => { batal = true }
  }, [o])
  const fotoServer = useMemo(() => new Map((tokohServer ?? []).map(t => [t.userId, t.foto])), [tokohServer])
  // Daftar tokoh: yang tersimpan, atau bawaan dari server (Mentor + Pilar Pendamping tercentang, Koordinator tidak).
  const daftarTokoh = useMemo(() => tokoh ?? (tokohServer ?? []).map(t => ({ kunci: t.userId, userId: t.userId, nama: t.nama, peran: t.peran, aktif: t.peran !== 'Koordinator', fotoManual: null })), [tokoh, tokohServer])
  const ubahTokoh = (v) => ingat('tokoh', setTokoh)(v)
  const ubahSatu = (i, k, v) => ubahTokoh(daftarTokoh.map((t, j) => (j === i ? { ...t, [k]: v } : t)))
  const geserTokoh = (i, arah) => { const a = [...daftarTokoh], j = i + arah; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; ubahTokoh(a) }
  const tokohPdf = daftarTokoh.filter(t => t.aktif && t.nama?.trim()).slice(0, 8)
    .map(t => ({ nama: t.nama.trim(), peran: t.peran?.trim() ?? '', foto: t.fotoManual ?? (t.userId ? fotoServer.get(t.userId) : null) ?? null }))

  const semuaDimuat = o && o.unit.every(u => hasil[u.id])
  const studio = masuk.map(u => hasil[u.id]?.r).filter(Boolean).map(ringkasStudio)
  const labelBulan = `${NAMA_BULAN[bulan - 1]} ${tahun}`
  const dataPdf = useMemo(() => {
    if (!o) return null
    const jml = (k) => studio.reduce((a, x) => a + (x[k] ?? 0), 0)
    const orang = new Set([...studio.flatMap(x => x.tim), ...daftarTokoh.filter(t => t.aktif && t.userId).map(t => t.userId)])
    return {
      circle: o.nama, labelBulan, bulanNama: NAMA_BULAN[bulan - 1], bulanPendek: `${SINGKAT[bulan - 1]} ${tahun}`, labelKaki: labelBulan.toUpperCase(),
      total: { kas: jml('kas'), ekuitas: jml('ekuitas'), cpm: jml('cpm'), studio: studio.length, anggota: orang.size, omsetUsd: Math.round(jml('omsetUsd') * 100) / 100, omsetIdr: jml('omsetIdr') },
      studio,
    }
  }, [o, JSON.stringify(studio), daftarTokoh, bulan, tahun]) // eslint-disable-line react-hooks/exhaustive-deps

  const kunci = JSON.stringify({ k: kunciOrg, bulan, tahun, rinciGaji, s: studio.map(x => [x.id, x.omsetUsd, x.pengeluaran, x.ff.length]), t: tokohPdf.map(t => [t.nama, t.peran, t.foto?.length ?? 0]), h: halaman, p: pesan, f: foto?.length ?? 0 })
  const susun = async () => {
    const [{ pdf }, { default: ExecutiveSummaryPDF }] = await Promise.all([import('@react-pdf/renderer'), import('../../components/laporan/ExecutiveSummaryPDF')])
    const blob = await pdf(<ExecutiveSummaryPDF data={dataPdf} tokoh={tokohPdf} foto={foto} pesan={pesan.trim()} halaman={halaman} />).toBlob()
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

  const pilihFotoSampul = async (e) => {
    const f = e.target.files?.[0]; e.target.value = ''
    if (!f) return
    try { ingat('foto', setFoto)(await kecilkanFoto(f, 1600)) } catch (err) { setGalat(err.message) }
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

          <Langkah no={5} judul="Sampul & penutup" ket="Foto sampul dipilih dari perangkatmu dan hanya dipakai di PDF ini.">
            <div style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                {foto && <img src={foto} alt="Foto sampul" style={{ width: 150, height: 80, objectFit: 'cover', borderRadius: 10 }} />}
                <label className="btn btn-ghost" style={{ cursor: 'pointer' }}>{foto ? 'Ganti foto sampul' : 'Pilih foto sampul'}<input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pilihFotoSampul} /></label>
                {foto && <button type="button" className="btn btn-ghost" onClick={() => ingat('foto', setFoto)(null)}>Hapus foto</button>}
              </div>
              <label style={{ display: 'grid', gap: 6 }}>
                <span className="pl-catatan">Kalimat di halaman Terima Kasih</span>
                <input className="form-input" value={pesan} maxLength={160} onChange={e => ingat('pesan', setPesan)(e.target.value)} />
              </label>
            </div>
          </Langkah>

          <Langkah no={6} judul="Halaman yang dicetak" ket="Sampul, pembatas, dan Terima Kasih selalu ada.">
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
            cadangan={<div className="pl-muat" style={{ aspectRatio: '16 / 9', justifyContent: 'center' }}><span className="spinner" /> Menyiapkan data studio…</div>} />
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
