# Landscape OS Estimate Engine

## Install
1. Copy `.env.local` from your current working project into this project root.
2. In Supabase SQL Editor, run `supabase/004_estimate_engine.sql`.
3. In VS Code terminal run `npm.cmd install`.
4. Run `npm.cmd run dev`.
5. Open `http://localhost:3000/estimates`.

## Included
- Estimate list
- New estimate form
- Customer and property selection
- Dynamic estimate line items
- Material, labor, equipment, overhead, profit, tax, and automatic totals
- Estimate details
- Edit and delete estimate
- Draft, Sent, Approved, Declined, and Converted statuses

The temporary anonymous database policies are for development only. Add authentication before production use.
