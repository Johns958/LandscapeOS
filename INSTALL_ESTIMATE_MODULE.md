# Install the Landscape OS Estimate Engine

## 1. Back up the current project
Rename your current folder:

`C:\Users\John\LandscapeOS\office-dashboard`

to:

`office-dashboard-before-estimates`

## 2. Extract this ZIP
Extract the included `office-dashboard` folder into:

`C:\Users\John\LandscapeOS`

The new project path must be:

`C:\Users\John\LandscapeOS\office-dashboard`

## 3. Copy your Supabase settings
Copy `.env.local` from the backup folder into the new `office-dashboard` folder.

Do not share `.env.local`; it contains your Supabase project information.

## 4. Run the database migration
1. Open Supabase in Chrome.
2. Open the LandscapeOS project.
3. Select **SQL Editor**.
4. Select **New query**.
5. In VS Code, open `supabase/004_estimate_engine.sql`.
6. Press `Ctrl+A`, then `Ctrl+C`.
7. Paste it into Supabase SQL Editor.
8. Select **Run**.
9. Confirm that `estimates` and `estimate_items` appear in Table Editor.

This migration is safe for your current database because it creates the missing tables before adding indexes and policies.

## 5. Install packages
Open the new project in VS Code. In **Terminal → New Terminal**, verify the prompt ends in:

`C:\Users\John\LandscapeOS\office-dashboard>`

Run:

`npm.cmd install`

## 6. Start Landscape OS
Run:

`npm.cmd run dev`

Keep the terminal open. Open Chrome at:

`http://localhost:3000/estimates`

## 7. Test the workflow
1. Select **+ New Estimate**.
2. Choose a customer and property.
3. Enter the project name.
4. Add estimate line items.
5. Enter material cost, labor hours, labor rate, equipment cost, or a selling price.
6. Review overhead, profit, tax, and total calculations.
7. Select **Create Estimate**.
8. Open the estimate from the list.
9. Test **Edit** and **Delete**.

## Included features
- Estimate list
- Customer and property selection
- Dynamic line items
- Material, labor, equipment, overhead, profit, tax, and totals
- Detail page
- Edit and delete
- Customer-specific estimate list and creation
- Draft, Sent, Approved, Declined, and Converted statuses

## Security
The migration includes temporary anonymous development policies. Build Supabase authentication and replace these policies before production use.
