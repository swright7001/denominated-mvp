# DEN-142: preserve existing saves during cutover

Shawn Wright owns support, the maintenance window and rollback. This is a
one-time gate, not a migration command. No release until explicitly approved.
Leave checkout and both email schedulers off. Do not route live events to a
paused backend. Never import into Preview or commit backups, payloads or keys.

1. Confirm the live free source (`strong-sandpiper-314`, development type)
   and inactive destination (`prod:handsome-tortoise-483`), each using
   `https://clerk.getdenominated.com`. Keep the last good site and backend
   versions. Verify the independently restored, private `free.zip` and
   **post-import** `staged.zip` baselines. The latter already contains the
   matching save and existing Lifetime grants. Do not import it again.
2. After approval, notify users of temporary account unavailability. Stop
   writers, including workers and admin imports. Check pending operations and
   drain in-flight calls. [Pause the source in Convex](https://docs.convex.dev/production/pause-deployment)
   so previously loaded clients cannot save to it. Check pause status and
   keep the target inaccessible to clients until the delta check passes.
   Verify free calculation without a login. Do not rely on an in-app banner
   or a browser refresh as a write lock.
3. Under a private directory outside the repo on encrypted storage, set
   `umask 077`. Use new paths every time. From the linked checkout, with
   `BASE` pointing to restored baselines and `NOW` to an empty private directory:

   ```sh
   npx convex export --deployment strong-sandpiper-314 --include-file-storage --path "$NOW/free.zip"
   npx convex export --deployment handsome-tortoise-483 --include-file-storage --path "$NOW/target.zip"
   node --import tsx scripts/verify-cutover.ts "$BASE/free.zip" "$BASE/staged.zip" "$NOW/free.zip" "$NOW/target.zip"
   ```

4. Require two true results and exit 0. The offline comparison checks complete
   rows including IDs and times, schema exports and table membership. It
   tolerates ordering, not new files, nonempty storage or unreviewed changes.
   It cannot attest to snapshot provenance, freshness or paused status. Verify
   these separately. If export or comparison fails, **stop**. Keep the source
   authoritative and restore its availability if safe. Reconcile new, edited
   and deleted rows before re-baselining. Never overwrite a changed record.
   Match only exact live owner token identifiers, never email. Deduplicate saves
   by owner + client ID, sent deliveries by owner + kind + period. Stop on
   conflicts or pending sends. Preserve quarantined owners and receipts outside
   live billing. Do not copy test Stripe identifiers or replace a table.
5. With release approval, verify compatible functions and indexes, the actual
   rendered target and issuer, then sign in and verify entitlement and the
   existing save. Save and reopen an authorized scenario after reload. Check
   sign-out, anonymous calculator and checkout disabled. Keep the old
   deployment intact and fenced against stale clients. Review queued jobs
   before resuming either deployment.
6. Rollback: stop target writes and capture fresh exports again. A successful
   save, account sync or webhook may have changed the target. If so, reconcile
   those changes by owner with the operator before redirecting any clients;
   never roll back a database by replacing it with a stale snapshot. Keep
   only one writable deployment, restore the approved site and original
   backend together, and recheck sign-in, saves and free checkout state.
