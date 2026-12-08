import { NextResponse, type NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  // If Supabase email confirmation redirected to Site URL (/?code=...), forward to /auth/callback
  const code = request.nextUrl.searchParams.get('code');
  if (code && request.nextUrl.pathname === '/') {
    const url = request.nextUrl.clone();
    url.pathname = '/auth/callback';
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/'],
};
