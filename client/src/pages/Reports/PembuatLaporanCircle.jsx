// ─────────────────────────────────────────────────────────────────────────
// PEMBUAT WEEKLY REPORT CIRCLE (16 Des 2026, permintaan Kepala Circle Karsa: laporan mingguan satu circle untuk mentor,
// acuan PDF "261213 Weekly Report Karsa Circle"). Tampilan = pembuat Weekly Report studio (pilihan kiri, Pratinjau
// Langsung kanan). Langkah: 1 Circle · 2 Periode & minggu · 3 Studio yang masuk · 4 Notes Update & Tim Kerja per studio ·
// 5–6 Tema & sampul · 7 Penutup · 8 Halaman. Angka per studio dari data Weekly Report studio itu (GET /api/reports/mingguan,
// ringkas). Notes & Tim Kerja diingat di peramban ini (per circle; notes per bulan).
// ─────────────────────────────────────────────────────────────────────────
import { useEffect, useMemo, useRef, useState } from 'react'
import api from '../../services/api'
import { useApi } from '../../hooks/useApi'
import { formatRp, formatUSD } from '../../utils/format'
import PratinjauLangsung from './PratinjauLangsung'
import PilihanTampilan, { Langkah, gayaDari } from './PilihanTampilan'
import SampulMini from '../../components/laporan/SampulMini'
import { ambilDataMingguan, unduhBlob, pilihanTerakhir } from '../../components/laporan/buatProgressReport'
import { GAYA_FOTO, GAYA_BAWAAN, temaEfektif, cssFont, warnaHurufHex, skalaUkuran } from '../../components/laporan/gayaLatar'
import { EKOSISTEM, EKOSISTEM_NAMA_PANJANG } from '../../config/ekosistem'
import './pembuat-laporan.css'

const NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const HALAMAN = [
  { id: 'omset', label: 'Omset Studio (per minggu)' },
  { id: 'kas', label: 'Posisi Kas & Ekuitas' },
  { id: 'studio', label: 'Studio Report (kas, Financial Forecasting, laba, Notes Update)' },
  { id: 'tim', label: 'Tim Kerja & Monthly Revenue Growth' },
]
const GRUP_TIM = ['Koordinator', 'Art Director', 'Admin Marketing', 'Talent Produksi'] // Art Director (28 Des 2026): hanya tampil di studio yang punya

const baca = (k, awal) => { try { const v = JSON.parse(localStorage.getItem(k) ?? 'null'); return v ?? awal } catch { return awal } }
const simpan = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)) } catch { /* penyimpanan penuh / mode privat */ } }
const baris = (teks) => String(teks ?? '').split('\n').map(x => x.trim().replace(/^[-•·]\s*/, '')).filter(Boolean)

// Minggu Daily Sheet hari ini (WIB): 1–7 = 1, 8–14 = 2, 15–21 = 3, 22–akhir = 4.
function mingguIni() {
  const t = new Date(Date.now() + 7 * 3600000)
  return { bulan: t.getUTCMonth() + 1, tahun: t.getUTCFullYear(), minggu: Math.min(4, Math.floor((t.getUTCDate() - 1) / 7) + 1) }
}

/** Tim Kerja bawaan dari peran: Koordinator & Secondline, Admin, lalu Kader/Talent/Magang. */
function timBawaan(r, ps) {
  const koor = [...(ps?.koordinator ?? []), ...(ps?.secondline ?? [])].map(o => o.nama)
  const sudah = new Set([...(ps?.koordinator ?? []), ...(ps?.secondline ?? [])].map(o => o.userId))
  const sisa = (r?.tim ?? []).filter(o => !sudah.has(o.userId))
  return {
    'Koordinator': [...new Set([...koor, ...sisa.filter(o => o.label === 'Koordinator' || o.label === 'Secondline').map(o => o.nama)])].join('\n'),
    'Art Director': sisa.filter(o => o.label === 'Art Director').map(o => o.nama).join('\n'),
    'Admin Marketing': sisa.filter(o => o.label === 'Admin').map(o => o.nama).join('\n'),
    'Talent Produksi': sisa.filter(o => ['Kader', 'Talent', 'Magang'].includes(o.label)).map(o => (o.label === 'Magang' ? `${o.nama} (Magang)` : o.nama)).join('\n'),
  }
}

