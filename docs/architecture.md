# Application architecture

The Vite client uses React Router for public preview and authenticated routes.
The public /preview tree reads isolated local fixtures and has no Supabase provider.
Live routes mount AuthProvider, require an active profile and role, and use module permissions.
The shared shell contains navigation, theme state, and the application header.
POS, Print Jobs, and Inventory keep presentation, API calls, and pure helpers in separate module files.
The browser uses only the Supabase URL and publishable key. PostgreSQL RPCs own authoritative pricing, checkout, production transitions, and stock writes.
