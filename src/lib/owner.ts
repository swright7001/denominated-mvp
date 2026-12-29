import "server-only";
import { auth } from "@clerk/nextjs/server";
import { isClerkConfigured } from "./auth";
import { isConvexConfigured } from "./convex";

export async function ownerSession() {
  const owner = process.env.DENOMINATED_ADMIN_USER_ID;
  if (!owner || !isClerkConfigured() || !isConvexConfigured()) return null;
  const session = await auth();
  return session.userId === owner ? session : null;
}
