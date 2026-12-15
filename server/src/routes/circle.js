import { Router } from 'express'
import { getSaya, getPapan, getRingkasanPapan, buatOrder, pindahTahap, getTugasSaya, getTugasAdmin, getIdentitas, aksiTugas, aksiOrder, aturOpsional, getTemplat, simpanTemplat, simpanQcSemua, getTim, simpanFungsi, terimaSaran } from '../controllers/circle.js'
import * as Mk from '../controllers/circleMarketing.js'
import * as Kg from '../controllers/circleKeuangan.js'
import * as Ak from '../controllers/circleAkun.js'
import * as An from '../controllers/circleAnalitik.js'
import * as Od from '../controllers/circleOrder.js'
import * as Ks from '../controllers/circleKas.js'
import * as Bk from '../controllers/circleBuku.js'
import * as Pn from '../controllers/circlePenugasan.js'
import * as Dk from '../controllers/circleDiskusi.js'
import * as Kz from '../controllers/circleKaizen.js'
import { daftarkan, umumkan } from '../utils/realtime.js'
import * as Op from '../controllers/circleOps.js'
import * as Pj from '../controllers/circlePenjualan.js'
import * as Mu from '../controllers/circleMulai.js'
import * as Lp from '../controllers/circleLaporan.js'
import * as Tb from '../controllers/circleTambahan.js'
import * as Lt from '../controllers/circleLtk.js'
import * as Fl from '../controllers/circleFreelancer.js'
import * as Kl from '../controllers/circleKlien.js'
import * as Uk from '../controllers/circleUpdateKlien.js'
import * as Gj from '../controllers/circleGaji.js'
import * as Bf from '../controllers/circleBayarFreelance.js'
import * as Kk from '../controllers/circleKolomKhusus.js'
import * as Tg from '../controllers/circleTagihan.js'
import * as Rf from '../controllers/circleRefleksi.js'
import * as Lb from '../controllers/circleLemburTunda.js'
import * as Kh from '../controllers/circleKehadiran.js'
import * as Jd from '../controllers/circleJadwal.js'
import * as Pf from '../controllers/circleProfil.js'
import * as Mn from '../controllers/circleMentor.js'
import * as Pm from '../controllers/circlePemasukan.js'
import * as Ds from '../controllers/circleDailySheet.js'
import * as Kp from '../controllers/circleKpi.js'
import { getInfo } from '../controllers/circleInfo.js'
import * as Ms from '../controllers/manifestSop.js'
import { authenticate } from '../middleware/auth.js'
import rateLimit from 'express-rate-limit'
import { changePassword } from '../controllers/profile.js'
import { populateRoles } from '../middleware/checkRole.js'

// API web circle. Otorisasi final per studio ada di controller (canManageStudio /
// canManageProduksiOrder) — route hanya memastikan login + mengisi req.userRoles.
const router = Router()

// Realtime: setiap perubahan sukses (POST/PUT/PATCH/DELETE) diumumkan ke klien lain di alamat circle yang sama (isi hanya nama bagian, tanpa data)
router.use((req, res, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) res.on('finish', () => { if (res.statusCode < 300 && req.user?.cs) umumkan(req.user.cs, req.path.split('/')[1] || '', req.user.id) })
  next()
})