export default function PembuatLaporanCircle() {
  const { data, loading, error } = useApi('/api/reports/mingguan/unit')
  const kini = useMemo(mingguIni, [])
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
  const [bulan, setBulan] = useState(kini.bulan), [tahun, setTahun] = useState(kini.tahun), [minggu, setMinggu] = useState(kini.minggu)
  const [rinciGaji, setRinciGaji] = useState(false)
  const [hasil, setHasil] = useState({})
  const [perStudio, setPerStudio] = useState(null)
  const [galat, setGalat] = useState(null), [proses, setProses] = useState(false)
  const [buka, setBuka] = useState(null) // studio yang sedang disunting di langkah 4
  const hasilTerakhir = useRef(null)

  useEffect(() => {
    if (kunciOrg || !org.length) return
    const milik = data?.unit?.find(u => u.id === data?.bawaan)?.organisasi
    setKunciOrg(milik ? `${milik.jenis}:${milik.id}` : org[0].kunci)
  }, [org, data, kunciOrg])
  const o = org.find(x => x.kunci === kunciOrg) ?? null

  // Pilihan yang diingat per circle.
  const ks = (n) => `wcircle:${kunciOrg}:${n}`
  const kunciBulan = `${tahun}-${String(bulan).padStart(2, '0')}`
  const [urutan, setUrutan] = useState([]), [keluar, setKeluar] = useState([]), [halaman, setHalaman] = useState({})
  const [penutup, setPenutup] = useState({ judul: 'TERIMA KASIH', sub: 'Mohon bimbingannya!' })
  const [catatan, setCatatan] = useState({}), [tim, setTim] = useState({})
  useEffect(() => {
    if (!kunciOrg) return
    setUrutan(baca(ks('urutan'), [])); setKeluar(baca(ks('keluar'), [])); setHalaman(baca(ks('halaman'), {}))
    setPenutup(baca(ks('penutup'), { judul: 'TERIMA KASIH', sub: 'Mohon bimbingannya!' })); setTim(baca(ks('tim'), {}))
  }, [kunciOrg]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (kunciOrg) setCatatan(baca(ks(`catatan:${kunciBulan}`), {})) }, [kunciOrg, kunciBulan]) // eslint-disable-line react-hooks/exhaustive-deps
  const ingat = (n, setter) => (v) => { setter(v); if (kunciOrg) simpan(ks(n), v) }
  const ubahCatatan = (id, v) => { const baru = { ...catatan, [id]: v }; setCatatan(baru); simpan(ks(`catatan:${kunciBulan}`), baru) }
  const ubahTim = (id, grup, v) => { const baru = { ...tim, [id]: { ...(tim[id] ?? {}), [grup]: v } }; setTim(baru); simpan(ks('tim'), baru) }
  const kembalikanTim = (id) => { const baru = { ...tim }; delete baru[id]; setTim(baru); simpan(ks('tim'), baru) }

  const [tampilan, setTampilan] = useState(() => {
    const mg = pilihanTerakhir(null, 'mingguan'), pr = pilihanTerakhir()
    return { tema: mg.tema, font: mg.font, ukuran: mg.ukuran, warna: mg.warna, warnaKustom: mg.warnaKustom, tataFoto: pr.tataFoto, gayaLatar: pr.gayaLatar, pakaiFoto: pr.pakaiFoto, foto: null }
  })
  const gaya = gayaDari(tampilan)
  const temaEf = temaEfektif(tampilan.tema, o?.situs)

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
  useEffect(() => {
    if (!o) return
    let batal = false
    setPerStudio(null)
    api.get('/api/reports/executive-summary/tokoh', { params: { studioIds: o.unit.map(u => u.id).join(',') } })
      .then(res => { if (!batal) setPerStudio(res.data.data.perStudio ?? {}) })
      .catch(() => { if (!batal) setPerStudio({}) })
    return () => { batal = true }
  }, [o])

  const semuaDimuat = !!o && o.unit.every(u => hasil[u.id]) && perStudio != null
  const timStudio = (u) => ({ ...timBawaan(hasil[u.id]?.r, perStudio?.[u.id]), ...(tim[u.id] ?? {}) })
  const studio = masuk.filter(u => hasil[u.id]?.r).map(u => {
    const r = hasil[u.id].r, f = r.forecasting ?? {}
    const ps = perStudio?.[u.id]
    const t = timStudio(u)
    return {
      id: u.id, nama: String(r.unit.nama).trim(), niche: r.unit.bidangUsaha ?? null, market: r.unit.market ?? null,
      koordinator: (ps?.koordinator ?? []).map(x => x.nama.split(/\s+/)[0]).join(', ') || null,
      perMinggu: r.omset?.perMinggu ?? [], omsetUsd: r.omset?.totalUsd ?? 0, omsetIdr: r.omset?.totalIdr ?? 0,
      kas: r.keuangan?.kas?.bank ?? 0, ekuitas: r.keuangan?.kas?.total ?? 0,
      pengeluaran: f.totalPengeluaran ?? 0, pendapatan: f.pendapatan?.totalIdr ?? r.omset?.totalIdr ?? 0, laba: f.laba ?? 0,
      kelompok: f.kelompok ?? [], riwayat: (r.omset?.riwayat ?? []).map(m => ({ bulan: m.bulan, tahun: m.tahun, idr: m.idr ?? 0, usd: m.usd ?? 0 })),
      catatan: baris(catatan[u.id]), tim: GRUP_TIM.map(g => ({ judul: g, isi: baris(t[g]) })).filter(g => g.isi.length),
      minggu: r.minggu ?? [], logoCircle: r.lingkup?.logoUrl ?? null,
    }
  })
  const labelBulan = `${NAMA_BULAN[bulan - 1]} ${tahun}`
  const mingguDaftar = studio[0]?.minggu?.length ? studio[0].minggu : [1, 2, 3, 4].map(n => ({ nomor: n, label: '' }))
  const mgPilih = mingguDaftar.find(m => m.nomor === minggu) ?? mingguDaftar.at(-1)
  const sampulLabel = mgPilih?.label ? `Minggu ${mgPilih.nomor} · ${mgPilih.label} ${labelBulan}` : labelBulan
  const dataPdf = useMemo(() => {
    if (!o) return null
    const jml = (k) => studio.reduce((a, x) => a + (x[k] ?? 0), 0)
    const n = mingguDaftar.length
    return {
      circle: o.nama, slotWarna: o.slotWarna, logoUrl: studio.find(x => x.logoCircle)?.logoCircle ?? null,
      labelBulan, bulanNama: NAMA_BULAN[bulan - 1], sampulLabel,
      minggu: mingguDaftar.map(m => ({ nomor: m.nomor, label: m.label })),
      totalMinggu: Array.from({ length: n }, (_, i) => Math.round(studio.reduce((a, x) => a + (x.perMinggu[i] ?? 0), 0) * 100) / 100),
      total: { omsetUsd: Math.round(jml('omsetUsd') * 100) / 100, omsetIdr: jml('omsetIdr'), kas: jml('kas'), ekuitas: jml('ekuitas') },
      studio: studio.map(x => ({ ...x, perMinggu: Array.from({ length: n }, (_, i) => x.perMinggu[i] ?? 0) })),
    }
  }, [o, JSON.stringify(studio), bulan, tahun, sampulLabel]) // eslint-disable-line react-hooks/exhaustive-deps

  const kunci = JSON.stringify({ k: kunciOrg, bulan, tahun, minggu, rinciGaji, s: studio.map(x => [x.id, x.omsetUsd, x.pengeluaran, x.catatan, x.tim]), h: halaman, p: penutup, v: { ...tampilan, foto: tampilan.foto?.length ?? 0 } })
  const susun = async () => {
    const [{ pdf }, { default: LaporanCirclePDF }] = await Promise.all([import('@react-pdf/renderer'), import('../../components/laporan/LaporanCirclePDF')])
    const foto = gaya === GAYA_FOTO ? tampilan.foto : null
    const blob = await pdf(<LaporanCirclePDF data={dataPdf} halaman={halaman} penutup={penutup}
      tema={temaEf} font={tampilan.font} skala={skalaUkuran(tampilan.ukuran)} warnaHuruf={warnaHurufHex(tampilan.warna, temaEf, tampilan.warnaKustom)}
      gaya={gaya === GAYA_FOTO && !foto ? GAYA_BAWAAN : gaya} tataFoto={tampilan.tataFoto} foto={foto} />).toBlob()
    return { blob, namaFile: `${o.nama} - Weekly Report - ${sampulLabel.replace(' · ', ' ')}.pdf`.replace(/[\\/:*?"<>|]/g, '') }
  }
  async function unduh() {
    if (!semuaDimuat || proses) return
    setGalat(null); setProses(true)
    try {
      const h = hasilTerakhir.current?.kunci === kunci ? hasilTerakhir.current : await susun()
      unduhBlob(h.blob, h.namaFile)
    } catch (e) { setGalat(e?.message || 'Gagal menyusun PDF') } finally { setProses(false) }
  }
  const tahunPilihan = [kini.tahun - 1, kini.tahun]

  return (
    <section className="card pembuat-laporan">
      <header className="pl-kepala">
        <span className="pl-ikon" aria-hidden>🗂</span>
        <div>
          <h2>Weekly Report Circle</h2>
          <p>Slide satu circle per minggu: omset per studio, posisi kas & ekuitas, Studio Report, Notes Update, dan Tim Kerja.</p>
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

          <Langkah no={2} judul="Periode" ket={`Sampul: ${sampulLabel}. Minggu mengikuti Daily Sheet (1–7, 8–14, 15–21, 22–akhir bulan).`}>
            <div className="pl-periode">
              <select className="form-input" value={bulan} onChange={e => setBulan(Number(e.target.value))} aria-label="Bulan">
                {NAMA_BULAN.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
              <select className="form-input" value={tahun} onChange={e => setTahun(Number(e.target.value))} aria-label="Tahun">
                {tahunPilihan.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              <select className="form-input" value={minggu} onChange={e => setMinggu(Number(e.target.value))} aria-label="Minggu ke">
                {mingguDaftar.map(m => <option key={m.nomor} value={m.nomor}>{`Minggu ${m.nomor}${m.label ? ` (${m.label})` : ''}`}</option>)}
              </select>
              {dataPdf && semuaDimuat && <span className="pl-periode-ringkas">Omset <b>{formatUSD(dataPdf.total.omsetUsd)}</b> · Ekuitas <b>{formatRp(dataPdf.total.ekuitas)}</b></span>}
            </div>
          </Langkah>

          <Langkah no={3} judul="Studio yang masuk" ket="Centang studio yang ikut dilaporkan. Panah untuk mengatur urutan.">
            {o && (
              <div className="pl-evaluasi">
                {unitUrut.map((u, i) => {
                  const h = hasil[u.id], ikut = !keluar.includes(u.id), r = h?.r
                  return (
                    <div key={u.id} className={`pl-evaluasi-baris${ikut ? '' : ' keluar'}`}>
                      <label className="pl-evaluasi-cek">
                        <input type="checkbox" checked={ikut} aria-label={`${u.nama} masuk laporan`}
                          onChange={e => ingat('keluar', setKeluar)(e.target.checked ? keluar.filter(k => k !== u.id) : [...keluar, u.id])} />
                      </label>
                      <div className="pl-evaluasi-orang">
                        <b>{u.nama}</b>
                        <span className="pl-catatan">{!h ? 'Memuat…' : h.galat ? h.galat : `Omset ${formatUSD(r.omset?.totalUsd ?? 0)} · Pengeluaran ${formatRp(r.forecasting?.totalPengeluaran ?? 0)}`}</span>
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
          </Langkah>

          <Langkah no={4} judul="Notes Update & Tim Kerja" ket="Klik studio untuk mengisi. Satu baris = satu poin. Notes diingat per bulan, Tim Kerja diingat terus.">
            <div className="pl-evaluasi">
              {masuk.map(u => {
                const t = timStudio(u), terbuka = buka === u.id, n = baris(catatan[u.id]).length
                return (
                  <div key={u.id} className="pl-evaluasi-baris" style={{ display: 'block' }}>
                    <button type="button" className="pl-tautan" style={{ width: '100%', textAlign: 'left', display: 'flex', justifyContent: 'space-between' }} onClick={() => setBuka(terbuka ? null : u.id)} aria-expanded={terbuka}>
                      <b>{u.nama}</b><span className="pl-catatan">{n ? `${n} poin notes` : 'belum ada notes'} {terbuka ? '▲' : '▼'}</span>
                    </button>
                    {terbuka && (
                      <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
                        <label style={{ display: 'grid', gap: 4 }}>
                          <span className="pl-catatan">Notes Update</span>
                          <textarea className="form-input" rows={4} maxLength={1200} value={catatan[u.id] ?? ''} onChange={e => ubahCatatan(u.id, e.target.value)}
                            placeholder="Contoh: Lifi fokus mengembalikan cashflow akun Kaya di sisa bulan ini" />
                        </label>
                        {GRUP_TIM.filter(g => g !== 'Art Director' || (t[g] ?? '').trim() || (timBawaan(hasil[u.id]?.r, perStudio?.[u.id])[g] ?? '').trim()).map(g => (
                          <label key={g} style={{ display: 'grid', gap: 4 }}>
                            <span className="pl-catatan">{`Tim Kerja · ${g}`}</span>
                            <textarea className="form-input" rows={2} maxLength={400} value={t[g] ?? ''} onChange={e => ubahTim(u.id, g, e.target.value)} placeholder="Nama (akun atau peran), satu per baris" />
                          </label>
                        ))}
                        {tim[u.id] && <button type="button" className="btn btn-ghost" onClick={() => kembalikanTim(u.id)}>Kembalikan Tim Kerja dari data peran</button>}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </Langkah>

          <PilihanTampilan noAwal={5} nilai={tampilan} onUbah={setTampilan}
            kunciFoto={kunciOrg} situs={o?.situs} slotWarna={o?.slotWarna ?? 1} nama={o?.nama ?? 'Nama Circle'} namaFoto={o?.nama} judulDok="Weekly Report" />

          <Langkah no={7} judul="Penutup" ket="Judul dan kalimat di halaman terakhir.">
            <div style={{ display: 'grid', gap: 8 }}>
              <input className="form-input" value={penutup.judul} maxLength={40} onChange={e => ingat('penutup', setPenutup)({ ...penutup, judul: e.target.value })} aria-label="Judul penutup" />
              <input className="form-input" value={penutup.sub} maxLength={160} onChange={e => ingat('penutup', setPenutup)({ ...penutup, sub: e.target.value })} aria-label="Kalimat penutup" />
            </div>
          </Langkah>

          <Langkah no={8} judul="Halaman yang dicetak" ket="Sampul dan penutup selalu ada.">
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

        <aside className="pl-kanan" aria-label="Pratinjau Weekly Report Circle">
          <PratinjauLangsung kunci={kunci} siap={!!(semuaDimuat && dataPdf)} susun={susun}
            onBlob={(h) => { hasilTerakhir.current = h }}
            judul={`Weekly Report · ${o?.nama ?? ''}`} sub={sampulLabel}
            cadangan={<SampulMini gaya={gaya} tema={temaEf} tataFoto={tampilan.tataFoto} font={cssFont(tampilan.font, temaEf)} warnaHuruf={warnaHurufHex(tampilan.warna, temaEf, tampilan.warnaKustom)}
              slotWarna={o?.slotWarna ?? 1} skala={skalaUkuran(tampilan.ukuran)} nama={o?.nama ?? 'Nama Circle'} judulDok="Weekly Report" bulanLabel={sampulLabel} jenisLabel="Laporan Circle"
              kopNama={EKOSISTEM?.nama ?? EKOSISTEM_NAMA_PANJANG} foto={tampilan.foto} />} />
          <ul className="pl-fakta">
            <li><span aria-hidden>🖼️</span> 16:9 siap presentasi</li>
            <li><span aria-hidden>🗓</span> {sampulLabel}</li>
          </ul>
          <label className="pl-centang" title="Hanya untuk pengurus. Jangan bagikan dokumen yang memuat gaji anggota.">
            <input type="checkbox" checked={rinciGaji} onChange={e => setRinciGaji(e.target.checked)} />
            <span>Rinci gaji per orang di Financial Forecasting <b>(dokumen internal)</b></span>
          </label>
          {galat && <div className="login-error" role="alert">{galat}</div>}
          <div className="pl-aksi">
            <button type="button" className="btn btn-primary" onClick={unduh} disabled={!semuaDimuat || proses}>
              {proses ? <><span className="spinner" /> Menyusun PDF…</> : <>⬇ Unduh Weekly Report Circle</>}
            </button>
          </div>
          <p className="pl-catatan">Nomor rekening tidak pernah dicetak.</p>
        </aside>
      </div>
    </section>
  )
}
