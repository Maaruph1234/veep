import { Header, Footer } from '@/components/Chrome'
export default function NotFound() {
  return (
    <div className="hero-bg flex min-h-screen flex-col">
      <Header dark />
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-10">
        <div className="space-y-4 rounded-3xl bg-white p-8 text-center shadow-2xl">
          <p className="text-6xl font-black text-apcred">404</p>
          <h1 className="text-2xl font-extrabold text-navy">Page not found</h1>
          <p className="text-sm text-slate-600">The page you are looking for does not exist, or you do not have access to it.</p>
          <a href="/" className="btn-green">Go to the home page</a>
        </div>
      </main>
      <Footer dark />
    </div>
  )
}