router.get('/identitas', getIdentitas) // publik: untuk halaman masuk
router.get('/tugas-saya',        authenticate, populateRoles, getTugasSaya)
router.get('/tugas-admin',       authenticate, populateRoles, getTugasAdmin)
router.get('/tim',               authenticate, populateRoles, getTim)
router.post('/tim/terima-saran', authenticate, populateRoles, terimaSaran)
router.put('/tim/:userId',       authenticate, populateRoles, simpanFungsi)
router.get('/templat',           authenticate, populateRoles, getTemplat)
router.put('/templat',           authenticate, populateRoles, simpanTemplat)
router.put('/templat/qc-semua',   authenticate, populateRoles, simpanQcSemua) // semua hasil talent dicek admin (QC) dulu — per unit (12 Nov 2026)
router.post('/orders/:id/aksi',  authenticate, populateRoles, aksiOrder)
router.patch('/orders/:id/opsional', authenticate, populateRoles, aturOpsional)
router.post('/tugas/:id/aksi',   authenticate, populateRoles, aksiTugas)
router.get('/saya',              authenticate, populateRoles, getSaya)
router.get('/papan',             authenticate, populateRoles, getPapan)
router.get('/papan/ringkasan',   authenticate, populateRoles, getRingkasanPapan) // kartu nilai Produksi per bulan (16 Nov 2026)
// Penggajian (10 Nov 2026): dikelola koordinator di web circle; Super Admin memantau
router.get('/gaji',               authenticate, populateRoles, Gj.getGaji)
router.put('/gaji/rincian',       authenticate, populateRoles, Gj.simpanRincian)
router.post('/gaji/siapkan',      authenticate, populateRoles, Gj.siapkanSlip)
router.post('/gaji/final-semua',  authenticate, populateRoles, Gj.finalSemua)
router.patch('/gaji/baris/:barisId',  authenticate, populateRoles, Gj.ubahBaris)
router.delete('/gaji/baris/:barisId', authenticate, populateRoles, Gj.hapusBaris)
router.get('/gaji/:id/slip',      authenticate, populateRoles, Gj.getSlipCetak)
router.patch('/gaji/:id',         authenticate, populateRoles, Gj.ubahSlip)
router.post('/gaji/:id/baris',    authenticate, populateRoles, Gj.tambahBaris)
router.patch('/gaji/:id/tanggal', authenticate, populateRoles, Gj.ubahTanggal)
router.post('/gaji/:id/final',    authenticate, populateRoles, Gj.finalSlip)
router.post('/gaji/:id/buka',     authenticate, populateRoles, Gj.bukaSlip)
router.post('/gaji/:id/dibayar',  authenticate, populateRoles, Gj.bayarSlip)
router.get('/update-klien',       authenticate, populateRoles, Uk.getUpdateKlien)
router.post('/update-klien',      authenticate, populateRoles, Uk.catatUpdateKlien)
router.post('/update-klien/feedback', authenticate, populateRoles, Uk.setFeedbackTalent)
router.get('/update-klien/:orderId/riwayat', authenticate, populateRoles, Uk.getRiwayatUpdateKlien)
router.patch('/update-klien/catatan/:id', authenticate, populateRoles, Uk.ubahCatatanUpdateKlien)
router.delete('/update-klien/catatan/:id', authenticate, populateRoles, Uk.hapusUpdateKlien)
router.get('/klien',             authenticate, populateRoles, Kl.getKlien)
router.post('/klien',            authenticate, populateRoles, Kl.tambahKlien)
router.patch('/klien/:id',       authenticate, populateRoles, Kl.ubahKlien)
router.post('/klien/:id/gabung', authenticate, populateRoles, Kl.gabungKlien)
router.delete('/klien/:id',      authenticate, populateRoles, Kl.hapusKlien)
router.get('/freelancer',        authenticate, populateRoles, Fl.getFreelancer)
router.post('/freelancer',       authenticate, populateRoles, Fl.tambahFreelancer)
router.patch('/freelancer/:id',  authenticate, populateRoles, Fl.ubahFreelancer)
router.delete('/freelancer/:id', authenticate, populateRoles, Fl.hapusFreelancer)
router.post('/orders',           authenticate, populateRoles, buatOrder)
router.patch('/orders/:id/tahap', authenticate, populateRoles, pindahTahap)

// ── Marketing (adaptasi OGS) ──
const mk = (m, path, fn) => router[m]('/marketing' + path, authenticate, populateRoles, fn)
mk('get', '/ruang', Mk.getRuang)
mk('post', '/aktivitas', Mk.buatAktivitas)
mk('patch', '/aktivitas/:id', Mk.ubahAktivitas)
mk('delete', '/aktivitas/:id', Mk.hapusAktivitas)
mk('get', '/aktivitas-rincian', Mk.getRincianAktivitas) // Koordinator melihat isi aktivitas per marketer (22 Nov 2026)
mk('get', '/rencana', Mk.getRencana)
mk('put', '/rencana', Mk.simpanRencana)
mk('get', '/akun', Mk.getAkun)
mk('put', '/akun/penugasan', Mk.simpanPenugasanAkun)
mk('get', '/profil', Mk.getProfil)
mk('put', '/profil', Mk.simpanProfil)
mk('get', '/log', Mk.getLog)
mk('put', '/log', Mk.simpanLog)
mk('get', '/lead', Mk.getLead)
mk('post', '/lead', Mk.buatLead)
mk('patch', '/lead/:id', Mk.ubahLead)
mk('delete', '/lead/:id', Mk.hapusLead)
mk('post', '/lead/:id/jadi-order', Mk.jadiOrder)
mk('get', '/insight', Mk.getInsight)
mk('get', '/dashboard', Mk.getDashboard)


// ── Keuangan (laporan omset, pengeluaran, kas, dana luar kas — data Ekosistem yang sama) ──
const kg = (m, path, fn) => router[m]('/keuangan' + path, authenticate, populateRoles, fn)
kg('get', '/status', Kg.getStatus)
kg('get', '/bulanan', Kg.getBulanan)
kg('get', '/laporan', Kg.getRiwayat)
kg('post', '/laporan', Kg.buatLaporan)
kg('put', '/laporan/:id', Kg.ubahLaporan)
kg('delete', '/laporan/:id', Kg.hapusLaporan)
kg('get', '/pengeluaran', Kg.getPengeluaran)
kg('post', '/pengeluaran', Kg.buatPengeluaran)
kg('put', '/pengeluaran/:id', Kg.ubahPengeluaran)
kg('delete', '/pengeluaran/:id', Kg.hapusPengeluaran)
kg('get', '/saldo/:studioId', Kg.getSaldo)
kg('put', '/saldo/:studioId/:id', Kg.ubahSaldo)
kg('get', '/dana-luar-kas', Kg.getDanaLuar)
kg('get', '/bayangan', Kg.getBayangan) // omzet dari order vs Laporan Omset (tampilan bayangan)
kg('put', '/dana-luar-kas', Kg.simpanDanaLuar)

