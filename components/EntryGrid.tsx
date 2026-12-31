'use client'
import { useState } from 'react'
import { supabaseBrowser } from '@/lib/supabase/client'
import { useGeo } from '@/lib/geo'
const sb = supabaseBrowser()
export const GENDERS = ['Male', 'Female', 'Prefer not to say']
export const DIS = ['Person with Disability', 'Non-disabled', 'Prefer not to say']
export const NEW = '__new__'
export const mapErr = (m: string) => /supporter_pvc_uniq|duplicate key/i.test(m) ? 'This PVC number has already been recorded for another voter.' : m.replace(/^.*(This PVC number is already recorded under sponsor: .*)$/, '$1')
type Row = { name: string; pvc: string; phone: string; lga: string; ward: string; pu: string; newWard: string; newPu: string; gender: string; dis: string; dob: string; err?: string }
const blank = (): Row => ({ name: '', pvc: '', phone: '', lga: '', ward: '', pu: '', newWard: '', newPu: '', gender: '', dis: '', dob: '' })
const isEmpty = (r: Row) => !(r.name || r.pvc || r.phone || r.lga || r.ward || r.pu || r.gender || r.dis || r.dob)
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
export function parseDob(v: string): string {
  const t = v.trim(); let m
  if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  if ((m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return ''
}
export const okDob = (d: string) => { const t = new Date(d), m = new Date(); m.setFullYear(m.getFullYear() - 18); return !isNaN(+t) && t <= m && t.getFullYear() >= 1900 }

export function useDrafts(sponsorId: string | undefined, enabled: boolean, onSaved: () => void) {
  const geo = useGeo()
  const [rows, setRows] = useState<Row[]>(() => Array.from({ length: 10 }, blank))
  const [consent, setConsent] = useState(false); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('')
  const set = (i: number, patch: Partial<Row>) => setRows(rs => rs.map((r, k) => k === i ? { ...r, ...patch, err: undefined } : r))
  const focusCell = (r: number, c: number) => (document.querySelector(`[data-dr="${r}"][data-dc="${c}"]`) as HTMLElement | null)?.focus()
  const onKey = (e: React.KeyboardEvent, r: number, c: number) => { if (e.key === 'Enter') { e.preventDefault(); focusCell(r + 1, c) } }

  // Paste rows copied from Excel (columns in sheet order) into the first Name cell.
  function onPaste(e: React.ClipboardEvent, startRow: number) {
    const text = e.clipboardData.getData('text')
    if (!text.includes('\t') && !text.includes('\n')) return
    e.preventDefault()
    const out: Row[] = []
    for (const line of text.replace(/\r/g, '').split('\n').filter(l => l.trim() !== '').slice(0, 200)) {
      const c = line.split('\t').map(x => x.trim()); const r = blank()
      r.name = c[0] || ''; r.pvc = c[1] || ''; r.phone = c[2] || ''
      const lga = geo.lgas.find(x => norm(x.name) === norm(c[3] || '')); if (lga) r.lga = lga.id
      if (c[4]) {
        const w = geo.wards.find(x => (!lga || x.lga_id === lga.id) && norm(x.name) === norm(c[4]))
        if (w) { r.ward = w.id; r.lga = w.lga_id } else if (lga) { r.ward = NEW; r.newWard = c[4]; r.pu = NEW; r.newPu = c[5] || '' }
      }
      if (r.ward && r.ward !== NEW && c[5]) {
        const p = geo.pus.find(x => x.ward_id === r.ward && norm(x.name) === norm(c[5]))
        if (p) r.pu = p.id; else { r.pu = NEW; r.newPu = c[5] }
      }
      const g = norm(c[6] || ''); r.gender = g.startsWith('m') ? 'Male' : g.startsWith('f') ? 'Female' : g ? 'Prefer not to say' : ''
      const d = norm(c[7] || ''); r.dis = !d ? '' : /^(pwd|person|disab|yes|y)/.test(d) ? 'Person with Disability' : /^(non|no|n$)/.test(d) ? 'Non-disabled' : 'Prefer not to say'
      r.dob = parseDob(c[8] || '') || (c[8] || '')
      out.push(r)
    }
    setRows(rs => { const next = [...rs]; out.forEach((r, k) => { if (startRow + k < next.length) next[startRow + k] = r; else next.push(r) }); return next })
    setMsg(`${out.length} rows pasted. Check them, then press Save new rows.`)
  }

  async function save() {
    setMsg('')
    if (!sponsorId) return
    if (!consent) return setMsg('Tick the consent box first')
    const todo = rows.map((r, i) => ({ r, i })).filter(x => !isEmpty(x.r))
    if (!todo.length) return setMsg('Nothing to save yet')
    setBusy(true)
    const failed = new Map<number, string>(); let saved = 0
    for (const { r, i } of todo) {
      const pvc = r.pvc.replace(/[\s-]/g, '').toUpperCase(); const phone = r.phone.replace(/[\s().-]/g, ''); const dob = parseDob(r.dob) || r.dob
      let e = ''
      if (r.name.trim().length < 2) e = 'Enter the name'
      else if (!r.lga || !r.ward) e = 'Choose LGA and ward'
      else if (r.ward === NEW && r.newWard.trim().length < 2) e = 'Type the ward name'
      else if (!r.pu) e = 'Choose the polling unit'
      else if (r.pu === NEW && r.newPu.trim().length < 2) e = 'Type the polling unit name'
      else if (!r.gender || !r.dis) e = 'Choose gender and status'
      else if (!dob || !okDob(dob)) e = 'Date of birth must be valid (18 or older). Use DD/MM/YYYY'
      else if (pvc && !/^[A-Z0-9]{10,25}$/.test(pvc)) e = 'PVC must be 10 to 25 letters and numbers'
      else if (phone && !/^\+?[0-9]{10,15}$/.test(phone)) e = 'Phone must be 10 to 15 digits'
      if (e) { failed.set(i, e); continue }
      try {
        const wardId = r.ward === NEW ? await geo.addWard(r.lga, r.newWard.trim()) : r.ward
        const puId = r.pu === NEW ? await geo.addPu(wardId, r.newPu.trim()) : r.pu
        const { error } = await sb.from('supporter_records').insert({ sponsor_id: sponsorId, full_name: r.name.trim(), pvc_number: pvc || null, phone_number: phone || null,
          lga_id: r.lga, ward_id: wardId, polling_unit_id: puId, gender: r.gender, disability_status: r.dis, date_of_birth: dob, consent_recorded: true })
        if (error) failed.set(i, mapErr(error.message)); else saved++
      } catch (x: any) { failed.set(i, x.message || 'Could not save') }
    }
    setRows(rs => {
      const left: Row[] = []
      rs.forEach((r, i) => { if (failed.has(i)) left.push({ ...r, err: failed.get(i) }) })
      return [...left, ...Array.from({ length: Math.max(10 - left.length, 3) }, blank)]
    })
    setMsg(`${saved} saved${failed.size ? `, ${failed.size} need fixing (shown in red)` : ''}.`)
    setBusy(false); if (saved) onSaved()
  }
  return { enabled, rows, geo, set, consent, setConsent, busy, msg, save, onKey, onPaste,
    addRows: () => setRows(rs => [...rs, ...Array.from({ length: 10 }, blank)]),
    clear: () => setRows(Array.from({ length: 10 }, blank)) }
}
export type Drafts = ReturnType<typeof useDrafts>

const td = 'border border-slate-300 p-0 align-top'
const inp = 'block w-full bg-transparent px-2 py-1.5 text-sm outline-none focus:bg-green-50 focus:ring-2 focus:ring-inset focus:ring-green-600'

// New-entry rows. They sit in the same table as the saved records, so it reads as one spreadsheet.
export function DraftRows({ d, startNo }: { d: Drafts; startNo: number }) {
  if (!d.enabled) return null
  const { geo } = d
  return <>{d.rows.map((r, i) => {
    const wl = geo.wardsOf(r.lga); const pl = geo.pusOf(r.ward === NEW ? '' : r.ward, r.lga)
    const wardLabel = (w: any) => r.lga ? w.name : `${geo.lgaName(w.lga_id)} · ${w.name}`
    const puLabel = (p: any) => r.ward && r.ward !== NEW ? p.name : `${geo.wardName(p.ward_id)} · ${p.name}`
    const code = r.pu && r.pu !== NEW ? geo.pus.find(p => p.id === r.pu)?.delimitation_code : ''
    return (
      <tr key={`d${i}`} className={r.err ? 'bg-red-50' : 'bg-white'}>
        <td className={`${td} px-2 py-1.5 text-xs text-slate-400`}>new</td>
        <td className={`${td} px-2 py-1.5 text-center text-xs text-slate-400`}>{startNo + i}</td>
        <td className={td}><input data-dr={i} data-dc={0} className={`${inp} min-w-[12rem]`} maxLength={150} value={r.name} onChange={e => d.set(i, { name: e.target.value })} onKeyDown={e => d.onKey(e, i, 0)} onPaste={e => d.onPaste(e, i)} /></td>
        <td className={td}><input data-dr={i} data-dc={1} className={`${inp} min-w-[10rem] font-mono uppercase`} maxLength={30} value={r.pvc} onChange={e => d.set(i, { pvc: e.target.value })} onKeyDown={e => d.onKey(e, i, 1)} /></td>
        <td className={td}><input data-dr={i} data-dc={2} className={`${inp} min-w-[8rem]`} type="tel" maxLength={20} value={r.phone} onChange={e => d.set(i, { phone: e.target.value })} onKeyDown={e => d.onKey(e, i, 2)} /></td>
        <td className={td}><select data-dr={i} data-dc={3} className={`${inp} min-w-[7rem]`} value={r.lga} onChange={e => d.set(i, { lga: e.target.value, ward: '', pu: '', newWard: '', newPu: '' })}><option value="">LGA</option>{geo.lgas.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></td>
        <td className={td}>
          <select data-dr={i} data-dc={4} className={`${inp} min-w-[9rem]`} value={r.ward} onChange={e => {
            const v = e.target.value
            if (v === NEW) d.set(i, { ward: NEW, pu: NEW, newWard: '', newPu: '' })
            else { const w = geo.wards.find(x => x.id === v); d.set(i, { ward: v, lga: w ? w.lga_id : r.lga, pu: '', newWard: '', newPu: '' }) }
          }}><option value="">Ward</option>{wl.map(o => <option key={o.id} value={o.id}>{wardLabel(o)}</option>)}{r.lga && <option value={NEW}>+ Ward not listed</option>}</select>
          {r.ward === NEW && <input className={`${inp} border-t border-slate-300`} placeholder="Type the ward name" value={r.newWard} onChange={e => d.set(i, { newWard: e.target.value })} />}
        </td>
        <td className={td}>
          {r.ward === NEW
            ? <input data-dr={i} data-dc={5} className={`${inp} min-w-[10rem]`} placeholder="Type polling unit name" value={r.newPu} onChange={e => d.set(i, { newPu: e.target.value })} />
            : <select data-dr={i} data-dc={5} className={`${inp} min-w-[11rem]`} value={r.pu} onChange={e => {
                const v = e.target.value
                if (v === NEW || !v) return d.set(i, { pu: v, newPu: '' })
                const p = geo.pus.find(x => x.id === v); const w = p && geo.wards.find(x => x.id === p.ward_id)
                d.set(i, { pu: v, newPu: '', ...(p && w && !r.ward ? { ward: p.ward_id, lga: w.lga_id } : {}) })
              }}><option value="">Polling unit</option>{pl.map(o => <option key={o.id} value={o.id}>{puLabel(o)}</option>)}{r.ward && <option value={NEW}>+ Polling unit not listed</option>}</select>}
          {r.pu === NEW && r.ward !== NEW && <input className={`${inp} border-t border-slate-300`} placeholder="Type polling unit name" value={r.newPu} onChange={e => d.set(i, { newPu: e.target.value })} />}
        </td>
        <td className={`${td} px-2 py-1.5 font-mono text-xs text-slate-500`}>{code || (r.pu === NEW || r.ward === NEW ? 'auto' : '')}</td>
        <td className={td}><input data-dr={i} data-dc={8} className={`${inp} min-w-[8rem]`} placeholder="DD/MM/YYYY" value={r.dob} onChange={e => d.set(i, { dob: e.target.value })} onKeyDown={e => d.onKey(e, i, 8)} /></td>
        <td className={td}><select data-dr={i} data-dc={6} className={`${inp} min-w-[7rem]`} value={r.gender} onChange={e => d.set(i, { gender: e.target.value })}><option value=""></option>{GENDERS.map(g => <option key={g}>{g}</option>)}</select></td>
        <td className={td}><select data-dr={i} data-dc={7} className={`${inp} min-w-[9rem]`} value={r.dis} onChange={e => d.set(i, { dis: e.target.value })}><option value=""></option>{DIS.map(g => <option key={g}>{g}</option>)}</select></td>
        <td className={`${td} min-w-[10rem] px-2 py-1.5 text-xs text-apcred`}>{r.err}</td>
      </tr>)
  })}</>
}

export function DraftBar({ d }: { d: Drafts }) {
  if (!d.enabled) return null
  return (
    <div className="card space-y-3 p-4">
      <p className="text-xs text-slate-500">Type in the empty rows at the bottom of the sheet, like Excel. Enter goes down a row and Tab goes across. If a ward or polling unit is not listed, choose &quot;not listed&quot; and type it. It is saved for everyone. You can also paste rows copied from Excel into the first Name cell, with the columns in the same order as the sheet.</p>
      <label className="flex gap-2 text-sm"><input type="checkbox" className="mt-1" checked={d.consent} onChange={e => d.setConsent(e.target.checked)} />
        <span>Every person I am saving gave this information voluntarily and agreed to its use after seeing the <a className="underline" href="/privacy" target="_blank">privacy notice</a>.</span></label>
      {d.msg && <p className={`text-sm ${/need fixing|first|Nothing/.test(d.msg) ? 'text-apcred' : 'text-green-700'}`}>{d.msg}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn-green" disabled={d.busy} onClick={d.save}>{d.busy ? 'Saving...' : 'Save new rows'}</button>
        <button className="btn-ghost" onClick={d.addRows}>Add 10 more rows</button>
        <button className="btn-ghost" onClick={() => confirm('Clear all the new rows you have not saved yet?') && d.clear()}>Clear new rows</button>
      </div>
    </div>
  )
}
