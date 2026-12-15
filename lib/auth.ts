import { redirect } from 'next/navigation'
import { supabaseServer } from '@/lib/supabase/server'
export type Role = 'admin' | 'operator'
// Set REQUIRE_MFA=true in Vercel to make staff pass a 6-digit authenticator code after the password.
export async function requireRole(roles: Role | Role[]) {
  const list = Array.isArray(roles) ? roles : [roles]
  const sb = supabaseServer()
  const home = list.includes('operator') ? '/' : '/admin/login'
  const { data: { user } } = await sb.auth.getUser()
  if (!user) redirect(home)
  const { data: p } = await sb.from('profiles').select('full_name, role, status, see_all').eq('id', user.id).maybeSingle()
  if (!p || !list.includes(p.role as Role) || p.status !== 'active') { await sb.auth.signOut(); redirect(home) }
  if ((user.app_metadata as any)?.must_change_password) redirect('/staff/password')
  if (process.env.REQUIRE_MFA === 'true') {
    const { data: a } = await sb.auth.mfa.getAuthenticatorAssuranceLevel()
    if (a?.currentLevel !== 'aal2') redirect('/staff/mfa')
  }
  return { id: user.id, name: p.full_name as string, role: p.role as Role, seeAll: !!p.see_all }
}