// ── Akun jualan & "Mulai di sini" ──
router.get('/mulai',               authenticate, populateRoles, Mu.getMulai)
router.post('/mulai/alur',        authenticate, populateRoles, Mu.setAlurDisetujui)
router.get('/telegram',           authenticate, populateRoles, Mu.getTelegram)
router.post('/telegram/kode',     authenticate, Mu.kodeLimiter, populateRoles, Mu.buatKodeTelegram)
router.delete('/telegram',        authenticate, populateRoles, Mu.putuskanTelegram)
router.get('/akun-jualan',         authenticate, populateRoles, Ak.getAkunJualan)
router.post('/akun-jualan',        authenticate, populateRoles, Ak.buatAkunJualan)
router.patch('/akun-jualan/:id',   authenticate, populateRoles, Ak.ubahAkunJualan)
router.delete('/akun-jualan/:id',  authenticate, populateRoles, Ak.hapusAkunJualan)
router.put('/akun-jualan/:id/pj',  authenticate, populateRoles, Ak.aturPjAkun) // penanggung jawab akun (15 Des 2026)

// ── Analitik produksi (adaptasi OGS) & kalender kerja ──
router.get('/analitik/nadi',        authenticate, populateRoles, An.getNadi)
router.get('/analitik/kinerja',     authenticate, populateRoles, An.getKinerja)
router.get('/analitik/kinerja-saya', authenticate, populateRoles, An.getKinerjaSaya)
router.get('/analitik/revisi',      authenticate, populateRoles, An.getRevisi)
router.get('/analitik/tren',        authenticate, populateRoles, An.getTren)
router.get('/kalender/libur',       authenticate, populateRoles, An.getLibur)
router.post('/kalender/libur',      authenticate, populateRoles, An.tambahLibur)
router.delete('/kalender/libur/:id', authenticate, populateRoles, An.hapusLibur)

// ── Detail order: item/add-on, termin pembayaran, catatan proyek, tagihan (adaptasi OGS) ──
router.patch('/orders/:id',                       authenticate, populateRoles, Od.editOrder)
router.get('/orders/:id/detail',                  authenticate, populateRoles, Od.getDetail)
router.post('/orders/:id/batal',                  authenticate, populateRoles, Od.batalkanOrder)
router.post('/orders/:id/cancel-klien',           authenticate, populateRoles, Od.cancelKlien)
router.post('/orders/:id/pulihkan',               authenticate, populateRoles, Od.pulihkanOrder)
router.get('/orders-batal',                       authenticate, populateRoles, Od.getOrderBatal)
router.get('/orders-selesai',                       authenticate, populateRoles, Od.getOrderSelesai)
router.put('/orders/:id/item',                    authenticate, populateRoles, Od.simpanItem)
router.post('/orders/:id/samakan-nilai',          authenticate, populateRoles, Od.samakanNilai)
router.patch('/orders/:id/isian-khusus',          authenticate, populateRoles, Od.simpanIsianKhusus)
router.post('/orders/:id/termin',                 authenticate, populateRoles, Od.buatTermin)
router.patch('/orders/:id/termin/:terminId',      authenticate, populateRoles, Od.ubahTermin)
router.delete('/orders/:id/termin/:terminId',     authenticate, populateRoles, Od.hapusTermin)
router.post('/orders/:id/catatan',                authenticate, populateRoles, Od.buatCatatan)
router.delete('/orders/:id/catatan/:catatanId',   authenticate, populateRoles, Od.hapusCatatan)
router.get('/piutang',                            authenticate, populateRoles, Od.getPiutang)

// ── Biaya, pendapatan & kas (adaptasi OGS; mode bayangan) — semua di bawah /api/circle/kas ──
const ks = (m, path, fn) => router[m]('/kas' + path, authenticate, populateRoles, Ks[fn])
ks('get', '/biaya', 'getBiaya')
ks('post', '/biaya', 'buatBiaya')
ks('patch', '/biaya/:id', 'ubahBiaya')
ks('post', '/biaya/:id/setuju', 'setujuiBiaya')
ks('post', '/biaya/:id/bayar', 'bayarBiaya')
ks('post', '/biaya/:id/kunci', 'kunciBiaya')
ks('delete', '/biaya/:id', 'hapusBiaya')
ks('get', '/kategori-biaya', 'getKategoriBiaya')
ks('post', '/kategori-biaya', 'simpanKategoriBiaya')
ks('get', '/pendapatan', 'getPendapatan')
ks('post', '/penarikan', 'buatPenarikan')
ks('patch', '/penarikan/:id', 'ubahPenarikan')
ks('delete', '/penarikan/:id', 'hapusPenarikan')
ks('post', '/transfer', 'buatTransfer')
ks('patch', '/transfer/:id', 'ubahTransfer')
ks('delete', '/transfer/:id', 'hapusTransfer')
ks('post', '/transfer/:id/terkirim', 'transferTerkirim')
ks('post', '/transfer/:id/konfirmasi', 'konfirmasiTransfer')
ks('post', '/tertahan', 'buatTertahan')
ks('delete', '/tertahan/:id', 'hapusTertahan')
ks('post', '/tertahan/:id/lepas', 'lepasTertahan')
ks('get', '/saldo-platform', 'getSaldoPlatform')
ks('put', '/saldo-platform', 'simpanSaldoPlatform')
ks('get', '/dompet', 'getDompet')
ks('put', '/dompet', 'simpanDompet')
ks('get', '/mutasi', 'getMutasi')
ks('post', '/mutasi/impor', 'imporMutasi')
ks('delete', '/mutasi/:id', 'hapusMutasi')
ks('get', '/mutasi/:id/kandidat', 'getKandidat')
ks('post', '/mutasi/:id/cocok', 'cocokkanMutasi')
ks('post', '/mutasi/:id/abaikan', 'abaikanMutasi')
ks('post', '/mutasi/:id/lepas', 'lepasMutasi')
ks('post', '/rekon/otomatis', 'rekonOtomatis')
ks('get', '/rekon/ringkasan', 'getRingkasRekon')
ks('get', '/saldo-bank', 'getSaldoBank')
ks('put', '/saldo-bank', 'simpanSaldoBank')

