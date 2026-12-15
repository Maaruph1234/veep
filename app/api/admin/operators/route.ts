import { NextResponse } from 'next/server'
import { randomBytes } from 'crypto'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { adminUser } from '@/lib/adminUser'

const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s })
const newPassword = () => randomBytes(9).toString('base64url') + '#7a'
const MAX = 3
const chunk = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n))

// Sponsors that already have 3 other operators (so adding this operator would be a 4th).
async function fullSponsors(db: any, ids: string[], opId?: string): Promise<string[]> {
  const full: string[] = []
  for (const part of chunk(ids, 150)) {
    const { data } = await db.from('operator_sponsors').select('sponsor_id,operator_id').in('sponsor_id', part)
    const by = new Map<string, string[]>()
    for (const r of data || []) by.set(r.sponsor_id, [...(by.get(r.sponsor_id) || []), r.operator_id])
    for (const [sid, ops] of by) if (!(opId && ops.includes(opId)) && ops.length >= MAX) full.push(sid)
  }
  if (!full.length) return []
  const { data } = await db.from('sponsors').select('sponsor_name').in('id', full.slice(0, 150))
  return (data || []).map((x: any) => x.sponsor_name)
}
const fullMsg = (names: string[]) => `Only ${MAX} people can enter data per sponsor. Already full: ${names.slice(0, 5).join(', ')}${names.length > 5 ? ` and ${names.length - 5} more` : ''}`
const addRows = (ids: string[], op: string) => ids.map(sponsor_id => ({ sponsor_id, operator_id: op }))

