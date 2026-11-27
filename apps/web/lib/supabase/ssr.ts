import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { appVariant } from "@/lib/variant";

export async function createSupabaseServerClient() {
  if (appVariant() === "mockup") throw new Error("Supabase is unavailable in mockup");
  const cookieStore = await cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error(
      "Supabase auth env missing: NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY",
    );
  }

  return createServerClient(url, key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a server component: proxy refreshes the session.
        }
      },
    },
  });
}
