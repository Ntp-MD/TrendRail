import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { signOut } from "@/app/auth/actions";
import { AdminConsole, SignOutButton } from "@/components/admin/admin-console";
import { buttonVariants } from "@/components/ui/button";
import { loadAdminOverview } from "@/lib/admin/overview";
import type { AdminOverview } from "@/lib/admin/overview-core";
import { getStrictOwnerSession } from "@/lib/auth/admin-session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "TrendRail Owner Console",
  description: "Strict owner-only administration for TrendRail.",
};

/**
 * `/admin` — strict owner console. Unauthenticated visitors are sent to the
 * real login form (`/login?next=/admin`, which Open Access never bypasses);
 * signed-in non-owners get a 403 screen; only the configured owner sees the
 * console. Open Access never satisfies this gate.
 */
export default async function AdminPage() {
  const session = await getStrictOwnerSession();

  if (session.status === "unauthenticated") {
    redirect("/login?next=/admin");
  }

  if (session.status === "forbidden") {
    return (
      <main className="mx-auto flex w-full max-w-xl flex-col gap-6 p-6 text-foreground">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold">403 — Owner only</h1>
          <h2 className="text-base font-medium">Access denied</h2>
          <p className="text-sm text-muted-foreground">
            This console is restricted to the configured TrendRail owner account. The account signed
            in here does not have owner access.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link className={buttonVariants({ variant: "outline" })} href="/live">
            Back to /live
          </Link>
          <SignOutButton signOutAction={signOut} />
        </div>
      </main>
    );
  }

  let initialOverview: AdminOverview | null = null;
  try {
    initialOverview = await loadAdminOverview();
  } catch {
    initialOverview = null;
  }

  return (
    <AdminConsole
      ownerEmail={session.user.email}
      initialOverview={initialOverview}
      signOutAction={signOut}
    />
  );
}
