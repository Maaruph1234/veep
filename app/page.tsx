'use client'
import { useState } from 'react'
import { Header, Footer, Tagline } from '@/components/Chrome'
import { supabaseBrowser } from '@/lib/supabase/client'
export default function Login() {
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    const sb = supabaseBrowser()
    let res: any
    try { res = await sb.auth.signInWithPassword({ email: email.trim(), password: pw }) } catch { setErr('The system is temporarily unavailable. Please try again in a few minutes.'); setBusy(false); return }
    const { data, error } = res
    if (error && (error.status === 0 || error.status >= 500 || /fetch|network|timeout|unavailable/i.test(error.message + error.name))) { setErr('The system is temporarily unavailable. Please try again in a few minutes.'); setBusy(false); return }
    if (error || !data.user) { setErr('Invalid email or password'); setBusy(false); return }
    const { data: p } = await sb.from('profiles').select('role,status').eq('id', data.user.id).maybeSingle()
    if (!p || p.status !== 'active' || !['operator', 'admin'].includes(p.role)) { await sb.auth.signOut(); setErr('Invalid email or password'); setBusy(false); return }
    await sb.rpc('log_event', { p_action: 'login' })
    location.href = p.role === 'admin' ? '/admin' : '/staff'
  }
  return (
    <div className="hero-bg flex min-h-screen flex-col">
      <Header dark />
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-8 px-4 py-10">
        <Tagline />
        <form onSubmit={submit} className="mx-auto w-full max-w-md space-y-4 rounded-3xl border border-white/20 bg-white p-7 shadow-2xl">
          <h1 className="text-2xl font-extrabold text-navy">Operator login</h1>
          <p className="text-sm text-slate-600">Sign in with the email and password given to you by the Directorate.</p>
          <input className="input" type="email" autoComplete="username" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} required />
          <input className="input" type="password" autoComplete="current-password" placeholder="Password" value={pw} onChange={e => setPw(e.target.value)} required />
          {err && <p className="text-sm font-medium text-apcred">{err}</p>}
          <button className="btn-green w-full" disabled={busy}>{busy ? 'Checking...' : 'Log in'}</button>
          <a href="/admin/login" className="block text-center text-xs text-slate-500 underline">Administrator login</a>
        </form>
      </main>
      <Footer dark />
    </div>
  )
}
