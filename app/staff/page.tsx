import { requireRole } from '@/lib/auth'
import { supabaseServer } from '@/lib/supabase/server'
import { Header, Footer } from '@/components/Chrome'
import StaffHome from '@/components/StaffHome'
export const dynamic = 'force-dynamic'
export default async function Staff() {
  const { name, role, seeAll } = await requireRole(['operator', 'admin'])
  const sb = supabaseServer()
  const { data: stats } = await sb.rpc('scope_stats')
  return (
    <div className="min-h-screen bg-gradient-to-b from-green-50 to-white">
      <Header who={name} logoutUrl={role === 'admin' ? '/admin/login' : '/'} />
      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6">
        <section className="hero-bg rounded-3xl p-6 text-white shadow-xl sm:p-8">
          <p className="text-sm font-semibold text-white/70">{role === 'admin' ? 'Super Administrator' : seeAll ? 'Operator (all sponsors)' : 'Operator'}</p>
          <h1 className="mt-1 text-3xl font-black tracking-tight sm:text-4xl">Welcome, {name}</h1>
          <p className="mt-2 max-w-xl text-sm text-white/80">Add your sponsors, then choose the stakeholder in each row of the sheet and type the voters. You have recorded <b>{stats?.total ?? 0}</b> voters in your sponsors so far.</p>
        </section>
        <StaffHome />
        {role === 'admin' && <p className="text-sm"><a className="underline" href="/admin">Back to the control room</a></p>}
      </main>
      <Footer />
    </div>
  )
}
