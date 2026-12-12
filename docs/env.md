# Environment configuration

Copy .env.example to .env.local for local development. Git ignores .env.local.
VITE_SUPABASE_URL is the project API URL. VITE_SUPABASE_PUBLISHABLE_KEY is the browser-safe publishable key.
The VITE_ prefix intentionally exposes values to the compiled browser bundle. Never place a service-role key, secret key, access token, or database password under that prefix.
The read-only public preview uses local sample fixtures; live data operations require the configured Supabase project and authorized staff accounts.
If a production URL or key changes, update the deployment environment and rebuild the Vite bundle.
