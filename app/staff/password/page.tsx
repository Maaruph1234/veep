'use client'
import { useState } from 'react'
import { Header, Footer } from '@/components/Chrome'
import { supabaseBrowser } from '@/lib/supabase/client'
export default function ChangePassword() {
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  async function go(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    if (pw !== pw2) return setErr('The two passwords do not match')
    setBusy(true)
    const r = await fetch('/api/change-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) { setErr(j.error || 'Could not change the password'); setBusy(false); return }
    const sb = supabaseBrowser()
    const { data: u } = await sb.auth.getUser()
    if (u.user?.email) await sb.auth.signInWithPassword({ email: u.user.email, password: pw })   // refresh the session
    location.href = '/staff'
  }
  return (
    <div className="hero-bg flex min-h-screen flex-col"><Header dark />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10">
        <form onSubmit={go} className="space-y-4 rounded-3xl bg-white p-7 shadow-2xl">
          <h1 className="text-2xl font-extrabold text-navy">Choose your own password</h1>
          <p className="text-sm text-slate-600">You signed in with a temporary password. Set a new one that only you know. Use at least 10 characters with letters and numbers.</p>
          <input className="input" type="password" autoComplete="new-password" placeholder="New password" value={pw} onChange={e => setPw(e.target.value)} required minLength={10} />
          <input className="input" type="password" autoComplete="new-password" placeholder="Repeat new password" value={pw2} onChange={e => setPw2(e.target.value)} required minLength={10} />
          {err && <p className="text-sm font-medium text-apcred">{err}</p>}
          <button className="btn-green w-full" disabled={busy}>{busy ? 'Saving...' : 'Save and continue'}</button>
        </form>
      </main><Footer dark /></div>
  )
}
