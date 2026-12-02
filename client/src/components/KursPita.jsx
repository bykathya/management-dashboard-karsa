import { useEffect, useState } from 'react'
import api from '../services/api'

// Tanda kurs "Rp 17k" (2 Des 2026): Kepala Circle / Super Admin bisa klik untuk mengubah kurs ekosistem.
// Kurs ini dipakai bila tidak ada kurs lain (Detail Kas, Overview, Leaderboard, order tanpa kurs).
export default function KursPita({ kurs: kursAwal }) {
  const [d, setD] = useState(null), [buka, setBuka] = useState(false), [isi, setIsi] = useState(''), [galat, setGalat] = useState(''), [kirim, setKirim] = useState(false)
  useEffect(() => { api.get('/api/kurs').then(r => setD(r.data.data)).catch(() => {}) }, [])
  const kurs = d?.kurs ?? kursAwal ?? 0
  if (!(kurs > 0)) return null
  const simpan = async (e) => {
    e.preventDefault(); setGalat(''); setKirim(true)
    try { await api.put('/api/kurs', { kurs: Number(String(isi).replace(/\D/g, '')) }); window.location.reload() }
    catch (er) { setGalat(er.response?.data?.message ?? 'Gagal menyimpan kurs'); setKirim(false) }
  }
  const judul = `Kurs Rp ${kurs.toLocaleString('id-ID')} per USD${d?.diubahOleh ? ` · diubah ${d.diubahOleh}` : ''}${d?.bolehUbah ? ' · klik untuk mengubah' : ''}`
  return (
    <span style={{ position: 'relative', display: 'inline-flex' }}>
      {d?.bolehUbah
        ? <button type="button" className="lime" title={judul} onClick={() => { setIsi(String(kurs)); setBuka(!buka) }} style={{ border: 0, font: 'inherit', cursor: 'pointer' }}>Rp {Math.round(kurs / 1000)}k ✎</button>
        : <span className="lime" title={judul}>Rp {Math.round(kurs / 1000)}k</span>}
      {buka && (
        <form onSubmit={simpan} style={{ position: 'absolute', top: 'calc(100% + 8px)', right: 0, zIndex: 20, background: 'var(--bg-card)', color: 'var(--text-primary)', border: '1.5px solid var(--border)', borderRadius: 18, padding: 14, width: 260, boxShadow: '0 8px 24px rgba(0,0,0,.15)' }}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Kurs Rp per 1 USD</label>
          <input className="form-input" inputMode="numeric" value={isi} onChange={e => setIsi(e.target.value)} autoFocus style={{ width: '100%' }} />
          <p style={{ fontSize: 12, opacity: 0.75, margin: '8px 0' }}>Dipakai di Detail Kas, Overview, dan Leaderboard. Order yang sudah dicatat tetap memakai kursnya sendiri.</p>
          {galat && <p style={{ color: 'var(--danger, #c0392b)', fontSize: 12, margin: '0 0 8px' }}>{galat}</p>}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-ghost" onClick={() => setBuka(false)}>Batal</button>
            <button className="btn btn-primary" disabled={kirim}>{kirim ? 'Menyimpan…' : 'Simpan'}</button>
          </div>
        </form>
      )}
    </span>
  )
}
