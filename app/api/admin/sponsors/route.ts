import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { adminUser } from '@/lib/adminUser'

const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const cleanName = (s: any) => String(s ?? '').replace(/\s+/g, ' ').trim()

async function handle(req: Request) {
  const admin = await adminUser()
  if (!admin) return bad('Forbidden', 403)
  const b = await req.json().catch(() => ({}))
  const db = supabaseAdmin()
  const log = (action: string, id: string | null, details: any = {}) =>
    db.from('audit_logs').insert({ actor_id: admin.id, actor_role: 'admin', action, target_type: 'sponsor', target_id: id, details })
  const { data: cats } = await db.from('sponsor_categories').select('id,name')
  const catIds = new Set((cats || []).map(c => c.id))

  async function assign(operatorId: string, ids: string[]) {
    if (!operatorId || !ids.length) return
    await db.from('operator_sponsors').upsert(ids.map(sponsor_id => ({ sponsor_id, operator_id: operatorId })), { onConflict: 'sponsor_id,operator_id', ignoreDuplicates: true })
  }
  async function checkOperator(id: any) {
    if (!id) return null
    const { data } = await db.from('profiles').select('id').eq('id', id).eq('role', 'operator').eq('status', 'active').maybeSingle()
    return data?.id as string | null
  }

  if (b.action === 'create') {
    const name = cleanName(b.name)
    if (name.length < 2 || name.length > 120) return bad('Enter the sponsor name')
    if (!catIds.has(+b.category_id)) return bad('Choose a position')
    const op = b.operator_id ? await checkOperator(b.operator_id) : null
    if (b.operator_id && !op) return bad('Operator not found')
    const { data, error } = await db.from('sponsors').insert({ sponsor_name: name, category_id: +b.category_id, onboarded_at: new Date().toISOString() }).select('id').single()
    if (error || !data) return bad('Could not save: ' + (error?.message || 'unknown'), 500)
    if (op) await assign(op, [data.id])
    await log('create_sponsor', data.id)
    return NextResponse.json({ ok: true, id: data.id })
  }

  if (b.action === 'delete') {
    const ids: string[] = [...new Set<string>((Array.isArray(b.sponsor_ids) ? b.sponsor_ids : []).map(String))].slice(0, 200)
    if (!ids.length) return bad('Select a sponsor first')
    let records = 0
    for (const id of ids) { const { count } = await db.from('supporter_records').select('id', { count: 'exact', head: true }).eq('sponsor_id', id); records += count || 0 }
    if (records > 0 && b.confirm_records !== true) return bad(`These sponsors have ${records} voter records. Confirm to delete them too.`)
    const { error } = await db.from('sponsors').delete().in('id', ids)   // voter records and assignments go with them
    if (error) return bad(error.message, 500)
    await log('delete_sponsors', null, { sponsors: ids.length, records })
    return NextResponse.json({ ok: true, deleted: ids.length, records })
  }

  if (b.action === 'update') {
    const patch: any = {}
    if (b.name !== undefined) { const n = cleanName(b.name); if (n.length < 2 || n.length > 120) return bad('Enter the sponsor name'); patch.sponsor_name = n }
    if (b.category_id !== undefined) { if (!catIds.has(+b.category_id)) return bad('Choose a position'); patch.category_id = +b.category_id }
    if (b.status !== undefined) { if (!['active', 'inactive'].includes(b.status)) return bad('Bad status'); patch.status = b.status }
    if (!Object.keys(patch).length) return bad('Nothing to change')
    const { error } = await db.from('sponsors').update(patch).eq('id', b.sponsor_id)
    if (error) return bad(error.message, 500)
    await log('update_sponsor', b.sponsor_id, Object.keys(patch))
    return NextResponse.json({ ok: true })
  }

  if (b.action === 'import') {
    const rows: any[] = Array.isArray(b.rows) ? b.rows.slice(0, 1000) : []
    if (!rows.length) return bad('No rows')
    const op = b.operator_id ? await checkOperator(b.operator_id) : null
    const byName = new Map((cats || []).map(c => [norm(c.name), c.id]))
    const seen = new Set<string>()
    for (let i = 0; ; i += 1000) {
      const { data } = await db.from('sponsors').select('sponsor_name,category_id').range(i, i + 999)
      for (const s of data || []) seen.add(norm(s.sponsor_name) + '|' + s.category_id)
      if (!data || data.length < 1000) break
    }
    const ok: any[] = []; const errors: string[] = []; let skipped = 0
    rows.forEach((r, i) => {
      const name = cleanName(r.name); const pos = cleanName(r.position)
      const cid = /^\d+$/.test(pos) ? (catIds.has(+pos) ? +pos : undefined) : byName.get(norm(pos))
      if (name.length < 2 || name.length > 120) { errors.push(`Row ${i + 1}: name is missing or too long`); return }
      if (cid === undefined) { errors.push(`Row ${i + 1}: position "${pos}" not recognised`); return }
      const key = norm(name) + '|' + cid
      if (seen.has(key)) { skipped++; return }
      seen.add(key); ok.push({ sponsor_name: name, category_id: cid, onboarded_at: new Date().toISOString() })
    })
    let added = 0
    for (let i = 0; i < ok.length; i += 500) {
      const { data, error } = await db.from('sponsors').insert(ok.slice(i, i + 500)).select('id')
      if (error) { errors.push('Save failed: ' + error.message); break }
      added += data?.length || 0
      if (op) await assign(op, (data || []).map(d => d.id))
    }
    await log('import_sponsors', null, { added, skipped, errors: errors.length })
    return NextResponse.json({ added, skipped, errors: errors.slice(0, 50), error_count: errors.length })
  }
  return bad('Bad request')
}

export async function POST(req: Request) {
  try { return await handle(req) }
  catch (e: any) { return NextResponse.json({ error: 'Server error: ' + (e?.message || 'unknown') }, { status: 500 }) }
}
