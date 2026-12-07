// Atur ulang password satu akun dari terminal server (7 Des 2026: Super Admin lupa password, web belum punya "lupa password").
// Dijalankan oleh pemilik server sendiri: `cd server && node scripts/atur-password.mjs`. Password diketik tersembunyi
// (tidak tampil di layar, tidak tersimpan di riwayat terminal). Semua sesi lama akun itu ikut keluar.
import 'dotenv/config'
import readline from 'node:readline'
import bcrypt from 'bcrypt'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

function tanya(teks, sembunyi = false) {
  return new Promise(selesai => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    if (sembunyi) {
      rl._writeToOutput = (s) => { if (s.includes(teks)) rl.output.write(s); else if (s.includes('\n') || s.includes('\r')) rl.output.write('\n') }
    }
    rl.question(teks, jawab => { rl.close(); selesai(jawab.trim()) })
  })
}

try {
  const email = (await tanya('Email akun: ')).toLowerCase()
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, nama: true } })
  if (!user) { console.log('Akun dengan email itu tidak ditemukan.'); process.exit(1) }
  console.log(`Akun: ${user.nama}`)
  const pw1 = await tanya('Password baru (min. 8 karakter, tidak tampil): ', true)
  const pw2 = await tanya('Ulangi password baru: ', true)
  if (pw1.length < 8) { console.log('Password minimal 8 karakter. Tidak ada yang diubah.'); process.exit(1) }
  if (pw1 !== pw2) { console.log('Kedua password tidak sama. Tidak ada yang diubah.'); process.exit(1) }
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(pw1, 10), refreshTokenVersion: { increment: 1 } } })
  console.log(`Selesai. Password ${user.nama} sudah diganti. Silakan masuk lagi di web.`)
} finally {
  await prisma.$disconnect()
}