// ── Buku besar & tutup bulan (adaptasi OGS Finance V2/V4; mode bayangan) — /api/circle/buku ──
const bk = (m, path, fn) => router[m]('/buku' + path, authenticate, populateRoles, Bk[fn])
bk('get', '/kategori', 'getKategori')
bk('post', '/kategori', 'simpanKategori')
bk('get', '/ringkasan', 'getRingkasan')
bk('get', '/rincian', 'getRincian')
bk('get', '/laba-rugi', 'getLabaRugi')
bk('get', '/rentang', 'getRentang')
bk('get', '/rencana', 'getRencana')
bk('get', '/ringkasan-circle', 'getRingkasanCircle')
bk('post', '/entri', 'buatEntri')
bk('delete', '/entri/:id', 'hapusEntri')
bk('get', '/item-tetap', 'getItemTetap')
bk('post', '/item-tetap', 'buatItemTetap')
bk('patch', '/item-tetap/:id', 'ubahItemTetap')
bk('put', '/item-tetap/:id/bulan', 'ubahItemTetapBulan')
bk('put', '/kas-awal', 'simpanKasAwal')
bk('get', '/rekening', 'getRekening') // rekening unit dari Bio Ekosistem (12 Nov 2026)
bk('put', '/saldo-awal-rekening', 'simpanSaldoAwalRekening')
bk('post', '/pindah', 'buatPindah')
bk('delete', '/pindah/:id', 'hapusPindah')
bk('post', '/bayar-rutin', 'bayarRutin')          // tandai biaya rutin dibayar (tanggal + rekening), 12 Nov 2026
bk('post', '/bayar-rutin/batal', 'batalBayarRutin')
bk('post', '/samakan-bio', 'samakanBio') // tulis saldo Bio Ekosistem dari circle — dipicu koordinator (opsi 2)
bk('post', '/tutup', 'tutupBulan')
bk('post', '/buka-lagi', 'bukaLagi')

// ── Penugasan per tahap, antrean, keahlian, penugasan otomatis (adaptasi OGS) ──
router.get('/antrean', authenticate, populateRoles, Pn.getAntrean)
router.put('/antrean/urutan', authenticate, populateRoles, Pn.urutkanAntreanOrang)
router.get('/antrean-saya', authenticate, populateRoles, Pn.getAntreanSaya)
router.post('/penugasan/:id/tunda', authenticate, populateRoles, Pn.ubahTunda) // tunda / masukkan antrean talent (12 Nov 2026)
router.post('/keahlian/dari-riwayat', authenticate, populateRoles, Pn.isiKeahlianDariRiwayat)
router.patch('/penugasan/:id', authenticate, populateRoles, Pn.ubahPenugasan)
router.post('/orders/:id/tim', authenticate, populateRoles, Pn.tambahTimOrder)
router.patch('/orders/:id/tim/:assignmentId', authenticate, populateRoles, Pn.ubahTimOrder)
router.delete('/orders/:id/tim/:assignmentId', authenticate, populateRoles, Pn.hapusTimOrder)
router.post('/orders/:id/tim/:assignmentId/berhenti', authenticate, populateRoles, Pn.berhentiTimOrder)
router.post('/orders/:id/tim/:assignmentId/aktifkan', authenticate, populateRoles, Pn.aktifkanTimOrder)
router.post('/orders/:id/tugaskan-otomatis', authenticate, populateRoles, Pn.tugaskanOtomatis)
router.get('/orders/:id/saran', authenticate, populateRoles, Pn.getSaran)
router.patch('/orders/:id/profil', authenticate, populateRoles, Pn.ubahProfilOrder)
router.get('/keahlian', authenticate, populateRoles, Pn.getKeahlian)
router.put('/keahlian', authenticate, populateRoles, Pn.simpanKeahlian)
router.delete('/keahlian/:id', authenticate, populateRoles, Pn.hapusKeahlian)
router.put('/pengaturan-penugasan', authenticate, populateRoles, Pn.simpanPengaturan)

// ── Diskusi keputusan & otomatisasi (adaptasi OGS) ──
router.get('/diskusi/opsi', authenticate, populateRoles, Dk.getDiskusiOpsi)
router.get('/diskusi/belum-dibaca', authenticate, populateRoles, Dk.getBelumDibaca)
router.get('/diskusi', authenticate, populateRoles, Dk.getDiskusi)
router.post('/diskusi', authenticate, populateRoles, Dk.buatDiskusi)
router.get('/diskusi/:id', authenticate, populateRoles, Dk.getDetailDiskusi)
router.patch('/diskusi/:id', authenticate, populateRoles, Dk.ubahDiskusi)
router.post('/diskusi/:id/pesan', authenticate, populateRoles, Dk.kirimPesan)
router.delete('/diskusi/:id/pesan/:pesanId', authenticate, populateRoles, Dk.hapusPesan)
router.post('/diskusi/:id/putuskan', authenticate, populateRoles, Dk.putuskanDiskusi)
router.post('/diskusi/:id/batalkan', authenticate, populateRoles, Dk.batalkanDiskusi)
router.post('/diskusi/:id/peserta', authenticate, populateRoles, Dk.tambahPeserta)
router.delete('/diskusi/:id/peserta/:userId', authenticate, populateRoles, Dk.hapusPeserta)
router.get('/otomasi/peringatan', authenticate, populateRoles, Dk.getPeringatan)
router.post('/otomasi/eskalasi', authenticate, populateRoles, Dk.jalankanEskalasi)

