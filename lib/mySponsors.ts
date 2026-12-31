'use client'
import { useEffect, useState } from 'react'
import { supabaseBrowser } from '@/lib/supabase/client'
const sb = supabaseBrowser()
export type MySponsor = { id: string; name: string; category: string; label: string }
let cache: MySponsor[] | null = null
let inflight: Promise<void> | null = null
const subs = new Set<() => void>()
const LS = 'veep_sponsors_v1'

async function uid(): Promise<string> { try { return (await sb.auth.getSession()).data.session?.user.id || '' } catch { return '' } }

async function load() {
  const me = await uid()
  if (!cache) { try { const raw = JSON.parse(localStorage.getItem(LS) || 'null'); if (raw && raw.uid === me) { cache = raw.list; subs.forEach(f => f()) } } catch {} }
  const out: MySponsor[] = []
  for (let i = 0; ; i += 200) {
    const { data, error } = await sb.rpc('sponsor_overview', { p_limit: 200, p_offset: i })
    if (error) throw error
    for (const s of data || []) if (s.status === 'active') out.push({ id: s.id, name: s.sponsor_name, category: s.category || '', label: '' })
    if (!data || data.length < 200) break
  }
  const seen = new Map<string, number>()
  for (const s of out) {
    const base = s.category ? `${s.name} (${s.category})` : s.name
    const n = (seen.get(base) || 0) + 1; seen.set(base, n)
    s.label = n > 1 ? `${base} #${n}` : base
  }
  cache = out; try { localStorage.setItem(LS, JSON.stringify({ uid: me, list: out })) } catch {}
  subs.forEach(f => f())
}

// The sponsors this operator may enter data for (kept on the device for offline use).
export function useMySponsors(enabled: boolean) {
  const [, force] = useState(0)
  useEffect(() => {
    if (!enabled) return
    const f = () => force(n => n + 1); subs.add(f)
    if (!inflight) inflight = load().catch(() => {}).finally(() => { inflight = null })
    return () => { subs.delete(f) }
  }, [enabled])
  return { ready: !!cache, sponsors: cache || [] }
}

// Call after adding a sponsor so the stakeholder lists pick it up.
export async function reloadMySponsors() { inflight = load().catch(() => {}).finally(() => { inflight = null }); await inflight }
export async function createSponsor(name: string, categoryId: number): Promise<string> {
  const r = await sb.rpc('create_sponsor', { p_name: name, p_category: categoryId })
  if (r.error || !r.data) throw new Error(r.error?.message || 'Could not add the sponsor')
  await reloadMySponsors()
  return r.data as string
}
