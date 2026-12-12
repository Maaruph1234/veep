import { notFound } from 'next/navigation'
import { requireRole } from '@/lib/auth'
import { supabaseServer } from '@/lib/supabase/server'
import { Header, Footer } from '@/components/Chrome'
import Sheet from '@/components/Sheet'
export const dynamic = 'force-dynamic'
export default async function SponsorPage({ params }: { params: { id: string } }) {
  const { name, role } = await requireRole(['operator', 'admin'])
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) notFound()
  const sb = supabaseServer()
  const { data: sp } = await sb.from('sponsors').select('id, sponsor_name, status, sponsor_categories(name, quota)').eq('id', params.id).maybeSingle()
  if (!sp) notFound()   // not assigned to this operator, or does not exist
  const cat: any = sp.sponsor_categories
  return (
    <div className="min-h-screen bg-gradient-to-b from-green-50 to-white">
      <Header who={name} logoutUrl={role === 'admin' ? '/admin/login' : '/'} />
      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6">
        <p className="text-sm"><a className="underline" href="/staff">Back to sponsors</a>{role === 'admin' && <> · <a className="underline" href="/admin">Control room</a></>}</p>
        <section className="hero-bg rounded-3xl p-6 text-white shadow-xl sm:p-8">
          <p className="text-sm font-semibold text-white/70">{cat?.name || 'Position not set'}</p>
          <h1 className="mt-1 text-3xl font-black tracking-tight sm:text-4xl">{sp.sponsor_name}</h1>
          <p className="mt-2 max-w-xl text-sm text-white/80">
            {sp.status !== 'active' ? 'This sponsor is inactive. You can view records but not add new ones.'
              : cat ? <>Target: <b>{cat.quota} voters</b>. Enter them below.</> : 'The admin has not set this sponsor\'s position yet, so records cannot be added.'}
          </p>
        </section>
        <Sheet sponsorId={sp.id} quota={cat?.quota} canExport={role === 'admin'} />
      </main>
      <Footer />
    </div>
  )
}
