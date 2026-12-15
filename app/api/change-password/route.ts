import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { supabaseAdmin } from '@/lib/supabase/admin'
import { supabaseServer } from '@/lib/supabase/server'

export async function POST(req: Request) {
  try {
    const { data: { user } } = await supabaseServer().auth.getUser()
    if (!user || !user.email) return NextResponse.json({ error: 'Please sign in again' }, { status: 401 })
    const { password } = await req.json().catch(() => ({}))
    const pw = String(password || '')
    if (pw.length < 10) return NextResponse.json({ error: 'Use at least 10 characters' }, { status: 400 })
    if (!/[a-z]/i.test(pw) || !/\d/.test(pw)) return NextResponse.json({ error: 'Use letters and numbers' }, { status: 400 })
    // Refuse the temporary password: if it still signs in, it is the same one.
    const probe = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } })
    const same = await probe.auth.signInWithPassword({ email: user.email, password: pw })
    if (!same.error) return NextResponse.json({ error: 'Choose a new password, different from the one you were given' }, { status: 400 })
    const { error } = await supabaseAdmin().auth.admin.updateUserById(user.id, { password: pw, app_metadata: { must_change_password: false } })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    await supabaseAdmin().from('audit_logs').insert({ actor_id: user.id, actor_role: 'operator', action: 'change_password', target_type: 'self', target_id: user.id })
    return NextResponse.json({ ok: true })
  } catch (e: any) { return NextResponse.json({ error: 'Server error' }, { status: 500 }) }
}
