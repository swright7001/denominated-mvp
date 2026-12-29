import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { browserId, dayMs, type Activity } from "../../src/lib/activity";
import { getScenario } from "../../src/lib/scenarios";

const activeWindow = 5 * 60_000;

// Store presence separately so item counts never contain browser identifiers.
export const record = mutation({
  args: {
    secret: v.string(),
    event: v.union(v.literal("presence"), v.literal("calculator_used"),
      v.literal("preset_opened"), v.literal("result_copied")),
    browser: v.optional(v.string()),
    preset: v.optional(v.string()),
  },
  handler: async (ctx, { secret, event, browser, preset }) => {
    const key = process.env.DENOMINATED_ACTIVITY_WRITE_SECRET;
    if (!key || key.length < 32 || secret !== key) throw new Error("Unauthorized");
    const now = Date.now();
    if (event === "presence") {
      if (!browser || !browserId.test(browser) || preset !== undefined) throw new Error("Invalid presence");
      const previous = await ctx.db.query("activityPresence")
        .withIndex("by_browser", q => q.eq("browser", browser)).unique();
      if (!previous) await ctx.db.insert("activityPresence", { browser, seen: now });
      else if (now - previous.seen >= 50_000) await ctx.db.patch(previous._id, { seen: now });
      return;
    }
    if (browser !== undefined || (preset !== undefined && (event !== "calculator_used" || !getScenario(preset)))) {
      throw new Error("Invalid activity");
    }
    const day = Math.floor(now / dayMs);
    const row = await ctx.db.query("activityDays").withIndex("by_day", q => q.eq("day", day)).unique();
    const totals = {
      day,
      calculations: (row?.calculations ?? 0) + Number(event === "calculator_used"),
      opens: (row?.opens ?? 0) + Number(event === "preset_opened"),
      copies: (row?.copies ?? 0) + Number(event === "result_copied"),
      presets: { ...row?.presets },
    };
    if (preset) totals.presets[preset] = (totals.presets[preset] ?? 0) + 1;
    if (row) await ctx.db.patch(row._id, totals);
    else await ctx.db.insert("activityDays", totals);
  },
});

export const summary = query({
  args: {},
  handler: async (ctx): Promise<Activity | null> => {
    const owner = process.env.DENOMINATED_ADMIN_USER_ID;
    const issuer = process.env.CLERK_JWT_ISSUER_DOMAIN;
    const viewer = await ctx.auth.getUserIdentity();
    if (!owner || !issuer || viewer?.subject !== owner || viewer.issuer !== issuer) return null;
    const now = Date.now();
    const active = await ctx.db.query("activityPresence")
      .withIndex("by_seen", q => q.gt("seen", now - activeWindow)).take(1001);
    const today = Math.floor(now / dayMs);
    const days = await ctx.db.query("activityDays")
      .withIndex("by_day", q => q.gte("day", today - 29).lte("day", today)).take(30);
    return {
      generatedAt: now, active: Math.min(1000, active.length), capped: active.length > 1000,
      days: days.map(({ day, calculations, opens, copies, presets }) =>
        ({ day, calculations, opens, copies, presets })),
    };
  },
});

export const expire = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const stale = await ctx.db.query("activityPresence")
      .withIndex("by_seen", q => q.lte("seen", now - activeWindow)).take(256);
    const old = await ctx.db.query("activityDays")
      .withIndex("by_day", q => q.lt("day", Math.floor(now / dayMs) - 29)).take(32);
    for (const row of [...stale, ...old]) await ctx.db.delete(row._id);
    if (stale.length === 256 || old.length === 32) {
      await ctx.scheduler.runAfter(0, internal.activity.expire, {});
    }
  },
});
