'use client'
import { useEffect, useRef, useState } from 'react'
import { supabaseBrowser } from '@/lib/supabase/client'
import { useGeo } from '@/lib/geo'
import { useMySponsors } from '@/lib/mySponsors'
import { NEW, enqueue, mapErr, readBox, syncBox, type Item } from '@/lib/outbox'
const sb = supabaseBrowser()
export { NEW, mapErr }
export const GENDERS = ['Male', 'Female', 'Prefer not to say']
export const DIS = ['Person with Disability', 'Non-disabled', 'Prefer not to say']
type Row = { k: string; sponsorText: string; sponsor: string; name: string; pvc: string; phone: string; lga: string; ward: string; pu: string; newWard: string; newPu: string; gender: string; dis: string; dob: string; err?: string; hint?: string }
const uuid = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto) ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16) })
const blank = (): Row => ({ k: uuid(), sponsorText: '', sponsor: '', name: '', pvc: '', phone: '', lga: '', ward: '', pu: '', newWard: '', newPu: '', gender: '', dis: '', dob: '' })
const isEmpty = (r: Row) => !(r.name || r.pvc || r.phone || r.lga || r.ward || r.pu || r.gender || r.dis || r.dob)
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
export function parseDob(v: string): string {
  const t = v.trim(); let m
  if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  if ((m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return ''
}
export const okDob = (d: string) => { const t = new Date(d), m = new Date(); m.setFullYear(m.getFullYear() - 18); return !isNaN(+t) && t <= m && t.getFullYear() >= 1900 }

// What is still missing, or wrong, on a row. A row saves by itself as soon as it is complete and correct.
function check(r: Row, fixed: boolean) {
  const missing: string[] = []
  if (!fixed && !r.sponsor) missing.push('stakeholder')
  if (r.name.trim().length < 2) missing.push('name')
  if (!r.lga) missing.push('LGA')
  if (!r.ward) missing.push('ward'); else if (r.ward === NEW && r.newWard.trim().length < 2) missing.push('ward name')
  if (!r.pu) missing.push('polling unit'); else if (r.pu === NEW && r.newPu.trim().length < 2) missing.push('polling unit name')
  if (!r.gender) missing.push('gender')
  if (!r.dis) missing.push('status')
  const dob = parseDob(r.dob) || r.dob
  if (!dob) missing.push('date of birth')
  const pvc = r.pvc.replace(/[\s-]/g, '').toUpperCase(); const phone = r.phone.replace(/[\s().-]/g, '')
  let bad = ''
  if (dob && !okDob(dob)) bad = 'Date of birth must be valid (18 or older). Use DD/MM/YYYY'
  else if (pvc && !/^[A-Z0-9]{10,25}$/.test(pvc)) bad = 'PVC must be 10 to 25 letters and numbers'
  else if (phone && !/^\+?[0-9]{10,15}$/.test(phone)) bad = 'Phone must be 10 to 15 digits'
  return { missing, bad, pvc, phone, dob }
}
const toItem = (r: Row, fixedSponsor: string | undefined, c: ReturnType<typeof check>): Item => ({
  id: r.k, sponsor: fixedSponsor || r.sponsor, name: r.name.trim(), pvc: c.pvc, phone: c.phone, lga: r.lga, ward: r.ward, newWard: r.newWard, pu: r.pu, newPu: r.newPu, gender: r.gender, dis: r.dis, dob: c.dob })
const fromItem = (i: Item & { err?: string }, label: string): Row => ({ k: uuid(), sponsorText: label, sponsor: i.sponsor, name: i.name, pvc: i.pvc, phone: i.phone, lga: i.lga, ward: i.ward, pu: i.pu, newWard: i.newWard, newPu: i.newPu, gender: i.gender, dis: i.dis, dob: i.dob, err: i.err })

export function useDrafts(sponsorId: string | undefined, enabled: boolean, onSaved: () => void) {
  const geo = useGeo()
  const mine = useMySponsors(enabled && !sponsorId)
  const fixed = !!sponsorId
  const [rows, setRows] = useState<Row[]>(() => Array.from({ length: 10 }, blank))
  const [uid, setUid] = useState(''); const [pending, setPending] = useState(0); const [online, setOnline] = useState(true); const [msg, setMsg] = useState('')
  const rowsRef = useRef(rows); rowsRef.current = rows
  const loaded = useRef(false)
  const draftKey = `veep_drafts_${uid}_${sponsorId || 'all'}`

  useEffect(() => { if (enabled) sb.auth.getSession().then(r => setUid(r.data.session?.user.id || '')) }, [enabled])
  // Get back typing that was not saved yet (a refresh, a crash, a flat battery).
  useEffect(() => {
    if (!enabled || !uid || loaded.current) return; loaded.current = true
    try { const raw: Row[] = JSON.parse(localStorage.getItem(draftKey) || '[]'); if (raw.length) setRows([...raw.map(r => ({ ...r, k: r.k || uuid() })), ...Array.from({ length: 5 }, blank)]) } catch {}
    setPending(readBox(uid).length)
  }, [enabled, uid, draftKey])
  useEffect(() => {
    if (!enabled || !uid || !loaded.current) return
    const t = setTimeout(() => { try { const keep = rows.filter(r => !isEmpty(r)); if (keep.length) localStorage.setItem(draftKey, JSON.stringify(keep)); else localStorage.removeItem(draftKey) } catch {} }, 500)
    return () => clearTimeout(t)
  }, [rows, enabled, uid, draftKey])

  async function sync() {
    if (!uid) return
    const r = await syncBox(uid)
    setPending(readBox(uid).length)
    if (r.sent) onSaved()
    if (r.failed.length) {
      const label = (id: string) => mine.sponsors.find(s => s.id === id)?.label || ''
      setRows(rs => [...r.failed.map(f => fromItem(f, label(f.sponsor))), ...rs])
      setMsg(`${r.failed.length} row${r.failed.length === 1 ? '' : 's'} could not be saved. They are back at the top in red.`)
    }
  }
  const syncRef = useRef(sync); syncRef.current = sync
  useEffect(() => {
    if (!enabled || !uid) return
    setOnline(navigator.onLine)
    const up = () => { setOnline(true); syncRef.current() }; const down = () => setOnline(false)
    window.addEventListener('online', up); window.addEventListener('offline', down)
    const t = setInterval(() => { if (readBox(uid).length) syncRef.current() }, 20000)
    syncRef.current()
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); clearInterval(t) }
  }, [enabled, uid])

  // Auto-save: a complete, correct row moves to this device's outbox and uploads straight away (or when back online).
  useEffect(() => {
    if (!enabled || !uid) return
    const t = setTimeout(() => {
      const cur = rowsRef.current; const items: Item[] = []; const done = new Set<string>(); const marks = new Map<string, { err?: string; hint?: string }>()
      for (const r of cur) {
        if (isEmpty(r)) continue
        const c = check(r, fixed)
        if (c.missing.length === 0 && !c.bad) { items.push(toItem(r, sponsorId, c)); done.add(r.k) }
        else marks.set(r.k, c.missing.length === 0 ? { err: c.bad } : { hint: r.name.trim() ? `Needs: ${c.missing.join(', ')}` : undefined, err: c.bad || undefined })
      }
      if (items.length) { enqueue(uid, items); setPending(readBox(uid).length) }
      const changed = cur.some(r => !isEmpty(r) && !done.has(r.k) && ((marks.get(r.k)?.err) !== r.err || (marks.get(r.k)?.hint) !== r.hint))
      if (items.length || changed) setRows(rs => {
        const next = rs.filter(r => !done.has(r.k)).map(r => marks.has(r.k) ? { ...r, ...marks.get(r.k)! } : { ...r, err: undefined, hint: undefined })
        return [...next, ...Array.from({ length: Math.max(10 - next.length, 3) }, blank)]
      })
      if (items.length) { setMsg(navigator.onLine ? `${items.length} saved.` : `${items.length} saved on this device. They upload when you are back online.`); syncRef.current() }
    }, 1500)
    return () => clearTimeout(t)
  }, [rows, enabled, uid, fixed, sponsorId])

  const set = (i: number, patch: Partial<Row>) => setRows(rs => rs.map((r, k) => k === i ? { ...r, ...patch, err: undefined, hint: undefined } : r))
  const pickSponsor = (i: number, text: string) => {
    const m = mine.sponsors.find(x => x.label === text)
    setRows(rs => rs.map((r, k) => {
      if (k === i) return { ...r, sponsorText: text, sponsor: m ? m.id : '', err: undefined }
      if (m && k > i && !r.sponsor && !r.sponsorText) return { ...r, sponsorText: text, sponsor: m.id }   // fill down
      return r
    }))
  }
  const focusCell = (r: number, c: number) => (document.querySelector(`[data-dr="${r}"][data-dc="${c}"]`) as HTMLElement | null)?.focus()
  const onKey = (e: React.KeyboardEvent, r: number, c: number) => { if (e.key === 'Enter') { e.preventDefault(); focusCell(r + 1, c) } }

  // Paste rows copied from Excel (columns in sheet order) into the first cell.
  function onPaste(e: React.ClipboardEvent, startRow: number) {
    const text = e.clipboardData.getData('text')
    if (!text.includes('\t') && !text.includes('\n')) return
    e.preventDefault()
    const out: Row[] = []
    for (const line of text.replace(/\r/g, '').split('\n').filter(l => l.trim() !== '').slice(0, 200)) {
      let c = line.split('\t').map(x => x.trim()); const r = blank()
      if (!fixed) { const m = mine.sponsors.find(x => norm(x.label) === norm(c[0] || '') || norm(x.name) === norm(c[0] || '')); if (m) { r.sponsor = m.id; r.sponsorText = m.label } else r.sponsorText = c[0] || ''; c = c.slice(1) }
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
    setMsg(`${out.length} rows pasted. Complete rows save by themselves.`)
  }
  return { enabled, fixed, mine, pickSponsor, rows, geo, set, msg, pending, online, syncNow: sync, onKey, onPaste,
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
  return <>
    {!d.fixed && <datalist id="my-sponsors">{d.mine.sponsors.map(s => <option key={s.id} value={s.label} />)}</datalist>}
    {d.rows.map((r, i) => {
    const wl = geo.wardsOf(r.lga); const pl = geo.pusOf(r.ward === NEW ? '' : r.ward, r.lga)
    const wardLabel = (w: any) => r.lga ? w.name : `${geo.lgaName(w.lga_id)} · ${w.name}`
    const puLabel = (p: any) => r.ward && r.ward !== NEW ? p.name : `${geo.wardName(p.ward_id)} · ${p.name}`
    const code = r.pu && r.pu !== NEW ? geo.pus.find(p => p.id === r.pu)?.delimitation_code : ''
    return (
      <tr key={r.k} className={r.err ? 'bg-red-50' : 'bg-white'}>
        {d.fixed
          ? <td className={`${td} px-2 py-1.5 text-xs text-slate-400`}>new</td>
          : <td className={td}><input data-dr={i} data-dc={9} list="my-sponsors" className={`${inp} min-w-[14rem] ${r.sponsorText && !r.sponsor ? 'text-apcred' : ''}`} placeholder="Choose stakeholder" value={r.sponsorText} onChange={e => d.pickSponsor(i, e.target.value)} onKeyDown={e => d.onKey(e, i, 9)} /></td>}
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
        <td className={`${td} min-w-[10rem] px-2 py-1.5 text-xs ${r.err ? 'text-apcred' : 'text-slate-400'}`}>{r.err || r.hint}</td>
      </tr>)
  })}</>
}

export function DraftBar({ d }: { d: Drafts }) {
  if (!d.enabled) return null
  return (
    <div className="card space-y-2 p-4">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${d.online ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>{d.online ? 'Online' : 'Offline: keep working, rows save on this device'}</span>
        {d.pending > 0 && <span className="text-amber-700">{d.pending} row{d.pending === 1 ? '' : 's'} waiting to upload</span>}
        {d.pending > 0 && d.online && <button className="btn-ghost py-1" onClick={d.syncNow}>Upload now</button>}
      </div>
      <p className="text-xs text-slate-500">Type in the empty rows. A row saves by itself as soon as every field is filled in correctly. Enter goes down a row and Tab goes across. In the Stakeholder column, start typing the sponsor&apos;s name and pick one. The empty rows below copy it. If a ward or polling unit is not listed, choose &quot;not listed&quot; and type it, and it is saved for everyone. You can also paste rows copied from Excel into the first cell.</p>
      {d.msg && <p className={`text-sm ${/could not/.test(d.msg) ? 'text-apcred' : 'text-green-700'}`}>{d.msg}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn-ghost" onClick={d.addRows}>Add 10 more rows</button>
        <button className="btn-ghost" onClick={() => confirm('Clear all the new rows you have not finished yet?') && d.clear()}>Clear unfinished rows</button>
      </div>
    </div>
  )
}
