'use client'
import { useEffect, useState } from 'react'
import { Header, Footer } from '@/components/Chrome'
import { supabaseBrowser } from '@/lib/supabase/client'
const sb = supabaseBrowser()
export default function Mfa() {
  const [factorId, setFactorId] = useState(''); const [qr, setQr] = useState(''); const [secret, setSecret] = useState('')
  const [code, setCode] = useState(''); const [err, setErr] = useState(''); const [enroll, setEnroll] = useState(false)
  useEffect(() => { (async () => {
    const { data: u } = await sb.auth.getUser(); if (!u.user) { location.href = '/'; return }
    const { data: a } = await sb.auth.mfa.getAuthenticatorAssuranceLevel()
    if (a?.currentLevel === 'aal2') { location.href = '/staff'; return }
    const { data: f } = await sb.auth.mfa.listFactors()
    const ok = f?.totp?.find(x => x.status === 'verified')
    if (ok) { setFactorId(ok.id); return }
    for (const x of f?.totp || []) await sb.auth.mfa.unenroll({ factorId: x.id })   // drop half-finished set-ups
    const r: any = await sb.auth.mfa.enroll({ factorType: "totp" })
    if (r.error || !r.data) { setErr(r.error?.message || 'Could not start set-up'); return }
    setEnroll(true); setFactorId(r.data.id); setQr(r.data.totp.qr_code); setSecret(r.data.totp.secret)
  })() }, [])
  async function go(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    const ch = await sb.auth.mfa.challenge({ factorId })
    if (ch.error || !ch.data) return setErr(ch.error?.message || 'Try again')
    const v = await sb.auth.mfa.verify({ factorId, challengeId: ch.data.id, code: code.trim() })
    if (v.error) return setErr('That code is not right. Try the newest code.')
    location.href = '/staff'
  }
  return (
    <div className="hero-bg flex min-h-screen flex-col"><Header dark />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
        <form onSubmit={go} className="space-y-4 rounded-3xl bg-white p-7 shadow-2xl">
          <h1 className="text-2xl font-extrabold text-navy">{enroll ? 'Set up two-step login' : 'Enter your code'}</h1>
          {enroll && <>
            <p className="text-sm text-slate-600">Scan this with Google Authenticator or a similar app, then enter the 6-digit code it shows.</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {qr && <img src={qr} alt="QR code" className="mx-auto h-44 w-44" />}
            <p className="break-all text-center text-xs text-slate-500">Can&apos;t scan? Type this key: {secret}</p></>}
          {!enroll && <p className="text-sm text-slate-600">Open your authenticator app and enter the 6-digit code.</p>}
          <input className="input text-center tracking-widest" inputMode="numeric" maxLength={6} placeholder="000000" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} required />
          {err && <p className="text-sm font-medium text-apcred">{err}</p>}
          <button className="btn-green w-full" disabled={!factorId}>Continue</button>
        </form>
      </main><Footer dark /></div>
  )
}
