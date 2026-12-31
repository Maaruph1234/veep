'use client'
import { useCallback, useEffect, useState } from 'react'
import { supabaseBrowser } from '@/lib/supabase/client'

const sb = supabaseBrowser()
const GENDERS = ['Male', 'Female', 'Prefer not to say']
const DIS = ['Person with Disability', 'Non-disabled', 'Prefer not to say']
const PAGE = 25
const NEW = '__new__'
const mapErr = (m: string) => /supporter_pvc_uniq|duplicate key/i.test(m) ? 'This PVC number has already been recorded for another voter.' : m.replace(/^.*(This PVC number is already recorded under sponsor: .*)$/, '$1')
const okDob = (d: string) => { const t = new Date(d), m = new Date(); m.setFullYear(m.getFullYear() - 18); return !isNaN(+t) && t <= m && t.getFullYear() >= 1900 }

function useOpts(table: string, col: string | null, parent: string) {
  const [o, setO] = useState<any[]>([])
  useEffect(() => {
    let on = true
    if (col && !parent) { setO([]); return }
    let q = sb.from(table).select('*').order('name').limit(1000)
    if (col) q = q.eq(col, parent)
    q.then(r => { if (on) setO(r.data || []) })
    return () => { on = false }
  }, [table, col, parent])
  return o
}