// ── Skor eksekutif & Kaizen (adaptasi OGS) ──
router.get('/kaizen/eksekutif', authenticate, populateRoles, Kz.getEksekutif)
router.get('/kaizen/omzet', authenticate, populateRoles, Kz.getOmzetTahun)
router.get('/kaizen/siklus', authenticate, populateRoles, Kz.getSiklus)
router.get('/kaizen/keterlambatan', authenticate, populateRoles, Kz.getKeterlambatan)
router.get('/kaizen/ketepatan', authenticate, populateRoles, Kz.getKetepatan)
router.get('/kaizen/target', authenticate, populateRoles, Kz.getTarget)
router.put('/kaizen/target', authenticate, populateRoles, Kz.simpanTarget)
router.get('/kaizen/tindakan', authenticate, populateRoles, Kz.getTindakan)
router.post('/kaizen/tindakan', authenticate, populateRoles, Kz.buatTindakan)
router.patch('/kaizen/tindakan/:id', authenticate, populateRoles, Kz.ubahTindakan)

// ── Kehadiran, check-in harian & kalender (adaptasi OGS) ──
router.get('/kehadiran/hari-ini', authenticate, populateRoles, Kh.getHariIni)
router.post('/kehadiran/catat', authenticate, populateRoles, Kh.catatKehadiran)
router.post('/kehadiran/lembur', authenticate, populateRoles, Kh.catatLembur)
router.get('/kehadiran/order-lembur', authenticate, populateRoles, Kh.getOrderLembur)
router.get('/kehadiran/riwayat', authenticate, populateRoles, Kh.getRiwayat)
router.get('/kehadiran/cuti', authenticate, populateRoles, Kh.getCutiSaya)
router.post('/kehadiran/cuti', authenticate, populateRoles, Kh.ajukanCuti)
router.post('/kehadiran/cuti/:id/batal', authenticate, populateRoles, Kh.batalkanCuti)
router.get('/kehadiran/kotak-cuti', authenticate, populateRoles, Kh.getKotakCuti)
router.post('/kehadiran/cuti/:id/setujui', authenticate, populateRoles, Kh.setujuiCuti)
router.post('/kehadiran/cuti/:id/tolak', authenticate, populateRoles, Kh.tolakCuti)
// Aturan & persetujuan lembur per unit (koordinator menentukan sendiri; Payroll Ekosistem membaca aturan ini)
router.get('/lembur/aturan', authenticate, populateRoles, Kh.getAturanLembur)
router.put('/lembur/aturan', authenticate, populateRoles, Kh.simpanAturanLembur)
router.get('/kehadiran/jam-kerja', authenticate, populateRoles, Kh.getJamKerja) // jam kerja per unit + pulang otomatis (16 Nov 2026)
router.put('/kehadiran/jam-kerja', authenticate, populateRoles, Kh.simpanJamKerja)
router.get('/kehadiran/lokasi-kantor', authenticate, populateRoles, Kh.getLokasiKantor) // lokasi kantor unit → WFO/WFA otomatis (20 Nov 2026)
router.put('/kehadiran/lokasi-kantor', authenticate, populateRoles, Kh.simpanLokasiKantor)
router.delete('/kehadiran/lokasi-kantor', authenticate, populateRoles, Kh.hapusLokasiKantor)
router.get('/lembur/level', authenticate, populateRoles, Kh.getLevelLembur)
router.put('/lembur/level', authenticate, populateRoles, Kh.simpanLevelLembur)
router.get('/lembur/tahap', authenticate, populateRoles, Kh.getTahapLembur)
router.put('/lembur/tahap', authenticate, populateRoles, Kh.simpanTahapLembur)
router.get('/lembur/usulan', authenticate, populateRoles, Kh.getUsulanLembur)
router.get('/lembur/menunggu', authenticate, populateRoles, Kh.getLemburMenunggu)
// Lembur dari tugas yang ditunda (22 Nov 2026): admin menilai calon lembur → usulan → Koordinator menyetujui
router.get('/lembur/calon', authenticate, populateRoles, Lb.getLemburCalon)
router.post('/lembur/calon', authenticate, populateRoles, Lb.tandaiLembur)
router.post('/lembur/:id/usul', authenticate, populateRoles, Lb.usulLembur)
router.post('/lembur/:id/setujui', authenticate, populateRoles, Kh.setujuiLembur)
router.post('/lembur/:id/tolak', authenticate, populateRoles, Kh.tolakLembur)
router.get('/kehadiran/roster', authenticate, populateRoles, Kh.getRoster)
router.get('/kehadiran/rekap', authenticate, populateRoles, Kh.getRekap)
router.get('/kehadiran/lupa-pulang', authenticate, populateRoles, Kh.getLupaPulang)
router.post('/kehadiran/koreksi-pulang', authenticate, populateRoles, Kh.koreksiPulang)
router.get('/kehadiran/terlambat', authenticate, populateRoles, Kh.getTerlambat)
router.get('/checkin/hari-ini', authenticate, populateRoles, Kh.getCheckInHariIni)
router.post('/checkin', authenticate, populateRoles, Kh.kirimCheckIn)
router.post('/checkin/lewati', authenticate, populateRoles, Kh.lewatiCheckIn)
router.get('/checkin/tim', authenticate, populateRoles, Kh.getCheckInTim)
router.get('/kalender', authenticate, populateRoles, Kh.getKalenderBulan)
router.get('/info', authenticate, populateRoles, getInfo)
// Manifest & SOP (Karsa, 27 Nov 2026)
router.get('/manifest', authenticate, populateRoles, Ms.manifestStudio)
router.put('/manifest', authenticate, populateRoles, Ms.tulisManifest)
router.get('/sop', authenticate, populateRoles, Ms.sopStudio)
router.post('/sop', authenticate, populateRoles, Ms.tambahSop)
router.put('/sop/:id', authenticate, populateRoles, Ms.ubahSop)
router.delete('/sop/:id', authenticate, populateRoles, Ms.hapusSop) // Info & Dokumen dari web pusat (Karsa, 27 Nov 2026)
router.post('/kalender/acara', authenticate, populateRoles, Kh.buatAcara)
router.patch('/kalender/acara/:id', authenticate, populateRoles, Kh.ubahAcara)
router.delete('/kalender/acara/:id', authenticate, populateRoles, Kh.hapusAcara)
router.post('/kalender/acara/:id/hentikan', authenticate, populateRoles, Kh.hentikanAcara)

