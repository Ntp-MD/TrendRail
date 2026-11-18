"use server";

import { cookies } from "next/headers";

import { COOKIE_NOTICE_COOKIE, COOKIE_NOTICE_VALUE } from "@/lib/cookie-notice";

export async function acknowledgeCookieNotice(): Promise<void> {
  const store = await cookies();
  store.set(COOKIE_NOTICE_COOKIE, COOKIE_NOTICE_VALUE, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
}
