import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
export async function middleware(req: NextRequest) {
  let res = NextResponse.next({ request: req })
  const p = req.nextUrl.pathname
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const toLogin = () => {
    const u = req.nextUrl.clone(); u.pathname = p.startsWith('/admin') ? '/admin/login' : '/'
    return NextResponse.redirect(u)
  }
  const protectedPath = p.startsWith('/staff') || p.startsWith('/dashboard') || (p.startsWith('/admin') && p !== '/admin/login')
  if (!url || !key) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY')
    return protectedPath ? toLogin() : res
  }
  try {
  const sb = createServerClient(url, key, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value))
        res = NextResponse.next({ request: req })
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options))
      },
    },
  })
  const { data: { user } } = await sb.auth.getUser()
  if (!user && protectedPath) return toLogin()
  return res
  } catch (e) {
    console.error('Middleware auth check failed', e)
    return protectedPath ? toLogin() : res
  }
}
export const config = { matcher: ['/dashboard/:path*', '/staff/:path*', '/admin/:path*'] }
