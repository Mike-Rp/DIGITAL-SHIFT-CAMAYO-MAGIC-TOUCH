# Deployment

The main branch is connected to the existing DigitalShift Vercel project.
Install with the checked-in pnpm lockfile and run lint, typecheck, tests, and build before release.
Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in the intended Vercel environment. Never use a service-role key in a VITE_ variable.
Vercel serves direct client-side routes through the SPA rewrite in vercel.json.
After deployment, confirm / opens the labeled preview without sign-in, /preview/pos refreshes, and /pos still requires staff sign-in.
Verify real transactions only with authorized test accounts and a suitable test database.
