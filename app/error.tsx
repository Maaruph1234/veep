'use client'
import { Header, Footer } from '@/components/Chrome'
// Shown when something breaks on a page, including when the database is switched off or unreachable.
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="hero-bg flex min-h-screen flex-col">
      <Header dark />
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-10">
        <div className="space-y-4 rounded-3xl bg-white p-8 text-center shadow-2xl">
          <p className="text-5xl font-black text-apcred">!</p>
          <h1 className="text-2xl font-extrabold text-navy">The system is temporarily unavailable</h1>
          <p className="text-sm text-slate-600">We could not reach the database right now. It may be switched off for maintenance or restarting. Your saved data is safe. Please wait a few minutes and try again.</p>
          <div className="flex justify-center gap-2"><button className="btn-green" onClick={() => reset()}>Try again</button><a href="/" className="btn-ghost">Home</a></div>
        </div>
      </main>
      <Footer dark />
    </div>
  )
}
