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

// Urai PDF guidelines (29 Des 2026): pdftohtml -xml memberi posisi teks dan gambar per halaman, jadi isi bisa dipecah per judul
// (huruf lebih besar dari isi, atau satu baris tebal yang pendek) dan tiap gambar mendapat keterangan dari baris pendek tepat di bawahnya.
const dekode = (s) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim()
const atribut = (tag, n) => { const m = tag.match(new RegExp(`${n}="([^"]*)"`)); return m ? m[1] : null }
/** @returns {{ dukung: boolean, judul: string|null, bagian: { judul: string, isi: string, gambar: { berkas: string, mime: string, ukuran: number, catatan: string|null }[] }[] }} */
export async function uraiPdfGuide(filePdf, folderGambar, maksGambar = 40) {
  const hasil = { dukung: true, judul: null, bagian: [] }
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'guide-'))
  try {
    try { await jalankan('pdftohtml', ['-xml', '-q', '-nodrm', '-l', '40', filePdf, path.join(tmp, 'x')], { timeout: 60000, maxBuffer: 16 * 1024 * 1024 }) } catch (e) { if (e?.code === 'ENOENT') { hasil.dukung = false; return hasil } }
    const { readFile } = await import('fs/promises')
    const xml = await readFile(path.join(tmp, 'x.xml'), 'utf8').catch(() => '')
    if (!xml) return hasil
    const ukuranFont = {}
    for (const m of xml.matchAll(/<fontspec\b[^>]*>/g)) ukuranFont[atribut(m[0], 'id')] = Number(atribut(m[0], 'size')) || 0
    const halaman = [...xml.matchAll(/<page\b[^>]*>([\s\S]*?)<\/page>/g)].map(p => p[1])
    const item = [] // urut per halaman lalu posisi atas
    halaman.forEach((isi, hi) => {
      const baris = []
      for (const m of isi.matchAll(/<image\b[^>]*\/>/g)) baris.push({ jenis: 'g', top: +atribut(m[0], 'top'), h: +atribut(m[0], 'height'), w: +atribut(m[0], 'width'), src: atribut(m[0], 'src') })
      for (const m of isi.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/g)) {
        const t = dekode(m[2]); if (!t) continue
        baris.push({ jenis: 't', top: +atribut(m[1], 'top'), h: +atribut(m[1], 'height'), size: ukuranFont[atribut(m[1], 'font')] ?? 0, tebal: /^\s*<b>[\s\S]*<\/b>\s*$/.test(m[2]), teks: t })
      }
      baris.sort((a, b) => a.top - b.top).forEach(b => item.push({ ...b, hal: hi }))
    })
    const ukuranIsi = (() => { const c = {}; for (const x of item) if (x.jenis === 't') c[x.size] = (c[x.size] ?? 0) + x.teks.length; return Number(Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0) })()
    const judulKah = (x) => x.jenis === 't' && x.teks.length <= 80 && !/[.,;:]$/.test(x.teks) && (x.size >= ukuranIsi * 1.2 || (x.tebal && x.teks.length <= 60))
    let skr = null, jmlGambar = 0
    const baru = (judul) => { skr = { judul, baris: [], gambar: [] }; hasil.bagian.push(skr) }
    for (let i = 0; i < item.length; i++) {
      const x = item[i]
      if (x.jenis === 't' && x.pakai) continue
      if (judulKah(x)) { if (skr && !skr.baris.length && !skr.gambar.length && skr.judul && !hasil.judul) hasil.judul = skr.judul, hasil.bagian.pop(); baru(x.teks); continue }
      if (!skr) baru(null)
      if (x.jenis === 't') { const sblm = skr.baris[skr.baris.length - 1]; skr.baris.push({ ...x, paragraf: sblm && (x.hal !== sblm.hal || x.top - sblm.top > sblm.h * 1.8) }); continue }
      if (jmlGambar >= maksGambar || x.w < 80 || x.h < 80 || !x.src) continue
      const f = path.isAbsolute(x.src) ? x.src : path.join(tmp, path.basename(x.src))
      const st = await stat(f).catch(() => null); if (!st || st.size < 3 * 1024 || st.size > 20 * 1024 * 1024) continue
      // keterangan: baris teks pendek tepat di bawah gambar (paling jauh 40 px)
      const bawah = x.top + x.h
      const cap = item.slice(i + 1).find(y => y.hal === x.hal && y.jenis === 't' && !y.pakai && y.top >= bawah - 4 && y.top <= bawah + 40 && y.teks.length <= 160 && !judulKah(y))
      if (cap) cap.pakai = true
      const ext = path.extname(f).toLowerCase() === '.jpg' ? '.jpg' : '.png'
      const berkas = `${randomBytes(24).toString('hex')}${ext}`
      await rename(f, path.join(folderGambar, berkas)).catch(async () => { const { copyFile } = await import('fs/promises'); await copyFile(f, path.join(folderGambar, berkas)) })
      skr.gambar.push({ berkas, mime: ext === '.jpg' ? 'image/jpeg' : 'image/png', ukuran: st.size, catatan: cap ? cap.teks.slice(0, 300) : null })
      jmlGambar++
    }
    hasil.bagian = hasil.bagian.map(b => ({ judul: (b.judul ?? '').slice(0, 160), isi: b.baris.filter(x => !x.pakai).map((x, i) => (i === 0 ? '' : x.paragraf ? '\n\n' : (/^([-•*]|\d+[.)])\s/.test(x.teks) ? '\n' : ' ')) + x.teks).join('').trim().slice(0, 8000), gambar: b.gambar }))
      .filter(b => b.isi || b.gambar.length || b.judul)
  } finally { await rm(tmp, { recursive: true, force: true }).catch(() => {}) }
  return hasil
}