// ── Refleksi mingguan (adaptasi OGS SDM) ──
router.get('/refleksi/saya', authenticate, populateRoles, Rf.getSaya)
router.post('/refleksi', authenticate, populateRoles, Rf.buatRefleksi)
router.patch('/refleksi/:id', authenticate, populateRoles, Rf.ubahRefleksi)
router.get('/refleksi/tim', authenticate, populateRoles, Rf.getTim)
router.get('/refleksi/orang/:userId', authenticate, populateRoles, Rf.getOrang)
router.post('/refleksi/:id/komentar', authenticate, populateRoles, Rf.tambahKomentar)
router.delete('/refleksi/komentar/:id', authenticate, populateRoles, Rf.hapusKomentar)

// ── LTK (Lempar-Terima Kerjaan) & Tagihan komunitas (adaptasi OGS; sisi staf) ──
router.get('/ltk/opsi', authenticate, populateRoles, Lt.getOpsi)
router.get('/kategori-order', authenticate, populateRoles, Lt.getKategoriOrder)
router.post('/kategori-order', authenticate, populateRoles, Lt.tambahKategoriOrder)
router.patch('/kategori-order/:id', authenticate, populateRoles, Lt.gantiNamaKategoriOrder)
router.delete('/kategori-order/:id', authenticate, populateRoles, Lt.hapusKategoriOrder)
router.get('/ltk', authenticate, populateRoles, Lt.getDaftar)
router.post('/ltk', authenticate, populateRoles, Lt.buatKasus)
router.get('/ltk/:id', authenticate, populateRoles, Lt.getDetail)
router.patch('/ltk/:id', authenticate, populateRoles, Lt.ubahKasus)
router.delete('/ltk/:id', authenticate, populateRoles, Lt.hapusKasus)
router.post('/ltk/:id/ajukan', authenticate, populateRoles, Lt.ajukan)
router.post('/ltk/:id/negosiasi', authenticate, populateRoles, Lt.mulaiNegosiasi)
router.post('/ltk/:id/deal', authenticate, populateRoles, Lt.deal)
router.post('/ltk/:id/tolak', authenticate, populateRoles, Lt.tolak)
router.post('/ltk/:id/batal', authenticate, populateRoles, Lt.batalkan)
router.post('/ltk/:id/catatan', authenticate, populateRoles, Lt.tambahCatatan)
router.post('/ltk/:id/konversi', authenticate, populateRoles, Lt.konversi)
router.get('/ltk/:id/order-lempar', authenticate, populateRoles, Lt.getOrderUntukLempar)
router.post('/ltk/:id/hubungkan', authenticate, populateRoles, Lt.hubungkanLempar)
router.get('/tagihan/klien', authenticate, populateRoles, Tg.getKlien)
router.get('/tagihan/penerbit', authenticate, populateRoles, Tg.getPengaturanInvoice)
router.put('/tagihan/penerbit', authenticate, populateRoles, Tg.simpanPengaturanInvoice)
router.get('/tagihan/layak', authenticate, populateRoles, Tg.getLayak)
router.get('/tagihan', authenticate, populateRoles, Tg.getDaftar)
router.post('/tagihan', authenticate, populateRoles, Tg.buat)
router.get('/tagihan/:id', authenticate, populateRoles, Tg.getDetail)
router.patch('/tagihan/:id', authenticate, populateRoles, Tg.ubah)
router.post('/tagihan/:id/tagih', authenticate, populateRoles, Tg.tagih)
router.post('/tagihan/:id/draft', authenticate, populateRoles, Tg.kembaliDraft)
router.post('/tagihan/:id/batal', authenticate, populateRoles, Tg.batalkan)
router.post('/tagihan/:id/aktifkan', authenticate, populateRoles, Tg.aktifkanLagi)
router.post('/tagihan/:id/lunas', authenticate, populateRoles, Tg.lunas)
router.get('/orders/:id/invoice', authenticate, populateRoles, Tg.getInvoiceOrder)   // invoice DP/Pelunasan per order (12 Nov 2026)
router.post('/orders/:id/invoice', authenticate, populateRoles, Tg.buatInvoiceOrder)

