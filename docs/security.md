# Security controls

The public preview is labeled and does not submit transactions or query customer data.
Live routes require a Supabase session, an active account, and permitted role or module access.
PostgreSQL Row Level Security and checked RPCs enforce data access and sensitive writes on the server.
Artwork and payment proofs use private Storage buckets and short-lived signed URLs.
Only the publishable Supabase key belongs in browser configuration; service-role keys and database passwords stay outside this repository and Vite variables.
Security headers are configured in vercel.json. The CSP is report-only so unexpected production origins can be observed before enforcement.
Report vulnerabilities privately as described in SECURITY.md.
