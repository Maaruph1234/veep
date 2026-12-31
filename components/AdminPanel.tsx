'use client'
import { useCallback, useEffect, useState } from 'react'
import { supabaseBrowser } from '@/lib/supabase/client'
import Sheet from './Sheet'
import Sponsors from './Sponsors'
import SponsorPicker, { type Picked } from './SponsorPicker'
const sb = supabaseBrowser()

async function post(url: string, body: any) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`)
  return j
}

function ImportBox({ cats, operators, onDone }: { cats: any[]; operators: any[]; onDone: () => void }) {
  const [rows, setRows] = useState<{ name: string; position: string }[]>([]); const [file, setFile] = useState('')
  const [op, setOp] = useState(''); const [busy, setBusy] = useState(false); const [res, setRes] = useState<any>(null); const [err, setErr] = useState('')
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  const known = new Set(cats.map(c => norm(c.name)))
  const bad = rows.filter(r => !/^\d+$/.test(r.position) && !known.has(norm(r.position)))
  async function pick(f?: File) {
    setRes(null); setErr(''); setRows([]); if (!f) return
    setFile(f.name)
    try {
      const X = await import('xlsx')
      const wb = X.read(await f.arrayBuffer(), { type: 'array' })
      const a: any[][] = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: false })
      if (a.length < 2) return setErr('The file has no rows')
      const h = a[0].map((x: any) => String(x).toLowerCase())
      let ni = h.findIndex(x => /name|sponsor/.test(x)); let pi = h.findIndex(x => /position|category|title|office/.test(x))
      if (ni < 0) ni = 0; if (pi < 0 || pi === ni) pi = ni === 0 ? 1 : 0
      setRows(a.slice(1).map(r => ({ name: String(r[ni] ?? '').trim(), position: String(r[pi] ?? '').trim() })).filter(r => r.name || r.position))
    } catch { setErr('Could not read that file. Use .csv or .xlsx') }
  }
  async function go() {
    setBusy(true); setErr(''); const tot = { added: 0, skipped: 0, errors: [] as string[] }
    try {
      for (let i = 0; i < rows.length; i += 500) {
        const j = await post('/api/admin/sponsors', { action: 'import', rows: rows.slice(i, i + 500), operator_id: op || undefined })
        tot.added += j.added; tot.skipped += j.skipped; tot.errors.push(...(j.errors || []).map((e: string) => e.replace(/Row (\d+)/, (_: string, n: string) => `Row ${+n + i}`)))
      }
      setRes(tot); setRows([]); onDone()
    } catch (e: any) { setErr(e.message); setRes(tot) }
    setBusy(false)
  }
  return (
    <div className="card space-y-3 p-4 text-sm">
      <p className="font-semibold text-navy">Import sponsors from Excel or CSV</p>
      <p className="text-slate-600">Two columns: <b>Name</b> and <b>Position</b>. Position must match one of the 19 positions (for example &quot;Hon. Councillor&quot;). Sponsors with the same name and position already in the system are skipped.</p>
      <input type="file" accept=".csv,.xlsx,.xls" onChange={e => pick(e.target.files?.[0])} />
      {rows.length > 0 && <div className="space-y-2">
        <p><b>{file}</b>: {rows.length} rows read. {bad.length > 0 && <span className="text-apcred">{bad.length} rows have a position that is not recognised and will be skipped (first: &quot;{bad[0].position}&quot;).</span>}</p>
        <label className="block">Assign all of them to an operator (optional)<select className="input mt-1 max-w-xs" value={op} onChange={e => setOp(e.target.value)}><option value="">Leave unassigned</option>{operators.filter(o => o.status === 'active').map(o => <option key={o.id} value={o.id}>{o.full_name}</option>)}</select></label>
        <button className="btn-green" disabled={busy} onClick={go}>{busy ? 'Importing...' : `Import ${rows.length - bad.length} sponsors`}</button></div>}
      {err && <p className="text-apcred">{err}</p>}
      {res && <div className="rounded-xl bg-green-50 p-3"><p><b>{res.added}</b> added, <b>{res.skipped}</b> skipped as duplicates, <b>{res.errors.length}</b> with problems.</p>
        {res.errors.slice(0, 10).map((e: string, i: number) => <p key={i} className="text-xs text-apcred">{e}</p>)}</div>}
    </div>
  )
}

export default function AdminPanel() {
  const [tab, setTab] = useState<'sponsors' | 'operators' | 'import' | 'records' | 'audit'>('sponsors')
  const [ops, setOps] = useState<any[]>([]); const [cats, setCats] = useState<any[]>([]); const [audit, setAudit] = useState<any[]>([])
  const [tot, setTot] = useState<any>({}); const [stats, setStats] = useState<any>({}); const [msg, setMsg] = useState(''); const [key, setKey] = useState(0)
  const [copied, setCopied] = useState(false); const [cred, setCred] = useState<{ who: string; email?: string; password: string } | null>(null)
  const [nOp, setNOp] = useState({ name: '', email: '', see_all: false }); const [picked, setPicked] = useState<Picked[]>([]); const [nSp, setNSp] = useState({ name: '', category_id: '', operator_id: '' })
  const load = useCallback(async () => {
    const [t, s, c, a] = await Promise.all([sb.rpc('sponsor_totals'), sb.rpc('scope_stats'), sb.from('sponsor_categories').select('id,name,quota').order('sort'), sb.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(100)])
    setTot(t.data || {}); setStats(s.data || {}); setCats(c.data || []); setAudit(a.data || [])
    try { const j = await post('/api/admin/operators', { action: 'list' }); setOps(j.operators || []) } catch (e: any) { setMsg(e.message) }
  }, [])
  useEffect(() => { load() }, [load])
  const refresh = () => { setKey(k => k + 1); load() }
  async function act(fn: () => Promise<any>, ok?: (j: any) => void) {
    setMsg('')
    try { const j = await fn(); ok?.(j); refresh() } catch (e: any) { setMsg(e.message) }
  }
  const T = (k: any, l: string) => <button key={k} className={`rounded-full px-5 py-2 text-sm ${tab === k ? 'bg-white font-bold text-navy shadow' : 'font-medium text-white/80 hover:text-white'}`} onClick={() => setTab(k)}>{l}</button>
  const cardFor = (t: string, v: any) => <div key={t} className="card border-t-4 border-t-green-600 p-4"><div className="text-xs text-slate-500">{t}</div><div className="text-3xl font-extrabold text-navy">{v ?? 0}</div></div>
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {cardFor('Sponsors', tot.sponsors)}{cardFor('Not assigned', tot.unassigned)}{cardFor('Voters recorded', tot.records)}{cardFor('Male / Female', `${stats.male ?? 0} / ${stats.female ?? 0}`)}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex flex-wrap rounded-full bg-navy p-1.5">{T('sponsors', 'Sponsors')}{T('operators', 'Operators')}{T('import', 'Import sponsors')}{T('records', 'All records')}{T('audit', 'Audit log')}</div>
      </div>
      {msg && <p className="text-sm text-apcred">{msg}</p>}
      {cred && <div className="card border-green-600 bg-green-50 p-4 text-sm"><p className="font-semibold">Login for {cred.who} (shown once, copy it now)</p>
        {cred.email && <p className="mt-1">Email: <b>{cred.email}</b></p>}<code className="mt-2 block break-all rounded bg-white p-2">{cred.password}</code>
        <div className="mt-2 flex gap-2"><button className="btn-primary" onClick={async () => { try { await navigator.clipboard.writeText(cred.email ? `Email: ${cred.email}\nPassword: ${cred.password}` : cred.password); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { setMsg('Could not copy. Select the password and copy it by hand.') } }}>{copied ? 'Copied ✓' : 'Copy'}</button><button className="btn-ghost" onClick={() => setCred(null)}>Done</button></div></div>}

      {tab === 'sponsors' && <>
        <div className="card grid gap-3 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
          <label className="block"><span className="mb-1 block font-medium">Sponsor name</span><input className="input" value={nSp.name} onChange={e => setNSp({ ...nSp, name: e.target.value })} /></label>
          <label className="block"><span className="mb-1 block font-medium">Position</span><select className="input" value={nSp.category_id} onChange={e => setNSp({ ...nSp, category_id: e.target.value })}><option value="">Select</option>{cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className="block"><span className="mb-1 block font-medium">Operator (optional)</span><select className="input" value={nSp.operator_id} onChange={e => setNSp({ ...nSp, operator_id: e.target.value })}><option value="">Not assigned</option>{ops.filter(o => o.status === 'active').map(o => <option key={o.id} value={o.id}>{o.full_name}</option>)}</select></label>
          <button className="btn-green" onClick={() => act(() => post('/api/admin/sponsors', { action: 'create', name: nSp.name, category_id: nSp.category_id, operator_id: nSp.operator_id || undefined }), () => setNSp({ name: '', category_id: '', operator_id: '' }))}>Add sponsor</button>
        </div>
        <Sponsors admin operators={ops} cats={cats} refreshKey={key} onChanged={refresh} /></>}

      {tab === 'operators' && <>
        <div className="card space-y-3 p-4 text-sm">
          <p className="font-semibold text-navy">New operator account</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block"><span className="mb-1 block font-medium">Operator's full name</span><input className="input" placeholder="e.g. Aisha Bello" value={nOp.name} onChange={e => setNOp({ ...nOp, name: e.target.value })} /></label>
            <label className="block"><span className="mb-1 block font-medium">Operator's email</span><input className="input" type="email" placeholder="name@example.com" value={nOp.email} onChange={e => setNOp({ ...nOp, email: e.target.value })} /></label>
          </div>
          <label className="flex items-center gap-2"><input type="checkbox" checked={nOp.see_all} onChange={e => setNOp({ ...nOp, see_all: e.target.checked })} />Can see all sponsors (skips the sponsor list below)</label>
          {!nOp.see_all && <div><p className="mb-1 font-medium">Sponsors this person will enter data for</p><SponsorPicker value={picked} onChange={setPicked} /></div>}
          <div className="flex flex-wrap gap-2">
            <button className="btn-green" onClick={() => act(() => post('/api/admin/operators', { action: 'create', name: nOp.name, email: nOp.email, see_all: nOp.see_all, sponsor_ids: nOp.see_all ? [] : picked.map(p => p.id) }), j => { setCred({ who: nOp.name, email: j.email, password: j.password }); setNOp({ name: '', email: '', see_all: false }); setPicked([]) })}>Create operator</button>
            <button className="btn-ghost" onClick={() => confirm('Give every sponsor that has no operator yet to one of the active operators, sharing them out evenly? Sponsors that already have an operator are not touched.') && act(() => post('/api/admin/operators', { action: 'auto_assign' }), j => setMsg(`${j.count} sponsors assigned`))}>Auto-assign sponsors with no operator</button>
          </div>
        </div>
        <div className="card overflow-hidden overflow-x-auto"><table className="w-full min-w-[800px] text-sm"><thead className="bg-green-50"><tr className="text-left text-xs font-bold uppercase text-navy"><th className="p-3">Operator</th><th>Email</th><th>Sponsors</th><th>Sees all</th><th>Status</th><th></th></tr></thead>
          <tbody>{ops.map(o => <tr key={o.id} className="border-t border-slate-100">
            <td className="p-3 font-medium">{o.full_name}</td><td>{o.email}</td><td>{o.see_all ? 'All' : o.assigned}</td>
            <td><input type="checkbox" checked={o.see_all} onChange={e => act(() => post('/api/admin/operators', { action: 'update', operator_id: o.id, see_all: e.target.checked }))} /></td>
            <td>{o.status}</td>
            <td className="space-x-3 whitespace-nowrap p-3 text-right">
              <button className="text-navy underline" onClick={() => act(() => post('/api/admin/operators', { action: 'reset_password', operator_id: o.id }), j => setCred({ who: o.full_name, email: o.email, password: j.password }))}>New password</button>
              <button className="text-navy underline" onClick={() => confirm('Remove this operator’s authenticator so they can set it up again?') && act(() => post('/api/admin/operators', { action: 'reset_mfa', operator_id: o.id }))}>Reset 2FA</button>
              <button className="text-navy underline" onClick={() => act(() => post('/api/admin/operators', { action: 'update', operator_id: o.id, status: o.status === 'active' ? 'inactive' : 'active' }))}>{o.status === 'active' ? 'Deactivate' : 'Activate'}</button></td></tr>)}
            {!ops.length && <tr><td colSpan={6} className="p-6 text-center text-slate-500">No operators yet</td></tr>}</tbody></table></div></>}

      {tab === 'import' && <ImportBox cats={cats} operators={ops} onDone={refresh} />}
      {tab === 'records' && <Sheet admin />}
      {tab === 'audit' && <div className="card overflow-hidden overflow-x-auto"><table className="w-full min-w-[700px] text-xs"><thead><tr className="bg-green-50 text-left font-bold uppercase text-navy"><th className="p-2">Time</th><th>Role</th><th>Action</th><th>Target</th></tr></thead>
        <tbody>{audit.map(a => <tr key={a.id} className="border-t border-slate-100"><td className="p-2">{new Date(a.created_at).toLocaleString()}</td><td>{a.actor_role}</td><td>{a.action}</td><td>{a.target_type}</td></tr>)}</tbody></table></div>}
    </div>
  )
}