// ── Timeline, jenis order, laporan harian marketer, checklist setoran (adaptasi OGS) ──
router.get('/analitik/timeline', authenticate, populateRoles, Tb.getTimeline)
router.get('/analitik/jenis-order', authenticate, populateRoles, Tb.getJenisOrder)
router.get('/marketing/laporan-harian', authenticate, populateRoles, Tb.getLaporanHarian)
router.get('/setoran', authenticate, populateRoles, Tb.getSetoran)
router.post('/setoran', authenticate, populateRoles, Tb.catatSetoran)
router.delete('/setoran/:id', authenticate, populateRoles, Tb.hapusSetoran)

// ── Beranda, urgent, task selesai, progres harian, kontribusi, beban kerja (adaptasi OGS) ──
router.get('/beranda', authenticate, populateRoles, Lp.getBeranda)
router.post('/penugasan/:id/mendesak', authenticate, populateRoles, Lp.toggleMendesak)
router.get('/tugas-selesai', authenticate, populateRoles, Lp.getTugasSelesai)
router.post('/penugasan/:id/batal-selesai', authenticate, populateRoles, Lp.batalSelesai)
router.get('/progres-harian', authenticate, populateRoles, Lp.getProgresHarian)
router.get('/kontribusi', authenticate, populateRoles, Lp.getKontribusi)
router.get('/kontribusi/detail', authenticate, populateRoles, Lp.getKontribusiDetail)
router.get('/beban-kerja', authenticate, populateRoles, Lp.getBebanKerja)

// ── Audit OGS 8–12: pembayaran, tautan & selesaikan-semua, pipeline, riwayat login, pratinjau pengingat ──
router.get('/pembayaran', authenticate, populateRoles, Op.getPembayaran)
// Bayar freelance (12 Nov 2026): utang fee freelance → DP/lunas, otomatis jadi biaya unit
// Kolom khusus order per studio (12 Nov 2026)
router.get('/kolom-khusus', authenticate, populateRoles, Kk.getKolom)
router.post('/kolom-khusus', authenticate, populateRoles, Kk.tambahKolom)
router.patch('/kolom-khusus/:id', authenticate, populateRoles, Kk.ubahKolom)
router.delete('/kolom-khusus/:id', authenticate, populateRoles, Kk.hapusKolom)
router.get('/bayar-freelance', authenticate, populateRoles, Bf.getBayarFreelance)
router.post('/bayar-freelance/:id/bayar', authenticate, populateRoles, Bf.bayarFreelance)
router.post('/bayar-freelance/:id/batal', authenticate, populateRoles, Bf.batalBayarFreelance)
router.post('/bayar-freelance/:id/ajukan', authenticate, populateRoles, Bf.ajukanBayarFreelance) // ajuan admin → Koordinator (16 Nov 2026)
router.post('/bayar-freelance/:id/batal-ajuan', authenticate, populateRoles, Bf.batalAjuanFreelance)
router.put('/orders/:id/tautan', authenticate, populateRoles, Op.ubahTautan)
router.post('/orders/:id/selesaikan-semua', authenticate, populateRoles, Op.selesaikanSemua)
router.get('/pipeline', authenticate, populateRoles, Op.getPipeline)
router.get('/riwayat-login', authenticate, populateRoles, Op.getRiwayatLogin)
router.get('/pengingat/pratinjau', authenticate, populateRoles, Op.getPratinjauPengingat)

router.get('/admin-market', authenticate, populateRoles, Op.getAdminMarket)
router.post('/admin-market', authenticate, populateRoles, Op.tambahAdminMarket)
router.delete('/admin-market/:id', authenticate, populateRoles, Op.hapusAdminMarket)
router.put('/admin-market/:id/akun', authenticate, populateRoles, Op.ubahAkunAdminMarket) // admin per akun jualan (12 Nov 2026)

router.get('/penjualan', authenticate, populateRoles, Pj.getPenjualan)
router.get('/kurs', authenticate, populateRoles, Pj.getKurs)
router.get('/penjualan/target', authenticate, populateRoles, Pj.getTargetAkun)
router.put('/penjualan/target', authenticate, populateRoles, Pj.simpanTargetAkun)

router.get('/peta-alur', authenticate, populateRoles, Lp.getPetaAlur)
router.get('/rekap-kerja', authenticate, populateRoles, Lp.getRekapKerja)

router.get('/slip-saya', authenticate, populateRoles, Op.getSlipSaya)

router.get('/manajemen', authenticate, populateRoles, Pj.getManajemen)

