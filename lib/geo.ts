'use client'
import { useEffect, useState } from 'react'
import { supabaseBrowser } from '@/lib/supabase/client'
const sb = supabaseBrowser()
export type Lga = { id: string; name: string }
export type Ward = { id: string; name: string; lga_id: string }
export type Pu = { id: string; name: string; ward_id: string; delimitation_code: string }
let cache: { lgas: Lga[]; wards: Ward[]; pus: Pu[] } | null = null
let inflight: Promise<void> | null = null
const subs = new Set<() => void>()
const notify = () => subs.forEach(f => f())
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)

async function fetchAll(table: string, cols: string): Promise<any[]> {
  let out: any[] = []
  for (let i = 0; ; i += 1000) {
    const { data, error } = await sb.from(table).select(cols).order('name').order('id').range(i, i + 999)
    if (error) throw error
    out = out.concat(data || []); if (!data || data.length < 1000) break
  }
  return out
}
async function load() {
  const [lgas, wards, pus] = await Promise.all([fetchAll('local_governments', 'id,name'), fetchAll('wards', 'id,name,lga_id'), fetchAll('polling_units', 'id,name,ward_id,delimitation_code')])
  cache = { lgas, wards, pus }; notify()
}

// LGAs, wards and polling units are loaded once and shared by every dropdown on the page.
export function useGeo() {
  const [, force] = useState(0)
  useEffect(() => {
    const f = () => force(n => n + 1); subs.add(f)
    if (!cache && !inflight) inflight = load().catch(() => {}).finally(() => { inflight = null })
    return () => { subs.delete(f) }
  }, [])
  const lgas = cache?.lgas || [], wards = cache?.wards || [], pus = cache?.pus || []
  const lgaName = (id: string) => lgas.find(l => l.id === id)?.name || ''
  const wardName = (id: string) => wards.find(w => w.id === id)?.name || ''
  return {
    ready: !!cache, lgas, wards, pus, lgaName, wardName,
    wardsOf: (lga: string) => lga ? wards.filter(w => w.lga_id === lga) : wards,
    // Polling units of a ward, or of a whole LGA when no ward is chosen yet.
    pusOf: (ward: string, lga: string) => ward ? pus.filter(p => p.ward_id === ward) : lga ? pus.filter(p => wards.find(w => w.id === p.ward_id)?.lga_id === lga) : [],
    async addWard(lgaId: string, name: string): Promise<string> {
      const r = await sb.rpc('add_ward', { p_lga_id: lgaId, p_name: name })
      if (r.error || !r.data) throw new Error(r.error?.message || 'Could not add the ward')
      if (cache && !cache.wards.some(w => w.id === r.data)) { cache.wards = [...cache.wards, { id: r.data, name: name.trim(), lga_id: lgaId }].sort(byName); notify() }
      return r.data as string
    },
    async addPu(wardId: string, name: string): Promise<string> {
      const r = await sb.rpc('add_polling_unit', { p_ward_id: wardId, p_name: name })
      if (r.error || !r.data) throw new Error(r.error?.message || 'Could not add the polling unit')
      if (cache && !cache.pus.some(p => p.id === r.data)) {
        const row = await sb.from('polling_units').select('id,name,ward_id,delimitation_code').eq('id', r.data).maybeSingle()
        if (row.data) { cache.pus = [...cache.pus, row.data as Pu].sort(byName); notify() }
      }
      return r.data as string
    },
  }
}