function RecordForm({ initial, sponsorId, onClose, onSaved }: { initial?: any; sponsorId?: string; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<any>(initial ? { ...initial, pvc_number: initial.pvc_number ?? '', phone_number: initial.phone_number ?? '' } : { full_name: '', pvc_number: '', phone_number: '', lga_id: '', ward_id: '', polling_unit_id: '', gender: '', disability_status: '', date_of_birth: '', consent: false })
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [newPu, setNewPu] = useState('')
  const lgas = useOpts('local_governments', null, ''), wards = useOpts('wards', 'lga_id', f.lga_id), pus = useOpts('polling_units', 'ward_id', f.ward_id)
  const set = (k: string, v: any) => setF((p: any) => ({ ...p, [k]: v }))
  const code = pus.find(p => p.id === f.polling_unit_id)?.delimitation_code || ''
  async function save() {
    if (f.full_name.trim().length < 2) return setErr('Enter the full name')
    const addingPu = f.polling_unit_id === NEW
    if (!f.lga_id || !f.ward_id || !f.polling_unit_id) return setErr('Select LGA, ward and polling unit')
    if (addingPu && newPu.trim().length < 2) return setErr('Type the polling unit name')
    if (!f.gender || !f.disability_status) return setErr('Select gender and disability status')
    if (!f.date_of_birth || !okDob(f.date_of_birth)) return setErr('Enter a valid date of birth (18 or older)')
    const pvc = String(f.pvc_number || '').replace(/[\s-]/g, '').toUpperCase()
    if (pvc && !/^[A-Z0-9]{10,25}$/.test(pvc)) return setErr('PVC number must be 10 to 25 letters and numbers')
    const phone = String(f.phone_number || '').replace(/[\s().-]/g, '')
    if (phone && !/^\+?[0-9]{10,15}$/.test(phone)) return setErr('Phone number must be 10 to 15 digits')
    if (!f.consent) return setErr('Consent must be confirmed')
    setBusy(true); setErr('')
    let puId = f.polling_unit_id
    if (addingPu) {
      const r = await sb.rpc('add_polling_unit', { p_ward_id: f.ward_id, p_name: newPu.trim() })
      if (r.error || !r.data) { setErr(r.error?.message || 'Could not add the polling unit'); setBusy(false); return }
      puId = r.data
    }
    const row: any = { full_name: f.full_name.trim(), pvc_number: pvc || null, phone_number: phone || null, lga_id: f.lga_id, ward_id: f.ward_id, polling_unit_id: puId, gender: f.gender, disability_status: f.disability_status, date_of_birth: f.date_of_birth, consent_recorded: true }
    if (!initial) row.sponsor_id = sponsorId
    const { error } = initial ? await sb.from('supporter_records').update(row).eq('id', initial.id) : await sb.from('supporter_records').insert(row)
    if (error) { setErr(mapErr(error.message)); setBusy(false) } else { onSaved(); onClose() }
  }
  const L = ({ t, children }: any) => <label className="block text-sm"><span className="mb-1 block font-medium text-slate-700">{t}</span>{children}</label>
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4">
      <div className="card w-full max-w-lg space-y-3 p-5 shadow-lg">
        <h2 className="text-lg font-semibold text-navy">{initial ? 'Edit record' : 'Add record'}</h2>
        <L t="Name"><input className="input" maxLength={150} value={f.full_name} onChange={e => set('full_name', e.target.value)} /></L>
        <L t="PVC Number (optional)"><input className="input font-mono uppercase" maxLength={30} placeholder="e.g. 90F5B2C8A1D3E4F5A6B" value={f.pvc_number} onChange={e => set('pvc_number', e.target.value)} /></L>
        <L t="Phone number (optional)"><input className="input" type="tel" inputMode="tel" maxLength={20} placeholder="e.g. 08012345678" value={f.phone_number} onChange={e => set('phone_number', e.target.value)} /></L>
        <L t="Local Government Area"><select className="input" value={f.lga_id} onChange={e => setF({ ...f, lga_id: e.target.value, ward_id: '', polling_unit_id: '' })}><option value="">Select</option>{lgas.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></L>
        <L t="Ward"><select className="input" value={f.ward_id} disabled={!f.lga_id} onChange={e => setF({ ...f, ward_id: e.target.value, polling_unit_id: '' })}><option value="">Select</option>{wards.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></L>
        <L t="Polling Unit"><select className="input" value={f.polling_unit_id} disabled={!f.ward_id} onChange={e => set('polling_unit_id', e.target.value)}><option value="">Select</option>{pus.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}{f.ward_id && <option value={NEW}>+ My polling unit is not listed</option>}</select></L>
        {f.polling_unit_id === NEW && <L t="Type the polling unit name"><input className="input" maxLength={150} placeholder="e.g. Sabon Gari Primary School" value={newPu} onChange={e => setNewPu(e.target.value)} /></L>}
        <L t="Delimitation Code"><input className="input bg-slate-50" readOnly value={f.polling_unit_id === NEW ? 'Assigned automatically when you save' : code || initial?.delimitation_code || ''} /></L>
        <div className="grid grid-cols-2 gap-3">
          <L t="Gender"><select className="input" value={f.gender} onChange={e => set('gender', e.target.value)}><option value="">Select</option>{GENDERS.map(g => <option key={g}>{g}</option>)}</select></L>
          <L t="Status"><select className="input" value={f.disability_status} onChange={e => set('disability_status', e.target.value)}><option value="">Select</option>{DIS.map(g => <option key={g}>{g}</option>)}</select></L>
        </div>
        <L t="Date of birth"><input className="input" type="date" value={f.date_of_birth} onChange={e => set('date_of_birth', e.target.value)} /></L>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={f.consent} onChange={e => set('consent', e.target.checked)} className="mt-1" />
          <span>This person gave this information voluntarily and agreed to its use after seeing the <a className="underline" href="/privacy" target="_blank">privacy notice</a>.</span></label>
        {err && <p className="text-sm text-apcred">{err}</p>}
        <div className="flex justify-end gap-2"><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-green" disabled={busy} onClick={save}>{busy ? 'Saving...' : 'Save'}</button></div>
      </div>
    </div>
  )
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
  if (!on) return <span className="block min-h-[1.5rem] cursor-text" onClick={() => { setV(r[field] ?? ''); setOn(true) }}>{r[field]}</span>
  if (opts) return <select autoFocus className="input py-1" value={v} onChange={e => commit(e.target.value)} onBlur={() => setOn(false)}>{opts.map((o: string) => <option key={o}>{o}</option>)}</select>
  return <input autoFocus className="input py-1" type={type} value={v} onChange={e => setV(e.target.value)} onBlur={() => commit(v)} onKeyDown={e => { if (e.key === 'Enter') commit(v); if (e.key === 'Escape') setOn(false) }} />
}

export default function Sheet({ admin = false, sponsorId, canExport = false }: { admin?: boolean; sponsorId?: string; canExport?: boolean }) {
  const [rows, setRows] = useState<any[]>([]); const [total, setTotal] = useState(0); const [page, setPage] = useState(0)
  const [sort, setSort] = useState({ col: 'created_at', asc: false })
  const [f, setF] = useState({ q: '', lga: '', ward: '', pu: '', gender: '', dis: '' })
  const [stats, setStats] = useState<any>({}); const [form, setForm] = useState<any>(null); const [msg, setMsg] = useState('')
  const lgas = useOpts('local_governments', null, ''), wards = useOpts('wards', 'lga_id', f.lga), pus = useOpts('polling_units', 'ward_id', f.ward)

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
    if (error) setMsg(error.message); else { setRows(data || []); setTotal(count || 0) }
    const s = await sb.rpc('scope_stats', { p_sponsor: sponsorId ?? null }); if (s.data) setStats(s.data)
  }, [query, sort, page, sponsorId])
  useEffect(() => { load() }, [load])
  const flt = (k: string, v: string) => { setPage(0); setF(p => ({ ...p, [k]: v, ...(k === 'lga' ? { ward: '', pu: '' } : {}), ...(k === 'ward' ? { pu: '' } : {}) })) }
  const th = (label: string, col?: string) => <th key={label} className="whitespace-nowrap border-b border-slate-200 bg-green-50 px-3 py-3 text-left text-xs font-bold uppercase text-navy">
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
        {!admin && <button className="btn-green" onClick={() => setForm({})}>+ Add new record</button>}
        <input className="input max-w-xs" placeholder="Search name, PVC or phone" value={f.q} onChange={e => flt('q', e.target.value)} />
        {(admin || canExport) && <><button className="btn-ghost" onClick={() => exportAs('xlsx')}>Export Excel</button>
        <button className="btn-ghost" onClick={() => exportAs('csv')}>Export CSV</button></>}
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        <select className="input" value={f.lga} onChange={e => flt('lga', e.target.value)}><option value="">All LGAs</option>{lgas.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
        <select className="input" value={f.ward} disabled={!f.lga} onChange={e => flt('ward', e.target.value)}><option value="">All wards</option>{wards.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
        <select className="input" value={f.pu} disabled={!f.ward} onChange={e => flt('pu', e.target.value)}><option value="">All polling units</option>{pus.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
        <select className="input" value={f.gender} onChange={e => flt('gender', e.target.value)}><option value="">All genders</option>{GENDERS.map(g => <option key={g}>{g}</option>)}</select>
        <select className="input" value={f.dis} onChange={e => flt('dis', e.target.value)}><option value="">All statuses</option>{DIS.map(g => <option key={g}>{g}</option>)}</select>
      </div>
      {msg && <p className="text-sm text-apcred">{msg}</p>}
      <div className="card overflow-hidden overflow-x-auto">
        <table className="min-w-[1250px] w-full text-sm">
          <thead><tr>{[th('Stakeholder'), ...(admin ? [th('Entered by')] : []), th('S/N'), th('Name', 'full_name'), th('PVC Number', 'pvc_number'), th('Phone Number', 'phone_number'), th('LGA'), th('Ward'), th('Polling Unit'), th('Delimitation Code', 'delimitation_code'), th('Date of Birth', 'date_of_birth'), th('Gender', 'gender'), th('Status', 'disability_status'), th('')]}</tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={r.id} className="border-b border-slate-100 hover:bg-green-50/50">
              <td className="px-3 py-2">{r.sponsors?.sponsor_name}</td>{admin && <td className="px-3 py-2 text-slate-500">{r.entered?.full_name}</td>}
              <td className="px-3 py-2 text-slate-500">{page * PAGE + i + 1}</td>
              <td className="px-3 py-2"><Cell r={r} field="full_name" type="text" reload={load} setMsg={setMsg} /></td>
              <td className="px-3 py-2 font-mono text-xs"><Cell r={r} field="pvc_number" type="text" reload={load} setMsg={setMsg} /></td>
              <td className="px-3 py-2"><Cell r={r} field="phone_number" type="tel" reload={load} setMsg={setMsg} /></td>
              <td className="px-3 py-2">{r.local_governments?.name}</td><td className="px-3 py-2">{r.wards?.name}</td><td className="px-3 py-2">{r.polling_units?.name}</td>
              <td className="px-3 py-2 font-mono text-xs">{r.delimitation_code}</td>
              <td className="px-3 py-2"><Cell r={r} field="date_of_birth" type="date" reload={load} setMsg={setMsg} /></td>
              <td className="px-3 py-2"><Cell r={r} field="gender" opts={GENDERS} reload={load} setMsg={setMsg} /></td>
              <td className="px-3 py-2"><Cell r={r} field="disability_status" opts={DIS} reload={load} setMsg={setMsg} /></td>
              <td className="whitespace-nowrap px-3 py-2 text-right"><button className="mr-3 text-navy underline" onClick={() => setForm(r)}>Edit</button><button className="text-apcred underline" onClick={() => del(r)}>Delete</button></td>
            </tr>))}
            {!rows.length && <tr><td colSpan={12} className="px-3 py-8 text-center text-slate-500">No records yet</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between text-sm">
        <span>{total} records</span>
        <div className="flex items-center gap-2"><button className="btn-ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page + 1} of {pages}</span><button className="btn-ghost" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</button></div>
      </div>
      {form && <RecordForm initial={form.id ? form : undefined} sponsorId={sponsorId} onClose={() => setForm(null)} onSaved={load} />}
    </div>
  )
}
