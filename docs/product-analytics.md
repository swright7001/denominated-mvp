# Product analytics

## Owner view (DEN-152)

Sign in with the configured Clerk owner and open `/admin`. There is no customer
navigation link. Both Next and the Convex read function verify the owner;
Convex additionally checks the signed token issuer. Missing roles or credentials
never grant access. The API response is private and not cacheable.

1. Production uses a separate activity-only Convex project: `denominated-activity`.
   From `activity-runtime/`, check `CONVEX_DEPLOYMENT=prod:quirky-pony-428 ../node_modules/.bin/convex deployments`,
   the production Clerk issuer and the same Convex JWT template used for goals.
   Run `CONVEX_DEPLOYMENT=prod:quirky-pony-428 ../node_modules/.bin/convex deploy --dry-run`
   before deploying without that flag. Never deploy this schema to the accounts
   project. Production reads and writes require the exact host environment,
   app URL and issuer in `src/lib/activity-target.ts`. The isolated QA site
   can use its own test account backend, never production. At host migration
   retain the same activity project. Configure the verified owner again and
   rotate the writer key during the handover; do not copy a QA key to production.
2. On both servers (Next and its matching Convex environment), set
   `DENOMINATED_ADMIN_USER_ID` to the exact Clerk user ID, not an email, and
   `DENOMINATED_ACTIVITY_WRITE_SECRET` to a separate random 32-byte secret.
   Never reuse the Stripe sync secret or expose these through public variables.
3. Set `NEXT_PUBLIC_ACTIVITY_ENABLED=true` at build time and rebuild the site.
   The default is off. Never mix test and production environments.
4. Verify anonymous and non-owner requests fail for both routes. As a visitor,
   open Rent, calculate and copy a result. As owner, confirm the metrics change
   on the next visible refresh (30 seconds). Verify a custom run increments only
   total runs. If counters stay flat, check server warnings and matching secrets.
5. To stop collection, remove the write key on both servers, unset the flag,
   rebuild and leave cleanup running. Rotate the owner ID on both sides to
   revoke access. No change to the public calculator is required.

### Reading the numbers

- Active browsers are an estimate, not accounts or unique people. Visible
  activity sends at most one pulse per minute across tabs, except for races.
  The random local storage key is not reused after five minutes idle. The
  server excludes expired presence immediately, then purges every five minutes.
  Counts above 1,000 display as 1,000+. No visitor key is attached to a run.
- Daily event counters cover the current UTC day (partial) and 29 prior
  days, with no historical backfill. The owner can select 7 or 30 days.
  Missing days mean no recorded runs, not necessarily no traffic. Repeated,
  synthetic or blocked requests and service failures can skew totals. Public
  analytics are not suitable for billing or fraud detection. Review host
  traffic limits and Convex usage before enabling.
- The top five examples use public catalog slugs on explicit calculator runs
  only. Custom, shared, renamed and implicit default runs get no item label.
  Result copies count copy actions, not published shares. Newsletter text is
  generated locally and never sent. It requires five runs in total, and lists
  up to three examples with at least five runs each. This is a frequency
  threshold, not proof of distinct people or purchases.
- Do Not Track and Global Privacy Control suppress first-party events. Optional
  hosting analytics and hosting logs are separate. No cookies or replay are
  added by these counters.

## Event contract

| Event              | Allowed property                   | Purpose                          |
| ------------------ | ---------------------------------- | -------------------------------- |
| `calculator_used`  | `source`: `direct`, `shared`; optional direct catalog slug | Calculator adoption              |
| `preset_opened`    | `surface`: `home`, `examples`      | Preset discovery                 |
| `result_copied`    | `format`: `tweet`, `scenario_link` | Sharing behavior                 |
| `cta_clicked`      | fixed CTA identifier               | Navigation and conversion intent |
| `checkout_started` | `plan`: fixed plan identifier      | Paid Preview funnel intent       |

Presence accepts only a random UUIDv4 in a separate event and is not logged.
The API accepts only those enumerated fields, rejects cross-origin requests,
and limits event bodies to 256 bytes. Unknown fields are discarded. Events do
not include scenario or item names, prices, assumptions, email addresses,
Clerk/Stripe/Convex identifiers, page URLs, query strings, IP addresses, or
free-form text. Denominated does not implement session replay.

Vercel may process request-level infrastructure metadata under the Vercel
service configuration. The product event itself intentionally contains no
account or private scenario identifier and cannot be used to reconstruct an
individual's calculator activity.

## Existing Vercel logs

Use Vercel Web Analytics for pageview and route adoption. Use Vercel Runtime
Logs for custom events:

1. Open the Denominated project in Vercel.
2. Choose **Logs** and select the Production environment and desired time
   window.
3. Filter by an exact event name such as `calculator_used`, `preset_opened`,
   `result_copied`, `cta_clicked`, or `checkout_started`.
4. Compare event counts across equal periods. Do not attempt to identify or
   profile individual visitors.

Useful launch funnel reviews:

- calculator adoption: `calculator_used`
- calculator-to-share: compare `calculator_used` with `result_copied`
- example discovery: `preset_opened`, grouped by `surface`
- homepage CTA mix: `cta_clicked` filtered to `hero_run_scenario` and
  `hero_view_examples`
- signup prompt response: `cta_clicked` filtered to
  `signup_save_scenario` and `signup_continue_without_account`
- paid Preview intent: `checkout_started`, grouped by fixed `plan`

Review daily during launch week and weekly afterward. Aggregate counts may be
used for product decisions; they are not financial behavior or investment
signals.
