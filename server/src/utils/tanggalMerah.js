// Tanggal merah (libur nasional) untuk KPI harian (2 Jan 2027, Kepala Circle): hari libur tidak punya kotak centang dan tidak dihitung.
// Sumber: SKB 3 Menteri No. 1205/2026, 3/2026, 2/2026 tentang Hari Libur Nasional dan Cuti Bersama 2027 (setneg.go.id).
// Hari Minggu selalu tanggal merah. Cuti bersama tidak termasuk (bukan tanggal merah). Libur tambahan studio diisi di Kalender kerja (HariLiburKerja jenis LIBUR).
export const TANGGAL_MERAH = {
  '2027-01-01': 'Tahun Baru 2027 Masehi',
  '2027-01-05': 'Isra Mikraj Nabi Muhammad saw.',
  '2027-02-06': 'Tahun Baru Imlek 2578 Kongzili',
  '2027-03-08': 'Hari Suci Nyepi (Tahun Baru Saka 1949)',
  '2027-03-10': 'Idulfitri 1448 H',
  '2027-03-11': 'Idulfitri 1448 H',
  '2027-03-26': 'Wafat Yesus Kristus',
  '2027-03-28': 'Kebangkitan Yesus Kristus (Paskah)',
  '2027-05-01': 'Hari Buruh Internasional',
  '2027-05-06': 'Kenaikan Yesus Kristus',
  '2027-05-17': 'Iduladha 1448 H',
  '2027-05-20': 'Hari Raya Waisak 2571 BE',
  '2027-06-01': 'Hari Lahir Pancasila',
  '2027-06-06': 'Tahun Baru Islam 1449 H',
  '2027-08-15': 'Maulid Nabi Muhammad saw.',
  '2027-08-17': 'Hari Kemerdekaan RI',
  '2027-12-25': 'Hari Raya Natal',
  '2027-12-26': 'Isra Mikraj Nabi Muhammad saw.',
}
/** Map 'YYYY-MM-DD' → nama libur untuk rentang tanggal (libur nasional + libur di Kalender kerja). */
export async function liburRentang(prisma, awal, akhir) {
  const m = new Map(Object.entries(TANGGAL_MERAH).filter(([t]) => t >= awal && t <= akhir))
  const kal = await prisma.hariLiburKerja.findMany({ where: { jenis: 'LIBUR', tanggal: { gte: new Date(awal + 'T00:00:00Z'), lte: new Date(akhir + 'T00:00:00Z') } }, select: { tanggal: true, nama: true } }).catch(() => [])
  for (const x of kal) m.set(new Date(x.tanggal).toISOString().slice(0, 10), x.nama)
  // Hari Minggu juga tanggal merah (2 Jan 2027, Kepala Circle), untuk semua studio dan semua daftar KPI
  for (let t = new Date(awal + 'T00:00:00Z'); t <= new Date(akhir + 'T00:00:00Z'); t = new Date(t.getTime() + 86400000)) {
    const k = t.toISOString().slice(0, 10)
    if (t.getUTCDay() === 0 && !m.has(k)) m.set(k, 'Hari Minggu')
  }
  return m
}
