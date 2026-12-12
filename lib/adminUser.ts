import { supabaseServer } from '@/lib/supabase/server'
export async function adminUser() {
  const sb = supabaseServer()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return null
  const { data: p } = await sb.from('profiles').select('role,status').eq('id', user.id).maybeSingle()
  return p?.role === 'admin' && p.status === 'active' ? user : null
}
