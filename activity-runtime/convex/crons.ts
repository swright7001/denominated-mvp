import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.interval("expire site activity", { minutes: 5 }, internal.activity.expire, {});
export default crons;
