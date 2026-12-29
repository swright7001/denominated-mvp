import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  activityPresence: defineTable({
    browser: v.string(),
    seen: v.number(),
  }).index("by_browser", ["browser"]).index("by_seen", ["seen"]),

  activityDays: defineTable({
    day: v.number(),
    calculations: v.number(),
    opens: v.number(),
    copies: v.number(),
    presets: v.record(v.string(), v.number()),
  }).index("by_day", ["day"]),
});
