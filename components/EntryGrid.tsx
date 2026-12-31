'use client'
import { useEffect, useRef, useState } from 'react'
import { supabaseBrowser } from '@/lib/supabase/client'
const sb = supabaseBrowser()
const GENDERS = ['Male', 'Female', 'Prefer not to say']
const DIS = ['Person with Disability', 'Non-disabled', 'Prefer not to say']
const NEW = '__new__'
type Row = { name: string; pvc: string; phone: string; lga: string; ward: string; pu: string; newPu: string; gender: string; dis: string; dob: string; err?: string }
const blank = (): Row => ({ name: '', pvc: '', phone: '', lga: '', ward: '', pu: '', newPu: '', gender: '', dis: '', dob: '' })
const isEmpty = (r: Row) => !(r.name || r.pvc || r.phone || r.lga || r.ward || r.pu || r.gender || r.dis || r.dob)
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

function parseDob(v: string): string {
  const t = v.trim(); let m
  if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  if ((m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return ''
}
const okDob = (d: string) => { const t = new Date(d), m = new Date(); m.setFullYear(m.getFullYear() - 18); return !isNaN(+t) && t <= m && t.getFullYear() >= 1900 }
const mapErr = (m: string) => /supporter_pvc_uniq|duplicate key/i.test(m) ? 'This PVC number has already been recorded for another voter.' : m

export default function EntryGrid({ sponsorId, onSaved }: { sponsorId: string; onSaved: () => void }) {
  const [rows, setRows] = useState<Row[]>(() => Array.from({ length: 15 }, blank))
  const [lgas, setLgas] = useState<any[]>([]); const [wards, setWards] = useState<any[]>([])
  const [pus, setPus] = useState<Record<string, any[]>>({})
  const [consent, setConsent] = useState(false); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('')
  const loading = useRef<Record<string, boolean>>({})
  const grid = useRef<HTMLTableElement>(null)

  useEffect(() => { (async () => {
    const l = await sb.from('local_governments').select('id,name').order('name').limit(1000); setLgas(l.data || [])
    let all: any[] = []
    for (let i = 0; ; i += 1000) { const w = await sb.from('wards').select('id,name,lga_id').order('name').range(i, i + 999); all = all.concat(w.data || []); if (!w.data || w.data.length < 1000) break }
    setWards(all)
  })() }, [])

  async function loadPus(ward: string): Promise<any[]> {
    if (!ward) return []
    if (pus[ward]) return pus[ward]
    if (loading.current[ward]) return []
    loading.current[ward] = true
    const r = await sb.from('polling_units').select('id,name').eq('ward_id', ward).order('name').limit(1000)
    const list = r.data || []; setPus(p => ({ ...p, [ward]: list })); loading.current[ward] = false
    return list
  }
  const set = (i: number, patch: Partial<Row>) => setRows(rs => rs.map((r, k) => k === i ? { ...r, ...patch, err: undefined } : r))
  const focusCell = (r: number, c: number) => (grid.current?.querySelector(`[data-r="${r}"][data-c="${c}"]`) as HTMLElement | null)?.focus()
  const onKey = (e: React.KeyboardEvent, r: number, c: number) => { if (e.key === 'Enter') { e.preventDefault(); focusCell(r + 1, c) } }

  // Paste from Excel: tab-separated columns in the same order as this sheet.
  async function onPaste(e: React.ClipboardEvent, startRow: number) {
    const text = e.clipboardData.getData('text')
    if (!text.includes('\t') && !text.includes('\n')) return
    e.preventDefault()
    const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim() !== '').slice(0, 200)
    const out: Row[] = []
    for (const line of lines) {
      const c = line.split('\t').map(x => x.trim()); const r = blank()
      r.name = c[0] || ''; r.pvc = c[1] || ''; r.phone = c[2] || ''
      const lga = lgas.find(x => norm(x.name) === norm(c[3] || '')); if (lga) r.lga = lga.id
      const ward = wards.find(x => (!lga || x.lga_id === lga.id) && norm(x.name) === norm(c[4] || '')); if (ward) { r.ward = ward.id; if (!lga) r.lga = ward.lga_id }
      if (r.ward && c[5]) { const list = await loadPus(r.ward); const p = list.find(x => norm(x.name) === norm(c[5])); if (p) r.pu = p.id; else { r.pu = NEW; r.newPu = c[5] } }
      const g = norm(c[6] || ''); r.gender = g.startsWith('m') ? 'Male' : g.startsWith('f') ? 'Female' : g ? 'Prefer not to say' : ''
      const d = norm(c[7] || ''); r.dis = !d ? '' : /^(pwd|person|disab|yes|y)/.test(d) ? 'Person with Disability' : /^(non|no|n$)/.test(d) ? 'Non-disabled' : 'Prefer not to say'
      r.dob = parseDob(c[8] || '') || (c[8] || '')
      out.push(r)
    }
    setRows(rs => { const next = [...rs]; out.forEach((r, k) => { if (startRow + k < next.length) next[startRow + k] = r; else next.push(r) }); return next })
    setMsg(`${out.length} rows pasted. Check them, then press Save.`)
  }

  async function save() {
    setMsg('')
    if (!consent) return setMsg('Tick the consent box first')
    const todo = rows.map((r, i) => ({ r, i })).filter(x => !isEmpty(x.r))
    if (!todo.length) return setMsg('Nothing to save yet')
    setBusy(true)
    const failed = new Map<number, string>(); let saved = 0
    for (const { r, i } of todo) {
      const pvc = r.pvc.replace(/[\s-]/g, '').toUpperCase(); const phone = r.phone.replace(/[\s().-]/g, ''); const dob = parseDob(r.dob) || r.dob
      let e = ''
      if (r.name.trim().length < 2) e = 'Enter the name'
      else if (!r.lga || !r.ward || !r.pu) e = 'Choose LGA, ward and polling unit'
      else if (r.pu === NEW && r.newPu.trim().length < 2) e = 'Type the polling unit name'
      else if (!r.gender || !r.dis) e = 'Choose gender and status'
      else if (!dob || !okDob(dob)) e = 'Date of birth must be valid (18 or older). Use DD/MM/YYYY'
      else if (pvc && !/^[A-Z0-9]{10,25}$/.test(pvc)) e = 'PVC must be 10 to 25 letters and numbers'
      else if (phone && !/^\+?[0-9]{10,15}$/.test(phone)) e = 'Phone must be 10 to 15 digits'
      if (e) { failed.set(i, e); continue }
      let puId = r.pu
      if (r.pu === NEW) {
        const a = await sb.rpc('add_polling_unit', { p_ward_id: r.ward, p_name: r.newPu.trim() })
        if (a.error || !a.data) { failed.set(i, a.error?.message || 'Could not add the polling unit'); continue }
        puId = a.data
      }
      const { error } = await sb.from('supporter_records').insert({ sponsor_id: sponsorId, full_name: r.name.trim(), pvc_number: pvc || null, phone_number: phone || null,
        lga_id: r.lga, ward_id: r.ward, polling_unit_id: puId, gender: r.gender, disability_status: r.dis, date_of_birth: dob, consent_recorded: true })
      if (error) failed.set(i, mapErr(error.message)); else saved++
    }
    setRows(rs => {
      const left: Row[] = []
      rs.forEach((r, i) => { if (failed.has(i)) left.push({ ...r, err: failed.get(i) }) })
      return [...left, ...Array.from({ length: Math.max(15 - left.length, 5) }, blank)]
    })
    setMsg(`${saved} saved${failed.size ? `, ${failed.size} need fixing (marked in red)` : ''}.`)
    setBusy(false); if (saved) onSaved()
  }

  const cell = 'border-b border-r border-slate-200 p-0'
  const inp = 'w-full min-w-[7rem] bg-transparent px-2 py-1.5 text-sm outline-none focus:bg-green-50 focus:ring-2 focus:ring-inset focus:ring-green-600'
  const th = 'sticky top-0 whitespace-nowrap border-b border-r border-slate-200 bg-green-50 px-2 py-2 text-left text-xs font-bold uppercase text-navy'
  return (
    <div className="card space-y-3 p-4">
      <div>
        <p className="font-semibold text-navy">Spreadsheet entry</p>
        <p className="text-xs text-slate-500">Type like in Excel. Press Enter to go down a row, Tab to go across. You can also copy rows from Excel (columns in this order) and paste into the first Name cell.</p>
      </div>
      <div className="max-h-[28rem] overflow-auto rounded-xl border border-slate-200">
        <table ref={grid} className="w-full min-w-[1300px] border-collapse">
          <thead><tr><th className={th}>#</th>{['Name', 'PVC Number', 'Phone', 'LGA', 'Ward', 'Polling Unit', 'Gender', 'Status', 'Date of birth'].map(h => <th key={h} className={th}>{h}</th>)}<th className={th}></th></tr></thead>
          <tbody>{rows.map((r, i) => {
            const wl = wards.filter(w => w.lga_id === r.lga); const pl = pus[r.ward] || []
            return (
              <tr key={i} className={r.err ? 'bg-red-50' : ''}>
                <td className={`${cell} px-2 text-center text-xs text-slate-400`}>{i + 1}</td>
                <td className={cell}><input data-r={i} data-c={0} className={inp} maxLength={150} value={r.name} onChange={e => set(i, { name: e.target.value })} onKeyDown={e => onKey(e, i, 0)} onPaste={e => onPaste(e, i)} /></td>
                <td className={cell}><input data-r={i} data-c={1} className={`${inp} font-mono uppercase`} maxLength={30} value={r.pvc} onChange={e => set(i, { pvc: e.target.value })} onKeyDown={e => onKey(e, i, 1)} /></td>
                <td className={cell}><input data-r={i} data-c={2} className={inp} type="tel" maxLength={20} value={r.phone} onChange={e => set(i, { phone: e.target.value })} onKeyDown={e => onKey(e, i, 2)} /></td>
                <td className={cell}><select data-r={i} data-c={3} className={inp} value={r.lga} onChange={e => set(i, { lga: e.target.value, ward: '', pu: '', newPu: '' })}><option value=""></option>{lgas.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></td>
                <td className={cell}><select data-r={i} data-c={4} className={inp} value={r.ward} disabled={!r.lga} onChange={e => { set(i, { ward: e.target.value, pu: '', newPu: '' }); loadPus(e.target.value) }}><option value=""></option>{wl.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></td>
                <td className={cell}>
                  <select data-r={i} data-c={5} className={inp} value={r.pu} disabled={!r.ward} onFocus={() => loadPus(r.ward)} onChange={e => set(i, { pu: e.target.value })}><option value=""></option>{pl.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}{r.ward && <option value={NEW}>+ Not listed</option>}</select>
                  {r.pu === NEW && <input className={`${inp} border-t border-slate-200`} placeholder="Type polling unit name" value={r.newPu} onChange={e => set(i, { newPu: e.target.value })} />}
                </td>
                <td className={cell}><select data-r={i} data-c={6} className={inp} value={r.gender} onChange={e => set(i, { gender: e.target.value })}><option value=""></option>{GENDERS.map(g => <option key={g}>{g}</option>)}</select></td>
                <td className={cell}><select data-r={i} data-c={7} className={inp} value={r.dis} onChange={e => set(i, { dis: e.target.value })}><option value=""></option>{DIS.map(g => <option key={g}>{g}</option>)}</select></td>
                <td className={cell}><input data-r={i} data-c={8} className={inp} placeholder="DD/MM/YYYY" value={r.dob} onChange={e => set(i, { dob: e.target.value })} onKeyDown={e => onKey(e, i, 8)} /></td>
                <td className={`${cell} min-w-[10rem] px-2 text-xs text-apcred`}>{r.err}</td>
              </tr>)
          })}</tbody>
        </table>
      </div>
      <label className="flex gap-2 text-sm"><input type="checkbox" className="mt-1" checked={consent} onChange={e => setConsent(e.target.checked)} />
        <span>Every person on this sheet gave this information voluntarily and agreed to its use after seeing the <a className="underline" href="/privacy" target="_blank">privacy notice</a>.</span></label>
      {msg && <p className={`text-sm ${/need fixing|first|Nothing/.test(msg) ? 'text-apcred' : 'text-green-700'}`}>{msg}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn-green" disabled={busy} onClick={save}>{busy ? 'Saving...' : 'Save all filled rows'}</button>
        <button className="btn-ghost" onClick={() => setRows(rs => [...rs, ...Array.from({ length: 10 }, blank)])}>Add 10 more rows</button>
        <button className="btn-ghost" onClick={() => confirm('Clear everything on this sheet?') && setRows(Array.from({ length: 15 }, blank))}>Clear sheet</button>
      </div>
    </div>
  )
}