async function handle(req: Request) {
  const admin = await adminUser()
  if (!admin) return bad('Forbidden', 403)
  const b = await req.json().catch(() => ({}))
  const db = supabaseAdmin()
  const log = (action: string, id: string | null, details: any = {}) =>
    db.from('audit_logs').insert({ actor_id: admin.id, actor_role: 'admin', action, target_type: 'operator', target_id: id, details })
  const getOp = async (id: any) => (await db.from('profiles').select('id,status,see_all').eq('id', id).eq('role', 'operator').maybeSingle()).data

  if (b.action === 'list') {
    const { data: ops } = await db.from('profiles').select('id,full_name,status,see_all,created_at').eq('role', 'operator').order('created_at')
    const emails = new Map<string, string>()
    const { data: users } = await db.auth.admin.listUsers({ page: 1, perPage: 200 });
    (users?.users as any[] | undefined)?.forEach(u => emails.set(u.id, u.email || ''))
    const counts = new Map<string, number>()
    for (let i = 0; ; i += 1000) {
      const { data } = await db.from('operator_sponsors').select('operator_id').range(i, i + 999)
      data?.forEach(r => counts.set(r.operator_id, (counts.get(r.operator_id) || 0) + 1))
      if (!data || data.length < 1000) break
    }
    return NextResponse.json({ operators: (ops || []).map(o => ({ ...o, email: emails.get(o.id) || '', assigned: counts.get(o.id) || 0 })) })
  }

  if (b.action === 'create') {
    const name = String(b.name || '').replace(/\s+/g, ' ').trim()
    const email = String(b.email || '').trim().toLowerCase()
    if (name.length < 2 || name.length > 120) return bad('Enter the operator name')
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return bad('Enter a valid email')
    const picked: string[] = [...new Set<string>(Array.isArray(b.sponsor_ids) ? b.sponsor_ids.map(String) : [])].slice(0, 1000)
    if (picked.length) {
      const full = await fullSponsors(db, picked)
      if (full.length) return bad(fullMsg(full))
    }
    const pw = newPassword()
    const { data: u, error } = await db.auth.admin.createUser({ email, password: pw, email_confirm: true, app_metadata: { must_change_password: true } })
    if (error || !u.user) return bad('Could not create the account: ' + (error?.message || 'no user returned'), 500)
    const r = await db.from('profiles').insert({ id: u.user.id, full_name: name, role: 'operator', see_all: !!b.see_all })
    if (r.error) { await db.auth.admin.deleteUser(u.user.id); return bad('Could not save: ' + r.error.message, 500) }
    if (picked.length) {
      for (const part of chunk(picked, 500)) {
        const a = await db.from('operator_sponsors').upsert(addRows(part, u.user.id), { onConflict: 'sponsor_id,operator_id', ignoreDuplicates: true })
        if (a.error) { await db.from('profiles').delete().eq('id', u.user.id); await db.auth.admin.deleteUser(u.user.id); return bad(/Only 3/.test(a.error.message) ? 'Only 3 people can enter data per sponsor' : a.error.message, 400) }
      }
    }
    await log('create_operator', u.user.id, { sponsors: picked.length })
    return NextResponse.json({ ok: true, id: u.user.id, email, password: pw, assigned: picked.length })   // password shown once
  }

  const op = await getOp(b.operator_id)
  const needOp = ['update', 'reset_password', 'reset_mfa', 'assign', 'unassign', 'assign_all_unassigned'].includes(b.action)
  if (needOp && !op) return bad('Operator not found', 404)

  if (b.action === 'update') {
    const patch: any = {}
    if (typeof b.see_all === 'boolean') patch.see_all = b.see_all
    if (b.status !== undefined) { if (!['active', 'inactive'].includes(b.status)) return bad('Bad status'); patch.status = b.status }
    if (!Object.keys(patch).length) return bad('Nothing to change')
    const { error } = await db.from('profiles').update(patch).eq('id', op!.id)
    if (error) return bad(error.message, 500)
    if (patch.status) await db.auth.admin.updateUserById(op!.id, { ban_duration: patch.status === 'inactive' ? '876000h' : 'none' })
    await log('update_operator', op!.id, patch)
    return NextResponse.json({ ok: true })
  }
  if (b.action === 'reset_password') {
    const pw = newPassword()
    const { error } = await db.auth.admin.updateUserById(op!.id, { password: pw, app_metadata: { must_change_password: true } })
    if (error) return bad(error.message, 500)
    await log('reset_operator_password', op!.id)
    return NextResponse.json({ ok: true, password: pw })
  }
  if (b.action === 'reset_mfa') {
    const { data } = await db.auth.admin.mfa.listFactors({ userId: op!.id })
    for (const f of data?.factors || []) await db.auth.admin.mfa.deleteFactor({ id: f.id, userId: op!.id })
    await log('reset_operator_mfa', op!.id)
    return NextResponse.json({ ok: true })
  }
  if (b.action === 'assign') {
    const ids: string[] = [...new Set<string>((Array.isArray(b.sponsor_ids) ? b.sponsor_ids : []).map(String))].slice(0, 1000)
    if (!ids.length) return bad('Select sponsors first')
    const full = await fullSponsors(db, ids, op!.id)
    if (full.length) return bad(fullMsg(full))
    const { error } = await db.from('operator_sponsors').upsert(addRows(ids, op!.id), { onConflict: 'sponsor_id,operator_id', ignoreDuplicates: true })
    if (error) return bad(/Only 3/.test(error.message) ? 'Only 3 people can enter data per sponsor' : error.message, 500)
    await log('assign_sponsors', op!.id, { count: ids.length })
    return NextResponse.json({ ok: true, count: ids.length })
  }
  if (b.action === 'unassign') {
    const ids: string[] = (Array.isArray(b.sponsor_ids) ? b.sponsor_ids : []).slice(0, 1000)
    if (!ids.length) return bad('Select sponsors first')
    const { error } = await db.from('operator_sponsors').delete().eq('operator_id', op!.id).in('sponsor_id', ids)
    if (error) return bad(error.message, 500)
    await log('unassign_sponsors', op!.id, { count: ids.length })
    return NextResponse.json({ ok: true, count: ids.length })
  }
  // Spread every unassigned sponsor evenly across the active operators (or give them all to one).
  if (b.action === 'assign_all_unassigned' || b.action === 'auto_assign') {
    const { data: ops } = b.action === 'auto_assign'
      ? await db.from('profiles').select('id').eq('role', 'operator').eq('status', 'active').order('created_at')
      : { data: [{ id: op!.id }] }
    if (!ops?.length) return bad('No active operators')
    const assigned = new Set<string>()
    for (let i = 0; ; i += 1000) {
      const { data } = await db.from('operator_sponsors').select('sponsor_id').range(i, i + 999)
      data?.forEach(r => assigned.add(r.sponsor_id))
      if (!data || data.length < 1000) break
    }
    const todo: string[] = []
    for (let i = 0; ; i += 1000) {
      const { data } = await db.from('sponsors').select('id').eq('status', 'active').order('sponsor_name').range(i, i + 999)
      data?.forEach(r => { if (!assigned.has(r.id)) todo.push(r.id) })
      if (!data || data.length < 1000) break
    }
    const rows = todo.map((sponsor_id, i) => ({ sponsor_id, operator_id: ops[i % ops.length].id }))
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await db.from('operator_sponsors').upsert(rows.slice(i, i + 500), { onConflict: 'sponsor_id,operator_id', ignoreDuplicates: true })
      if (error) return bad(error.message, 500)
    }
    await log(b.action, null, { count: rows.length, operators: ops.length })
    return NextResponse.json({ ok: true, count: rows.length })
  }
  return bad('Bad request')
}

export async function POST(req: Request) {
  try { return await handle(req) }
  catch (e: any) { return NextResponse.json({ error: 'Server error: ' + (e?.message || 'unknown') }, { status: 500 }) }
}