router.get('/stream', authenticate, (req, res) => {
  if (req.user?.aud !== 'circle' || !req.user.cs) return res.status(403).json({ success: false, message: 'Hanya untuk web circle' })
  req.socket.setTimeout(0); req.socket.setNoDelay(true)
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
  res.flushHeaders?.()
  res.write('event: siap\ndata: {}\n\n')
  daftarkan(res, req.user.cs, req.user.id)
})

router.get('/impersonasi/kandidat', authenticate, populateRoles, Op.getKandidatImpersonasi)
router.get('/impersonasi/log', authenticate, populateRoles, Op.getLogImpersonasi)
router.post('/impersonasi', authenticate, populateRoles, Op.mulaiImpersonasi)

router.get('/profil-sdm', authenticate, populateRoles, Op.getProfilSdm)
router.put('/profil-sdm', authenticate, populateRoles, Op.simpanProfilSdm)
router.get('/manpower', authenticate, populateRoles, Op.getManpower)

// Profil saya, kartu Tim, mentor (Karsa Circle, tahap 6, 26 Nov 2026)
router.get('/profil-saya',              authenticate, populateRoles, Pf.getProfilSaya)
router.put('/profil-saya',              authenticate, populateRoles, Pf.simpanProfilSaya)
// Ganti password dari web kerja (Karsa, 28 Nov 2026): Admin dan Talent tidak bisa masuk web pusat.
// Sama dengan POST /api/profile/password: wajib password lama, minimal 8 karakter, maks 10 percobaan per 15 menit.
const passwordLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false, message: { success: false, message: 'Terlalu banyak percobaan, coba lagi dalam 15 menit' } })
router.post('/profil-saya/password',    authenticate, passwordLimiter, changePassword)
router.get('/tim-kartu',                authenticate, populateRoles, Pf.getTimKartu)
router.put('/tim-kartu/:userId/nda',    authenticate, populateRoles, Pf.simpanNda)
router.get('/tim-kartu/:userId/nda-berkas', authenticate, populateRoles, Pf.unduhNdaHr)
router.get('/mentor',                   authenticate, populateRoles, Mn.daftar)
router.post('/mentor',                  authenticate, populateRoles, Mn.tambah)
router.patch('/mentor/:id',             authenticate, populateRoles, Mn.ubah)
router.delete('/mentor/:id',            authenticate, populateRoles, Mn.hapus)
router.put('/mentor/:id/bayar',         authenticate, populateRoles, Mn.bayar)

// Jadwal rutin Arus Kas (Karsa Circle, tahap 5, 26 Nov 2026)
router.get('/jadwal',              authenticate, populateRoles, Jd.daftar)
router.post('/jadwal',             authenticate, populateRoles, Jd.tambah)
router.delete('/jadwal/:id',       authenticate, populateRoles, Jd.hapus)
router.put('/jadwal/:id/centang',  authenticate, populateRoles, Jd.centang)

// Catatan pemasukan sederhana (Karsa Circle, 26 Nov 2026) — tanpa alur tahapan
router.get('/pemasukan',            authenticate, populateRoles, Pm.daftar)
router.post('/pemasukan',           authenticate, populateRoles, Pm.tambah)
router.patch('/pemasukan/:id/lunas', authenticate, populateRoles, Pm.aturLunas)
router.delete('/pemasukan/:id',     authenticate, populateRoles, Pm.hapus)
// Daily Sheet (Karsa Circle, 27 Nov 2026) — inbox, order progress, lempar kerjaan
// KPI Admin (9 Des 2026)
router.get('/kpi',                        authenticate, populateRoles, Kp.muat)
router.put('/kpi/centang',                authenticate, populateRoles, Kp.centang)
router.put('/kpi/catatan',                authenticate, populateRoles, Kp.catatan)
router.get('/kpi/rekap',                  authenticate, populateRoles, Kp.rekap)
router.get('/kpi/atur',                   authenticate, populateRoles, Kp.atur)
router.put('/kpi/atur/daftar',            authenticate, populateRoles, Kp.simpanDaftar)
router.delete('/kpi/atur/daftar/:id',     authenticate, populateRoles, Kp.hapusDaftar)
router.put('/kpi/atur/anggota',           authenticate, populateRoles, Kp.aturAnggota)
router.get('/daily-sheet',                authenticate, populateRoles, Ds.muat)
router.get('/daily-sheet/order-saya',     authenticate, populateRoles, Ds.orderSaya) // semua anggota, tanpa uang (30 Nov 2026)
router.post('/daily-sheet/inbox',         authenticate, populateRoles, Ds.tambahInbox)
router.patch('/daily-sheet/inbox/:id',    authenticate, populateRoles, Ds.ubahInbox)
router.delete('/daily-sheet/inbox/:id',   authenticate, populateRoles, Ds.hapusInbox)
router.post('/daily-sheet/order',         authenticate, populateRoles, Ds.tambahOrder)
router.patch('/daily-sheet/order/:id',    authenticate, populateRoles, Ds.ubahOrder)
router.get('/daily-sheet/performa',       authenticate, populateRoles, Ds.muatPerforma)
router.put('/daily-sheet/performa',       authenticate, populateRoles, Ds.simpanPerforma)
router.post('/daily-sheet/performa/slip', authenticate, populateRoles, Ds.kirimKeSlip)
router.post('/daily-sheet/lembur',        authenticate, populateRoles, Ds.catatLembur)

export default router
