'use client'
import { useEffect, useState } from 'react'
import { supabaseBrowser } from '@/lib/supabase/client'
import { createSponsor } from '@/lib/mySponsors'
import Sheet from './Sheet'
import Sponsors from './Sponsors'
const sb = supabaseBrowser()

export default function StaffHome() {
  const [cats, setCats] = useState<any[]>([]); const [cat, setCat] = useState(''); const [name, setName] = useState('')
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null); const [key, setKey] = useState(0)
  useEffect(() => { sb.from('sponsor_categories').select('id,name').order('sort').then(r => setCats(r.data || [])) }, [])
  async function add(e: React.FormEvent) {
    e.preventDefault(); setMsg(null)
    if (!cat) return setMsg({ ok: false, t: 'Choose the sponsor type' })
    if (name.trim().length < 2) return setMsg({ ok: false, t: 'Enter the sponsor name' })
    setBusy(true)
    try { await createSponsor(name.trim(), +cat); setMsg({ ok: true, t: `${name.trim()} added. Choose them in the Stakeholder column below.` }); setName(''); setKey(k => k + 1) }
    catch (x: any) { setMsg({ ok: false, t: x.message }) }
    setBusy(false)
  }
  return (
    <div className="space-y-5">
      <form onSubmit={add} className="card space-y-3 p-4 text-sm">
        <p className="font-semibold text-navy">Add a sponsor</p>
        <div className="grid gap-3 sm:grid-cols-[1fr_1.5fr_auto] sm:items-end">
          <label className="block"><span className="mb-1 block font-medium">Sponsor type</span>
            <select className="input" value={cat} onChange={e => setCat(e.target.value)}><option value="">Choose a type (Governor, Senator, ...)</option>{cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className="block"><span className="mb-1 block font-medium">Sponsor name</span>
            <input className="input" maxLength={120} placeholder="Full name" value={name} onChange={e => setName(e.target.value)} /></label>
          <button className="btn-green" disabled={busy}>{busy ? 'Adding...' : 'Add sponsor'}</button>
        </div>
        {msg && <p className={msg.ok ? 'text-green-700' : 'text-apcred'}>{msg.t}</p>}
      </form>
      <section className="space-y-2"><h2 className="text-lg font-bold text-navy">Enter voters</h2><Sheet canAdd /></section>
      <section className="space-y-2"><h2 className="text-lg font-bold text-navy">My sponsors</h2><Sponsors refreshKey={key} /></section>
    </div>
  )
}
