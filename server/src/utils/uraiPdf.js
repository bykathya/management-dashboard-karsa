// Urai PDF brief (23 Des 2026): teks → Detail brief, gambar di dalam PDF → moodboard.
// Memakai pdftotext/pdfimages (paket poppler-utils di server). Kalau alat itu tidak ada, PDF tetap tersimpan tanpa diurai.
import { execFile } from 'child_process'
import { promisify } from 'util'
import { mkdtemp, readdir, stat, rename, rm, open } from 'fs/promises'
import os from 'os'
import path from 'path'
import { randomBytes } from 'crypto'

const jalankan = promisify(execFile)
async function ukuranPng(file) { // lebar & tinggi dari header PNG (byte 16–23)
  const fh = await open(file, 'r')
  try { const b = Buffer.alloc(24); await fh.read(b, 0, 24, 0); return b.toString('latin1', 1, 4) === 'PNG' ? [b.readUInt32BE(16), b.readUInt32BE(20)] : [0, 0] } finally { await fh.close() }
}
/** @returns {{ dukung: boolean, teks: string, size: string|null, gambar: {berkas:string, ukuran:number}[] }} */
export async function uraiPdf(filePdf, folderGambar, maksGambar = 12) {
  const hasil = { dukung: true, teks: '', size: null, gambar: [] }
  try {
    const { stdout } = await jalankan('pdftotext', ['-layout', '-enc', 'UTF-8', '-l', '30', filePdf, '-'], { timeout: 20000, maxBuffer: 8 * 1024 * 1024 })
    hasil.teks = stdout.replace(/\f/g, '\n').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 6000)
  } catch (e) { if (e?.code === 'ENOENT') { hasil.dukung = false; return hasil } }
  const m = hasil.teks.match(/(\d{3,5})\s*[x×X]\s*(\d{3,5})\s*(px|pixel)?/)
  if (m) hasil.size = `${m[1]} × ${m[2]} px`
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'brief-'))
  try {
    await jalankan('pdfimages', ['-png', '-l', '30', filePdf, path.join(tmp, 'g')], { timeout: 45000 }).catch(() => {})
    const nama = (await readdir(tmp)).filter(n => n.endsWith('.png')).sort()
    for (const n of nama) {
      if (hasil.gambar.length >= maksGambar) break
      const f = path.join(tmp, n), st = await stat(f)
      if (st.size < 15 * 1024 || st.size > 5 * 1024 * 1024) continue // ikon kecil / terlalu besar dilewati
      const [w, h] = await ukuranPng(f); if (w < 200 || h < 200) continue
      const berkas = `${randomBytes(24).toString('hex')}.png`
      await rename(f, path.join(folderGambar, berkas)).catch(async () => { const { copyFile } = await import('fs/promises'); await copyFile(f, path.join(folderGambar, berkas)) })
      hasil.gambar.push({ berkas, ukuran: st.size })
    }
  } finally { await rm(tmp, { recursive: true, force: true }).catch(() => {}) }
  return hasil
}
