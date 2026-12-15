import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { auth } from '@/server/auth'
import { getSystemSettings, isConsentRequired } from '@/lib/db/queries/settings'
import { isMaintenanceExempt } from '@/lib/config/maintenance'
import { CONSENT_REQUIRED_COOKIE } from '@/lib/security/cookie-names'

function getSessionCookie(request: NextRequest) {
  // Check for both the standard and the __Secure- prefixed cookie
  const prefix = process.env.AUTH_COOKIE_PREFIX || 'better-auth'
  return (
    request.cookies.get(`${prefix}.session_token`) ||
    request.cookies.get(`__Secure-${prefix}.session_token`)
  )
}

// Admins (and admins impersonating a user) bypass maintenance mode so they
// can keep working and reach /dashboard/admin/settings to turn it off.
async function canBypassMaintenance(request: NextRequest) {
  if (!getSessionCookie(request)) return false
  // Skip the 5-min cookie cache so a demoted/banned admin loses the bypass at once.
  const session = await auth.api.getSession({ headers: request.headers, query: { disableCookieCache: true } })
  return session?.user.role === 'admin' || !!session?.session.impersonatedBy
}

export async function proxy(request: NextRequest) {
  const { pathname, origin } = request.nextUrl

  // Maintenance mode: everything except the admin-configured exempt paths
  // (plus the always-open auth paths in lib/maintenance.ts). Settings are
  // cached in-process for 10s, so this is usually no DB round trip.
  const settings = await getSystemSettings()
  if (
    settings.maintenanceMode &&
    !isMaintenanceExempt(pathname, settings.maintenanceExemptPaths) &&
    !(await canBypassMaintenance(request))
  ) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Down for maintenance' }, { status: 503 })
    }
    return NextResponse.redirect(new URL('/maintenance', origin))
  }

  // Optimistic dashboard gate — full session validation happens in
  // app/dashboard/layout.tsx.
  if (pathname.startsWith('/dashboard') && !getSessionCookie(request)) {
    const callbackUrl = encodeURIComponent(pathname + request.nextUrl.search)
    return NextResponse.redirect(
      new URL(`/login?callbackUrl=${callbackUrl}`, origin)
    )
  }

  // Hand the admin's consent-mode setting to the client (lib/cookie-consent.ts)
  // without making the root layout dynamic. Only written when it changes.
  const response = NextResponse.next()
  const consentRequired = isConsentRequired(settings) ? '1' : '0'
  if (request.cookies.get(CONSENT_REQUIRED_COOKIE)?.value !== consentRequired) {
    response.cookies.set(CONSENT_REQUIRED_COOKIE, consentRequired, {
      path: '/',
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 365,
    })
  }
  return response
}

export const config = {
  // Every route except static assets / files with an extension, so
  // maintenance mode can cover pages and API routes alike.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)'],
}
