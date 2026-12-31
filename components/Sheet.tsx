'use client'
import { useCallback, useEffect, useState } from 'react'
import { supabaseBrowser } from '@/lib/supabase/client'
import { useGeo } from '@/lib/geo'
import { DraftBar, DraftRows, GENDERS, DIS, NEW, mapErr, okDob, useDrafts } from './EntryGrid'

const sb = supabaseBrowser()
const PAGE = 100

function LocationCells({ r, reload, setMsg }: { r: any; reload: () => void; setMsg: (m: string) => void }) {
  const geo = useGeo(); const [on, setOn] = useState(false)
  const [v, setV] = useState({ lga: '', ward: '', pu: '', newWard: '', newPu: '' })
  const start = () => { setV({ lga: r.lga_id, ward: r.ward_id, pu: r.polling_unit_id, newWard: '', newPu: '' }); setOn(true) }
  const td = 'border border-slate-300 px-2 py-1.5 whitespace-nowrap'
  if (!on) return <>
    <td className={td}><span className="block max-w-[12rem] cursor-pointer truncate" title="Click to change" onClick={start}>{r.local_governments?.name}</span></td>
    <td className={td}><span className="block max-w-[14rem] cursor-pointer truncate" title="Click to change" onClick={start}>{r.wards?.name}</span></td>
    <td className={td}><span className="block max-w-[16rem] cursor-pointer truncate" title="Click to change" onClick={start}>{r.polling_units?.name}</span></td></>
  async function save(next: typeof v) {
    try {
      const wardId = next.ward === NEW ? await geo.addWard(next.lga, next.newWard.trim()) : next.ward
      const puId = next.pu === NEW ? await geo.addPu(wardId, next.newPu.trim()) : next.pu
      const { error } = await sb.from('supporter_records').update({ lga_id: next.lga, ward_id: wardId, polling_unit_id: puId }).eq('id', r.id)
      if (error) setMsg(mapErr(error.message)); else setMsg('')
    } catch (x: any) { setMsg(x.message || 'Could not save') }
    setOn(false); reload()
  }
  const inp = 'input min-w-[8rem] py-1'
  const wards = geo.wardsOf(v.lga); const pus = v.ward && v.ward !== NEW ? geo.pusOf(v.ward, '') : []
  return <>
    <td className={td}><select autoFocus className={inp} value={v.lga} onChange={e => setV({ lga: e.target.value, ward: '', pu: '', newWard: '', newPu: '' })} onKeyDown={e => e.key === 'Escape' && setOn(false)}><option value="">LGA</option>{geo.lgas.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></td>
    <td className={td}>
      <select className={inp} value={v.ward} onChange={e => setV({ ...v, ward: e.target.value, pu: e.target.value === NEW ? NEW : '', newWard: '', newPu: '' })}><option value="">Ward</option>{wards.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}{v.lga && <option value={NEW}>+ Ward not listed</option>}</select>
      {v.ward === NEW && <input className={`${inp} mt-1`} placeholder="Type the ward name" value={v.newWard} onChange={e => setV({ ...v, newWard: e.target.value })} />}
    </td>
    <td className={td}>
      {v.ward === NEW
        ? <input className={inp} placeholder="Type polling unit, press Enter" value={v.newPu} onChange={e => setV({ ...v, newPu: e.target.value })} onKeyDown={e => { if (e.key === 'Enter' && v.newWard.trim().length > 1 && v.newPu.trim().length > 1) save(v) }} />
        : <select className={inp} value={v.pu} onChange={e => { const nv = { ...v, pu: e.target.value }; setV(nv); if (e.target.value && e.target.value !== NEW) save(nv) }}><option value="">Polling unit</option>{pus.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}{v.ward && <option value={NEW}>+ Polling unit not listed</option>}</select>}
      {v.pu === NEW && v.ward !== NEW && <input className={`${inp} mt-1`} placeholder="Type polling unit, press Enter" value={v.newPu} onChange={e => setV({ ...v, newPu: e.target.value })} onKeyDown={e => { if (e.key === 'Enter' && v.newPu.trim().length > 1) save(v) }} />}
      <button className="mt-1 block text-xs text-slate-500 underline" onClick={() => setOn(false)}>cancel</button>
    </td></>
}

function Cell({ r, field, type, opts, reload, setMsg }: any) {
  const [on, setOn] = useState(false); const [v, setV] = useState(r[field])
  async function commit(val: string) {
    setOn(false)
    if (val === (r[field] ?? '')) return
    if (field === 'full_name' && val.trim().length < 2) return setMsg('Name is too short')
    if (field === 'date_of_birth' && !okDob(val)) return setMsg('Invalid date of birth')
    if (field === 'phone_number' && val.trim() && !/^\+?[0-9\s().-]{10,20}$/.test(val.trim())) return setMsg('Phone number must be 10 to 15 digits')
    if (field === 'pvc_number' && val.trim() && !/^[A-Za-z0-9\s-]{10,30}$/.test(val.trim())) return setMsg('PVC number must be 10 to 25 letters and numbers')
    const { error } = await sb.from('supporter_records').update({ [field]: field === 'pvc_number' || field === 'phone_number' ? (val.trim() || null) : val }).eq('id', r.id)
    if (error) setMsg(mapErr(error.message)); reload()
  }
  if (!on) return <span className="block min-h-[1.5rem] min-w-[4rem] max-w-[16rem] cursor-text truncate" title={String(r[field] ?? '')} onClick={() => { setV(r[field] ?? ''); setOn(true) }}>{r[field]}</span>
  if (opts) return <select autoFocus className="input min-w-[8rem] py-1" value={v} onChange={e => commit(e.target.value)} onBlur={() => setOn(false)}>{opts.map((o: string) => <option key={o}>{o}</option>)}</select>
  return <input autoFocus className="input min-w-[8rem] py-1" type={type} value={v} onChange={e => setV(e.target.value)} onBlur={() => commit(v)} onKeyDown={e => { if (e.key === 'Enter') commit(v); if (e.key === 'Escape') setOn(false) }} />
}

export default function Sheet({ admin = false, sponsorId, canExport = false, canAdd = false }: { admin?: boolean; sponsorId?: string; canExport?: boolean; canAdd?: boolean }) {
  const [rows, setRows] = useState<any[]>([]); const [total, setTotal] = useState(0); const [page, setPage] = useState(0)
  const [sort, setSort] = useState({ col: 'created_at', asc: true })
  const [f, setF] = useState({ q: '', lga: '', ward: '', pu: '', gender: '', dis: '' })
  const [stats, setStats] = useState<any>({}); const [msg, setMsg] = useState('')
  const geo = useGeo()

  const query = useCallback(() => {
    let q = sb.from('supporter_records').select('*, local_governments(name), wards(name), polling_units(name), sponsors(sponsor_name), entered:profiles!entered_by(full_name)', { count: 'exact' })
    if (sponsorId) q = q.eq('sponsor_id', sponsorId)
    if (f.q.trim()) { const t = f.q.trim().replace(/[%_,().*\\]/g, ' '); q = q.or(`full_name.ilike.%${t}%,pvc_number.ilike.%${t}%,phone_number.ilike.%${t}%`) }
    if (f.lga) q = q.eq('lga_id', f.lga); if (f.ward) q = q.eq('ward_id', f.ward); if (f.pu) q = q.eq('polling_unit_id', f.pu)
    if (f.gender) q = q.eq('gender', f.gender); if (f.dis) q = q.eq('disability_status', f.dis)
    return q
  }, [f, sponsorId])
  const load = useCallback(async () => {
    const { data, count, error } = await query().order(sort.col, { ascending: sort.asc }).range(page * PAGE, page * PAGE + PAGE - 1)
    if (error) setMsg(error.message)
    else if (!data?.length && count && page > 0) setPage(Math.ceil(count / PAGE) - 1)   // after saving, jump to the last page
    else { setRows(data || []); setTotal(count || 0) }
    const s = await sb.rpc('scope_stats', { p_sponsor: sponsorId ?? null }); if (s.data) setStats(s.data)
  }, [query, sort, page, sponsorId])
  useEffect(() => { load() }, [load])
  const drafts = useDrafts(sponsorId, canAdd && !admin, () => { load() })
  const flt = (k: string, v: string) => { setPage(0); setF(p => ({ ...p, [k]: v, ...(k === 'lga' ? { ward: '', pu: '' } : {}), ...(k === 'ward' ? { pu: '' } : {}) })) }
  const fWards = geo.wardsOf(f.lga); const fPus = geo.pusOf(f.ward, f.lga)
  const th = (label: string, col?: string) => <th key={label} className="sticky top-0 z-10 whitespace-nowrap border border-slate-300 bg-green-100 px-2 py-2 text-left text-xs font-bold uppercase text-navy">
    {col ? <button onClick={() => setSort(s => ({ col, asc: s.col === col ? !s.asc : true }))}>{label}{sort.col === col ? (sort.asc ? ' ▲' : ' ▼') : ''}</button> : label}</th>

  async function del(r: any) {
    if (!confirm(`Delete the record for ${r.full_name}? This cannot be undone.`)) return
    const { error } = await sb.from('supporter_records').delete().eq('id', r.id)
    if (error) setMsg(error.message); load()
  }
  async function exportAs(kind: 'csv' | 'xlsx') {
    setMsg('Preparing export...')
    let all: any[] = []
    for (let i = 0; ; i += 1000) {
      const { data, error } = await query().order('created_at').range(i, i + 999)
      if (error) return setMsg(error.message)
      all = all.concat(data || []); if (!data || data.length < 1000) break
    }
    await sb.rpc('log_event', { p_action: 'export', p_details: { format: kind, rows: all.length } })
    const safe = (v: any) => { const s = String(v ?? ''); return /^[=+\-@\t\r]/.test(s) ? "'" + s : s }
    const head = ['Stakeholder', ...(admin ? ['Entered by'] : []), 'S/N', 'Name', 'PVC Number', 'Phone Number', 'LGA', 'Ward', 'Polling Unit', 'Delimitation Code', 'Date of Birth', 'Gender', 'Status']
    const data = all.map((r, i) => [r.sponsors?.sponsor_name, ...(admin ? [r.entered?.full_name] : []), i + 1, r.full_name, r.pvc_number, r.phone_number, r.local_governments?.name, r.wards?.name, r.polling_units?.name, r.delimitation_code, r.date_of_birth, r.gender, r.disability_status].map(safe))
    if (kind === 'csv') {
      const csv = [head, ...data].map(a => a.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n')
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })); a.download = 'veep-records.csv'; a.click()
    } else {
      const X = await import('xlsx'); const ws = X.utils.aoa_to_sheet([head, ...data]); const wb = X.utils.book_new()
      X.utils.book_append_sheet(wb, ws, 'Records'); X.writeFile(wb, 'veep-records.xlsx')
    }
    setMsg('')
  }
  const card = (t: string, v: any) => <div key={t} className="card border-t-4 border-t-green-600 p-4"><div className="text-xs text-slate-500">{t}</div><div className="text-3xl font-extrabold text-navy">{v ?? 0}</div></div>
  const pages = Math.max(1, Math.ceil(total / PAGE))
  return (
    <div className="space-y-4">
      {!admin && <div className="grid grid-cols-2 gap-3 md:grid-cols-5">{card('Total records', stats.total)}{card('Male', stats.male)}{card('Female', stats.female)}{card('With disability', stats.pwd)}{card('Without disability', stats.non_pwd)}</div>}
      <div className="flex flex-wrap items-center gap-2">
        <input className="input max-w-xs" placeholder="Search name, PVC or phone" value={f.q} onChange={e => flt('q', e.target.value)} />
        {(admin || canExport) && <><button className="btn-ghost" onClick={() => exportAs('xlsx')}>Export Excel</button>
        <button className="btn-ghost" onClick={() => exportAs('csv')}>Export CSV</button></>}
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        <select className="input" value={f.lga} onChange={e => flt('lga', e.target.value)}><option value="">All LGAs</option>{geo.lgas.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
        <select className="input" value={f.ward} onChange={e => { const w = geo.wards.find(x => x.id === e.target.value); setPage(0); setF(p => ({ ...p, ward: e.target.value, pu: '', ...(w && !p.lga ? { lga: w.lga_id } : {}) })) }}><option value="">All wards</option>{fWards.map(o => <option key={o.id} value={o.id}>{f.lga ? o.name : `${geo.lgaName(o.lga_id)} · ${o.name}`}</option>)}</select>
        <select className="input" value={f.pu} onChange={e => flt('pu', e.target.value)}><option value="">{f.ward || f.lga ? 'All polling units' : 'All polling units (pick an LGA first)'}</option>{fPus.map(o => <option key={o.id} value={o.id}>{f.ward ? o.name : `${geo.wardName(o.ward_id)} · ${o.name}`}</option>)}</select>
        <select className="input" value={f.gender} onChange={e => flt('gender', e.target.value)}><option value="">All genders</option>{GENDERS.map(g => <option key={g}>{g}</option>)}</select>
        <select className="input" value={f.dis} onChange={e => flt('dis', e.target.value)}><option value="">All statuses</option>{DIS.map(g => <option key={g}>{g}</option>)}</select>
      </div>
      {msg && <p className="text-sm text-apcred">{msg}</p>}
      <div className="max-h-[75vh] overflow-auto border border-slate-300 bg-white shadow-sm">
        <table className="w-max min-w-full border-collapse text-sm">
          <thead><tr>{[th('Stakeholder'), ...(admin ? [th('Entered by')] : []), th('S/N'), th('Name', 'full_name'), th('PVC Number', 'pvc_number'), th('Phone Number', 'phone_number'), th('LGA'), th('Ward'), th('Polling Unit'), th('Delimitation Code', 'delimitation_code'), th('Date of Birth', 'date_of_birth'), th('Gender', 'gender'), th('Status', 'disability_status'), th('')]}</tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={r.id} className="hover:bg-green-50/60">
              <td className="border border-slate-300 px-2 py-1.5"><div className="max-w-[14rem] truncate" title={r.sponsors?.sponsor_name}>{r.sponsors?.sponsor_name}</div></td>{admin && <td className="border border-slate-300 px-2 py-1.5 whitespace-nowrap text-slate-500">{r.entered?.full_name}</td>}
              <td className="border border-slate-300 px-2 py-1.5 whitespace-nowrap text-slate-500">{page * PAGE + i + 1}</td>
              <td className="border border-slate-300 px-2 py-1.5 whitespace-nowrap"><Cell r={r} field="full_name" type="text" reload={load} setMsg={setMsg} /></td>
              <td className="border border-slate-300 px-2 py-1.5 whitespace-nowrap font-mono text-xs"><Cell r={r} field="pvc_number" type="text" reload={load} setMsg={setMsg} /></td>
              <td className="border border-slate-300 px-2 py-1.5 whitespace-nowrap"><Cell r={r} field="phone_number" type="tel" reload={load} setMsg={setMsg} /></td>
              <LocationCells r={r} reload={load} setMsg={setMsg} />
              <td className="border border-slate-300 px-2 py-1.5 whitespace-nowrap font-mono text-xs">{r.delimitation_code}</td>
              <td className="border border-slate-300 px-2 py-1.5 whitespace-nowrap"><Cell r={r} field="date_of_birth" type="date" reload={load} setMsg={setMsg} /></td>
              <td className="border border-slate-300 px-2 py-1.5 whitespace-nowrap"><Cell r={r} field="gender" opts={GENDERS} reload={load} setMsg={setMsg} /></td>
              <td className="border border-slate-300 px-2 py-1.5 whitespace-nowrap"><Cell r={r} field="disability_status" opts={DIS} reload={load} setMsg={setMsg} /></td>
              <td className="border border-slate-300 px-2 py-1.5 whitespace-nowrap text-right"><button className="text-apcred underline" onClick={() => del(r)}>Delete</button></td>
            </tr>))}
            {!rows.length && !drafts.enabled && <tr><td colSpan={14} className="border border-slate-300 px-3 py-8 text-center text-slate-500">No records yet</td></tr>}
            <DraftRows d={drafts} startNo={page * PAGE + rows.length + 1} />
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between text-sm">
        <span>{total} records</span>
        <div className="flex items-center gap-2"><button className="btn-ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page + 1} of {pages}</span><button className="btn-ghost" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</button></div>
      </div>
      <DraftBar d={drafts} />
    </div>
  )
}
