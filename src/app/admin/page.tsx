import { notFound } from "next/navigation";
import { Layout } from "@/components/Layout";
import { OwnerActivity } from "@/components/OwnerActivity";
import { ownerSession } from "@/lib/owner";
import { activityTarget } from "@/lib/activity-target";
import { headers } from "next/headers";

export const metadata = {
  title: "Site activity",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!appUrl || !activityTarget(appUrl) || (await headers()).get("host") !== new URL(appUrl).host ||
      !(await ownerSession())) notFound();
  return (
    <Layout>
      <section className="container py-10">
        <p className="eyebrow">Owner dashboard</p>
        <h1 className="mt-3 text-4xl md:text-6xl">Site <em>activity</em></h1>
        {process.env.NEXT_PUBLIC_ACTIVITY_ENABLED === "true" &&
          (process.env.DENOMINATED_ACTIVITY_WRITE_SECRET?.length ?? 0) >= 32
          ? <OwnerActivity />
          : <p className="mt-6">Activity collection is off for this site.</p>}
      </section>
    </Layout>
  );
}
