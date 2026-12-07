// Foto profil berupa TAUTAN (ProfilAnggota.fotoUrl: Google Drive, Instagram, dsb.) → data URI untuk PDF (7 Des 2026).
// PDF dibuat di browser dan tidak bisa mengambil gambar dari situs lain, jadi server yang mengambilnya.
// Aman: hanya https, hanya host gambar yang dikenal (juga setelah redirect), batas waktu 6 detik, maksimal 400 KB,
// hanya image/jpeg|png|webp. Hasil disimpan di memori 6 jam supaya pratinjau yang sering dimuat ulang tetap cepat.
const HOST_BOLEH = [/(^|\.)drive\.google\.com$/, /(^|\.)docs\.google\.com$/, /(^|\.)googleusercontent\.com$/,
  /(^|\.)cdninstagram\.com$/, /(^|\.)fbcdn\.net$/, /^pbs\.twimg\.com$/, /^i\.imgur\.com$/, /^i\.ibb\.co$/]
const JENIS_BOLEH = ['image/jpeg', 'image/png', 'image/webp']
const MAKS_BYTE = 400_000
const UMUR_MS = 6 * 60 * 60 * 1000
const simpanan = new Map() // url → { data, waktu }

function hostBoleh(u) {
  try { const x = new URL(u); return x.protocol === 'https:' && HOST_BOLEH.some(re => re.test(x.hostname)) } catch { return false }
}

export async function fotoDariTautan(url) {
  if (typeof url !== 'string' || !hostBoleh(url)) return null
  const ada = simpanan.get(url)
  if (ada && Date.now() - ada.waktu < UMUR_MS) return ada.data
  let data = null
  try {
    const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(6000), headers: { 'user-agent': 'Mozilla/5.0' } })
    const jenis = (r.headers.get('content-type') ?? '').split(';')[0].trim()
    if (r.ok && hostBoleh(r.url) && JENIS_BOLEH.includes(jenis) && Number(r.headers.get('content-length') ?? 0) <= MAKS_BYTE) {
      const buf = Buffer.from(await r.arrayBuffer())
      if (buf.length && buf.length <= MAKS_BYTE) data = `data:${jenis};base64,${buf.toString('base64')}`
    }
  } catch { data = null }
  simpanan.set(url, { data, waktu: Date.now() })
  if (simpanan.size > 500) simpanan.delete(simpanan.keys().next().value)
  return data
}
