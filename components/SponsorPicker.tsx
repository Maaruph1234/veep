'use client'
import { useEffect, useState } from 'react'
import { supabaseBrowser } from '@/lib/supabase/client'
const sb = supabaseBrowser()
export type Picked = { id: string; name: string; category?: string }

// Search sponsors by name and tick the ones this operator will enter data for.
export default function SponsorPicker({ value, onChange }: { value: Picked[]; onChange: (v: Picked[]) => void }) {
  const [q, setQ] = useState(''); const [res, setRes] = useState<any[]>([]); const [open, setOpen] = useState(false)
  const [cats, setCats] = useState<any[]>([]); const [cat, setCat] = useState('')
  useEffect(() => { sb.from('sponsor_categories').select('id,name').order('sort').then(r => setCats(r.data || [])) }, [])
  useEffect(() => {
    if (!open || !cat) return
    const t = setTimeout(async () => {
      const { data } = await sb.rpc('sponsor_overview', { p_search: q.trim() || null, p_limit: 30, p_offset: 0, p_category: cat ? +cat : null })
      setRes(data || [])
    }, 250)
    return () => clearTimeout(t)
  }, [q, open, cat])
  const has = (id: string) => value.some(v => v.id === id)
  return (
    <div className="space-y-2">
      <label className="block text-sm"><span className="mb-1 block font-medium">Step 1. Sponsor type</span>
        <select className="input" value={cat} onChange={e => { setCat(e.target.value); setQ(''); setRes([]); setOpen(!!e.target.value) }}>
          <option value="">Choose a type (Governor, Senator, ...)</option>{cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      {cat && (
        <div className="space-y-2 text-sm"><span className="block font-medium">Step 2. Sponsor name (click a name to add it)</span>
          <input className="input" placeholder="Type to search names" value={q} onChange={e => { setOpen(true); setQ(e.target.value) }} />
          {open && (
            <div className="card max-h-64 overflow-y-auto">
              {res.map(s => {
                const full = s.operator_count >= 3 && !has(s.id)
                return (
                  <button key={s.id} type="button" disabled={full || has(s.id)} onClick={() => onChange([...value, { id: s.id, name: s.sponsor_name, category: s.category }])}
                    className="flex w-full items-center justify-between gap-3 border-b border-slate-100 px-3 py-2 text-left hover:bg-green-50 disabled:opacity-50">
                    <b>{s.sponsor_name}</b>
                    <span className={`whitespace-nowrap text-xs ${full ? 'font-semibold text-apcred' : 'text-slate-500'}`}>{full ? 'Full: 3 people already' : has(s.id) ? 'Added' : `${s.operator_count}/3 people`}</span>
                  </button>)
              })}
              {!res.length && <p className="p-3 text-slate-500">No sponsors found for this type</p>}
            </div>)}
        </div>)}
      {value.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {value.map(v => <span key={v.id} className="inline-flex items-center gap-2 rounded-full bg-green-50 px-3 py-1 text-xs font-medium text-navy">{v.category ? `${v.category}: ` : ''}{v.name}
            <button type="button" className="text-apcred" onClick={() => onChange(value.filter(x => x.id !== v.id))}>×</button></span>)}
          <button type="button" className="text-xs underline" onClick={() => onChange([])}>Clear all</button>
        </div>)}
      <p className="text-xs text-slate-500">{value.length} sponsor{value.length === 1 ? '' : 's'} selected. Each sponsor can have at most 3 people entering data.</p>
    </div>
  )
}
