'use client'
import { useCallback, useEffect, useState } from 'react'
import { supabaseBrowser } from '@/lib/supabase/client'
const sb = supabaseBrowser()
const PAGE = 50
type Op = { id: string; full_name: string; status: string }

async function post(url: string, body: any) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`)
  return j
}

export default function Sponsors({ admin = false, operators = [], cats = [], refreshKey = 0, onChanged }: { admin?: boolean; operators?: Op[]; cats?: any[]; refreshKey?: number; onChanged?: () => void }) {
  const [rows, setRows] = useState<any[]>([]); const [total, setTotal] = useState(0); const [page, setPage] = useState(0)
  const [q, setQ] = useState(''); const [filter, setFilter] = useState('all'); const [msg, setMsg] = useState('')
  const [sel, setSel] = useState<Set<string>>(new Set()); const [target, setTarget] = useState(''); const [edit, setEdit] = useState<any>(null)
  const load = useCallback(async () => {
    const { data, error } = await sb.rpc('sponsor_overview', {
      p_search: q.trim() || null, p_pending: filter === 'pending', p_unassigned: filter === 'unassigned',
      p_operator: filter.length > 20 ? filter : null, p_limit: PAGE, p_offset: page * PAGE })
    if (error) return setMsg(error.message)
    setRows(data || []); setTotal(data?.[0]?.total_count ?? 0)
  }, [q, filter, page])
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t) }, [load, refreshKey])
  const toggle = (id: string) => setSel(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n })
  async function run(fn: () => Promise<any>) {
    setMsg('')
    try { await fn(); setSel(new Set()); await load(); onChanged?.() } catch (e: any) { setMsg(e.message) }
  }
  const pages = Math.max(1, Math.ceil(total / PAGE))
  const th = 'whitespace-nowrap px-3 py-3 text-left text-xs font-bold uppercase text-navy'
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input className="input max-w-xs" placeholder="Search sponsor name" value={q} onChange={e => { setPage(0); setQ(e.target.value) }} />
        <select className="input max-w-[14rem]" value={filter} onChange={e => { setPage(0); setFilter(e.target.value) }}>
          <option value="all">All sponsors</option>
          <option value="pending">Not yet at target</option>
          {admin && <option value="unassigned">Not assigned</option>}
          {admin && operators.map(o => <option key={o.id} value={o.id}>{o.full_name}</option>)}
        </select>
        <span className="text-sm text-slate-500">{total} sponsors</span>
      </div>
      {admin && sel.size > 0 && (
        <div className="card flex flex-wrap items-center gap-2 border-green-600 bg-green-50 p-3 text-sm">
          <b>{sel.size} selected</b>
          <select className="input max-w-[14rem]" value={target} onChange={e => setTarget(e.target.value)}>
            <option value="">Choose operator</option>{operators.filter(o => o.status === 'active').map(o => <option key={o.id} value={o.id}>{o.full_name}</option>)}
          </select>
          <button className="btn-green" disabled={!target} onClick={() => run(() => post('/api/admin/operators', { action: 'assign', operator_id: target, sponsor_ids: [...sel] }))}>Add to operator</button>
          <button className="btn-ghost" disabled={!target} onClick={() => run(() => post('/api/admin/operators', { action: 'unassign', operator_id: target, sponsor_ids: [...sel] }))}>Remove from operator</button>
          <button className="btn-ghost" onClick={() => setSel(new Set())}>Clear</button>
        </div>
      )}
      {msg && <p className="text-sm text-apcred">{msg}</p>}
      <div className="card overflow-hidden overflow-x-auto">
        <table className="w-full min-w-[800px] text-sm">
          <thead className="bg-green-50"><tr>
            {admin && <th className="px-3"><input type="checkbox" checked={rows.length > 0 && rows.every(r => sel.has(r.id))} onChange={e => setSel(e.target.checked ? new Set(rows.map(r => r.id)) : new Set())} /></th>}
            <th className={th}>Sponsor</th><th className={th}>Position</th><th className={th}>Progress</th>{admin && <th className={th}>Operator</th>}<th className={th}>Status</th><th></th></tr></thead>
          <tbody>{rows.map(s => {
            const done = s.quota && s.record_count >= s.quota
            return (
              <tr key={s.id} className="border-t border-slate-100 hover:bg-green-50/50">
                {admin && <td className="px-3"><input type="checkbox" checked={sel.has(s.id)} onChange={() => toggle(s.id)} /></td>}
                <td className="px-3 py-2 font-medium">{s.sponsor_name}</td>
                <td className="px-3 py-2">{s.category || <span className="text-apcred">Not set</span>}</td>
                <td className="px-3 py-2 whitespace-nowrap">
                  <span className={done ? 'font-bold text-green-700' : ''}>{s.record_count}{s.quota ? ` / ${s.quota}` : ''}</span>
                  {s.quota ? <span className="ml-2 inline-block h-2 w-16 overflow-hidden rounded-full bg-slate-200 align-middle"><span className="block h-full bg-green-600" style={{ width: `${Math.min(100, (s.record_count / s.quota) * 100)}%` }} /></span> : null}
                </td>
                {admin && <td className="px-3 py-2">{s.operator_names ? <span title={s.operator_names}>{s.operator_names} <span className="text-xs text-slate-400">({s.operator_count}/3)</span></span> : <span className="text-slate-400">None</span>}</td>}
                <td className="px-3 py-2">{s.status}</td>
                <td className="space-x-3 whitespace-nowrap px-3 py-2 text-right">
                  <a className="font-semibold text-green-700 underline" href={`/staff/sponsor/${s.id}`}>{done ? 'View' : 'Enter voters'}</a>
                  {admin && <button className="text-navy underline" onClick={() => setEdit({ ...s })}>Edit</button>}
                </td>
              </tr>)
          })}
          {!rows.length && <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-500">No sponsors found</td></tr>}</tbody>
        </table>
      </div>
      <div className="flex items-center justify-end gap-2 text-sm">
        <button className="btn-ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page + 1} of {pages}</span>
        <button className="btn-ghost" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</button>
      </div>
      {edit && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4">
          <div className="card w-full max-w-md space-y-3 p-5 shadow-lg">
            <h2 className="text-lg font-semibold text-navy">Edit sponsor</h2>
            <label className="block text-sm">Name<input className="input mt-1" maxLength={120} value={edit.sponsor_name} onChange={e => setEdit({ ...edit, sponsor_name: e.target.value })} /></label>
            <label className="block text-sm">Position<select className="input mt-1" value={edit.category_id ?? ''} onChange={e => setEdit({ ...edit, category_id: +e.target.value })}><option value="">Select</option>{cats.map(c => <option key={c.id} value={c.id}>{c.name} ({c.quota})</option>)}</select></label>
            <label className="block text-sm">Status<select className="input mt-1" value={edit.status} onChange={e => setEdit({ ...edit, status: e.target.value })}><option value="active">active</option><option value="inactive">inactive</option></select></label>
            <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={() => setEdit(null)}>Cancel</button>
              <button className="btn-green" onClick={() => run(async () => { await post('/api/admin/sponsors', { action: 'update', sponsor_id: edit.id, name: edit.sponsor_name, category_id: edit.category_id, status: edit.status }); setEdit(null) })}>Save</button></div>
          </div>
        </div>)}
    </div>
  )
}
