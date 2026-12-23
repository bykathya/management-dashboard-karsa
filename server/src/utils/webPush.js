// Web Push (23 Des 2026): notifikasi HP/laptop untuk fitur Produksi, tanpa library tambahan.
// Protokol: VAPID (RFC 8292) + enkripsi aes128gcm (RFC 8291). Kunci VAPID dari env VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY;
// bila kosong dibuat sekali dan disimpan di server/private/vapid.json (folder private tidak di git, izin 600).
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import prisma from '../prisma.js'

const b64u = (buf) => Buffer.from(buf).toString('base64url')
const dariB64u = (s) => Buffer.from(String(s), 'base64url')
const FOLDER = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../private')
const BERKAS = path.join(FOLDER, 'vapid.json')

let kunci = null
export function kunciVapid() {
  if (kunci) return kunci
  let pub = process.env.VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY
  if (!pub || !priv) {
    try { ({ pub, priv } = JSON.parse(fs.readFileSync(BERKAS, 'utf8'))) } catch {
      const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys()
      pub = b64u(ecdh.getPublicKey()); priv = b64u(ecdh.getPrivateKey())
      fs.mkdirSync(FOLDER, { recursive: true })
      // 'wx': kalau proses lain (server/bot) sudah membuat duluan, pakai milik mereka supaya kuncinya sama
      try { fs.writeFileSync(BERKAS, JSON.stringify({ pub, priv }), { mode: 0o600, flag: 'wx' }) } catch { ({ pub, priv } = JSON.parse(fs.readFileSync(BERKAS, 'utf8'))) }
    }
  }
  const p = dariB64u(pub)
  const key = crypto.createPrivateKey({ key: { kty: 'EC', crv: 'P-256', d: b64u(Buffer.concat([Buffer.alloc(32), dariB64u(priv)]).subarray(-32)), x: b64u(p.subarray(1, 33)), y: b64u(p.subarray(33, 65)) }, format: 'jwk' })
  kunci = { pub, key }
  return kunci
}

function jwtVapid(aud) {
  const { key } = kunciVapid()
  const kepala = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))
  const isi = b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: process.env.VAPID_SUBJECT || 'mailto:admin@karsa.network' }))
  const tanda = crypto.sign('sha256', Buffer.from(`${kepala}.${isi}`), { key, dsaEncoding: 'ieee-p1363' })
  return `${kepala}.${isi}.${b64u(tanda)}`
}

const hmac = (k, d) => crypto.createHmac('sha256', k).update(d).digest()
// Enkripsi pesan untuk satu langganan (RFC 8291, satu record)
export function enkripsi(teks, p256dh, auth, { salt = crypto.randomBytes(16), ecdh = null } = {}) {
  const uaPub = dariB64u(p256dh), rahasia = dariB64u(auth)
  if (!ecdh) { ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys() }
  const asPub = ecdh.getPublicKey()
  const bersama = ecdh.computeSecret(uaPub)
  const ikm = hmac(hmac(rahasia, bersama), Buffer.concat([Buffer.from('WebPush: info\0'), uaPub, asPub, Buffer.from([1])]))
  const prk = hmac(salt, ikm)
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01', 'binary')).subarray(0, 16)
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01', 'binary')).subarray(0, 12)
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce)
  const isi = Buffer.concat([c.update(Buffer.concat([Buffer.from(teks, 'utf8'), Buffer.from([2])])), c.final(), c.getAuthTag()])
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096)
  return Buffer.concat([salt, rs, Buffer.from([asPub.length]), asPub, isi])
}

async function kirimSatu(l, data) {
  const u = new URL(l.endpoint)
  const r = await fetch(l.endpoint, {
    method: 'POST',
    headers: { TTL: '86400', Urgency: 'high', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Authorization: `vapid t=${jwtVapid(u.origin)}, k=${kunciVapid().pub}` },
    body: enkripsi(JSON.stringify(data), l.p256dh, l.auth),
    signal: AbortSignal.timeout(10000),
  })
  if (r.status === 404 || r.status === 410) await prisma.pushLangganan.delete({ where: { id: l.id } }).catch(() => {})
  else if (!r.ok) console.error('[push]', r.status, u.host)
}

/** Kirim notifikasi ke user. data = { judul, isi, url, tag }. Tidak pernah melempar error (tidak boleh menggagalkan aksi). */
export async function kirimPush(userIds, data) {
  try {
    const ids = [...new Set((userIds ?? []).filter(Boolean))]
    if (!ids.length) return
    const daftar = await prisma.pushLangganan.findMany({ where: { userId: { in: ids }, user: { statusAktif: true } } })
    await Promise.allSettled(daftar.map(l => kirimSatu(l, data)))
  } catch (e) { console.error('[push]', e?.message) }
}
