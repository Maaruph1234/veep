'use client'
import { supabaseBrowser } from '@/lib/supabase/client'
import { addPu, addWard } from '@/lib/geo'
const sb = supabaseBrowser()
export const NEW = '__new__'
// A voter row waiting to be uploaded. It lives on this device until the server has it.
export type Item = { id: string; sponsor: string; name: string; pvc: string; phone: string; lga: string; ward: string; newWard: string; pu: string; newPu: string; gender: string; dis: string; dob: string }
export type Failed = Item & { err: string }
const KEY = 'veep_outbox_'
export const readBox = (uid: string): Item[] => { try { return JSON.parse(localStorage.getItem(KEY + uid) || '[]') } catch { return [] } }
const writeBox = (uid: string, items: Item[]) => { try { localStorage.setItem(KEY + uid, JSON.stringify(items)) } catch {} }
export const enqueue = (uid: string, items: Item[]) => writeBox(uid, [...readBox(uid), ...items])
export const mapErr = (m: string) => /supporter_pvc_uniq|duplicate key/i.test(m) ? 'This PVC number has already been recorded for another voter.' : m.replace(/^.*(This PVC number is already recorded under sponsor: .*)$/, '$1')
const isNetwork = (e: any) => !e || e.status === 0 || /fetch|network|load failed|timeout|offline/i.test(String(e.message || e)) || (typeof navigator !== 'undefined' && !navigator.onLine)
const isAuth = (e: any) => e && (e.status === 401 || /jwt|not authenticated/i.test(String(e.message)))

let busy = false
// Uploads waiting rows one by one. Stops quietly when offline and tries again later.
export async function syncBox(uid: string): Promise<{ sent: number; failed: Failed[]; offline: boolean }> {
  if (busy || !uid) return { sent: 0, failed: [], offline: false }
  busy = true
  let sent = 0; const failed: Failed[] = []; let offline = false
  try {
    for (const it of readBox(uid)) {
      const drop = () => writeBox(uid, readBox(uid).filter(x => x.id !== it.id))
      try {
        const wardId = it.ward === NEW ? await addWard(it.lga, it.newWard.trim()) : it.ward
        const puId = it.pu === NEW ? await addPu(wardId, it.newPu.trim()) : it.pu
        const { error } = await sb.from('supporter_records').insert({ id: it.id, sponsor_id: it.sponsor, full_name: it.name.trim(), pvc_number: it.pvc || null, phone_number: it.phone || null,
          lga_id: it.lga, ward_id: wardId, polling_unit_id: puId, gender: it.gender, disability_status: it.dis, date_of_birth: it.dob, consent_recorded: true })
        if (error) {
          if (/supporter_records_pkey/.test(error.message)) { drop(); sent++; continue }   // already uploaded before the connection dropped
          if (isNetwork(error) || isAuth(error)) { offline = true; break }
          drop(); failed.push({ ...it, err: mapErr(error.message) }); continue
        }
        drop(); sent++
      } catch (x: any) {
        if (isNetwork(x) || isAuth(x)) { offline = true; break }
        drop(); failed.push({ ...it, err: mapErr(x.message || 'Could not save') })
      }
    }
  } finally { busy = false }
  return { sent, failed, offline }
}
