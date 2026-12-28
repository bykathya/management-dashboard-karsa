// TAHAPAN PRODUKSI MUSIK (Karsa Studio, 28 Des 2026, dari Kepala Circle). Tiap card studio musik otomatis punya checklist
// tahapan sesuai jenis ordernya (KartuCek tahap 'LANGKAH'), dan Timeline hari ini memilih step dari daftar yang sama.
export const LANGKAH_MUSIK = {
  'BGM': ['Guide', 'Demo', 'Final Arrangement', 'Mixing', 'Mastering'],
  'Sound Alerts': ['Instrument Arrangement', 'Sound Selection FX', 'Balancing Audio'],
  'OG Song': ['Guide', 'Demo', 'Final Arrangement', 'Mixing Instrument', 'Lyrics', 'Vocal Guide', 'Vocal Mixing', 'Mastering'],
  'OG Song Instrument Only': ['Guide', 'Demo', 'Final Arrangement', 'Mixing', 'Mastering'],
  'Cover Song': ['Demo', 'Final Arrangement', 'Mixing Instrument', 'Vocal Mixing', 'Mastering'],
}
export const TANDA_LANGKAH = 'LANGKAH'
/** Nama jenis card (bebas, dari Trello) → kunci LANGKAH_MUSIK, atau null. */
export function jenisMusik(jenis) {
  const j = String(jenis ?? '').toLowerCase()
  if (!j) return null
  if (j.includes('cover')) return 'Cover Song'
  if (j.includes('alert')) return 'Sound Alerts'
  if ((j.includes('og') || j.includes('original')) && j.includes('instrument')) return 'OG Song Instrument Only'
  if (j.includes('og ') || j.startsWith('og') || j.includes('original')) return 'OG Song'
  if (j.includes('bgm')) return 'BGM'
  return null
}
export const langkahUntuk = (jenis) => LANGKAH_MUSIK[jenisMusik(jenis)] ?? []
// Pekerjaan ilustrasi yang dilempar ke freelance dari studio musik (28 Des 2026): dipilih saat memilih freelance (KartuKerja.jenisKerja)
export const LANGKAH_ILUSTRASI = ['Sketch', 'Line Art', 'Base Color', 'Rendering', 'Finishing']
export const langkahKartu = (k) => (k?.jenisKerja === 'ILUSTRASI' ? LANGKAH_ILUSTRASI : langkahUntuk(k?.jenis))
