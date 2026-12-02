import prisma from '../prisma.js'
import { KURS_BAWAAN, aturKursBawaan } from './uang.js'

// Pengaturan kurs ekosistem (2 Des 2026). Disimpan di tabel PengaturanKurs (satu baris 'utama').
export async function muatKurs() {
  try { const r = await prisma.pengaturanKurs.findUnique({ where: { id: 'utama' } }); if (r?.kurs) aturKursBawaan(r.kurs) } catch { /* tabel belum ada → pakai bawaan */ }
  return KURS_BAWAAN
}
export async function simpanKurs(kurs, oleh) {
  const r = await prisma.pengaturanKurs.upsert({ where: { id: 'utama' }, update: { kurs, diubahOleh: oleh }, create: { id: 'utama', kurs, diubahOleh: oleh } })
  aturKursBawaan(r.kurs)
  return r
}
