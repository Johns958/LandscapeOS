# Playwright Product Seeding Setup

The Production Drawer e2e test seeds a temporary product in Supabase before execution, then attempts cleanup after tests complete.

## Required environment variables

Set these in `.env.local` (or CI secrets):

- `NEXT_PUBLIC_SUPABASE_URL` or `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

Optional fallback if your environment already uses it:

- `SUPABASE_SERVICE_KEY`

## Safety guarantees

- Service-role credentials are used only in Node-side Playwright helper code.
- Test logs never print secret values.
- Cleanup deletes only the exact test record that was created.
- Cleanup safely skips when seeding did not create a record.
- Cleanup uses a marker and value checks to avoid deleting unrelated records.

## Failure mode

If the required service-role credential is missing, seeding fails early with a clear error explaining which variable is required.
