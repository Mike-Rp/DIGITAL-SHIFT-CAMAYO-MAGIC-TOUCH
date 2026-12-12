# Database boundaries

Supabase Auth identities link to profiles and user_roles; employee_permissions provides operational overrides.
The catalog contains services, variants, finishings, and material requirements.
Orders own order items, payment records, and print jobs. A confirmed production item can create a linked job; a quick sale does not require one.
Inventory separates physical on-hand stock from reservations and records changes in an auditable movement ledger.
Versioned SQL changes live under supabase/migrations. Apply them in filename order after reviewing existing tables, policies, and data.
Do not write order, payment, or stock tables directly from preview fixtures.
