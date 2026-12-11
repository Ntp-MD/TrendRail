"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type ComponentProps, type MouseEvent, useEffect, useRef, useState } from "react";
import { useLang, useT } from "@/components/i18n/language-provider";
import type { CountsRead } from "@/lib/data/counts";
import { resolveSettingsSection } from "@/lib/settings-section";
import { useShowMonitor } from "./queue-activity";
import { SettingsLinks } from "./settings-links";
import { useDashboardPath } from "./use-dashboard-path";
import { WorkspaceSwitcher } from "./workspace-switcher";

type NavItem = { href: string; label: string };
type WorkspaceSwitcherProps = ComponentProps<typeof WorkspaceSwitcher>;

const OVERVIEW: NavItem = { href: "/live", label: "ภาพรวมวันนี้" };
const CHAT: NavItem = { href: "/live/chat", label: "คุยกับ Raily" };
const MARKET: NavItem = { href: "/live/items", label: "ตลาดและคู่แข่ง" };
const MARKET_ITEMS: NavItem = { href: "/live/items", label: "สัญญาณและคำยอดนิยม" };
const MONITOR: NavItem = { href: "/live/monitor", label: "ติดตามราคา" };
const ADS: NavItem = { href: "/live/ads", label: "โฆษณา" };
const KNOWLEDGE: NavItem = { href: "/live/knowledge", label: "สมองแบรนด์" };
const SETTINGS: NavItem = { href: "/live/settings", label: "ตั้งค่า" };

const DRAWER_ID = "mobile-nav-drawer";
const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), summary, input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function active(path: string, href: string): boolean {
  return href === "/live" ? path === "/live" : path === href || path.startsWith(`${href}/`);
}

function focusableElementsIn(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) =>
      !element.hasAttribute("disabled") &&
      !element.closest('[hidden], [aria-hidden="true"]') &&
      element.getClientRects().length > 0,
  );
}

export function MobileNav({
  writable = true,
  showMonitor: showMonitorProp = false,
  canViewQueue,
  workspaceSwitcher,
  showAdmin = false,
  counts,
}: {
  writable?: boolean;
  showMonitor?: boolean;
  canViewQueue?: boolean;
  workspaceSwitcher?: WorkspaceSwitcherProps;
  showAdmin?: boolean;
  counts?: CountsRead | null;
}) {
  const contextShowMonitor = useShowMonitor();
  const showMonitor = showMonitorProp || contextShowMonitor;
  const showQueue = canViewQueue ?? writable;
  const countsValue = counts?.status === "ok" ? counts.value : null;
  const t = useT();
  const lang = useLang();
  const path = useDashboardPath();
  const search = useSearchParams();
  const [open, setOpen] = useState(false);
  const [marketOpen, setMarketOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(path === "/live/settings");
  const navRef = useRef<HTMLElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const marketBackRef = useRef<HTMLButtonElement>(null);
  const settingsToggleRef = useRef<HTMLButtonElement>(null);
  const marketToggleRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef(false);
  const restoreSettingsFocusRef = useRef(false);
  const restoreMarketFocusRef = useRef(false);
  const route = `${path}?${search.toString()}`;

  const scopeParams = new URLSearchParams();
  for (const key of ["keyword", "days", "profile"]) {
    const value = search.get(key);
    if (value) scopeParams.set(key, value);
  }
  const scopeQuery = scopeParams.toString();
  const withScope = (href: string) => (scopeQuery ? `${href}?${scopeQuery}` : href);

  const close = (returnFocus: boolean) => {
    restoreFocusRef.current = returnFocus;
    restoreSettingsFocusRef.current = false;
    restoreMarketFocusRef.current = false;
    setOpen(false);
  };

  const closeSettings = () => {
    restoreSettingsFocusRef.current = true;
    setSettingsOpen(false);
  };

  const closeMarket = () => {
    restoreMarketFocusRef.current = true;
    setMarketOpen(false);
  };

  // Only an exact current destination closes here with opener focus restored
  // and no navigation; any other plain activation keeps close + navigation.
  const handleNavLinkClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      (event.currentTarget.target && event.currentTarget.target !== "_self")
    ) {
      return;
    }
    if (event.currentTarget.href === window.location.href) {
      event.preventDefault();
      close(true);
    } else {
      close(false);
    }
  };

  // Close drawer after navigating; the shell layout survives route changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentionally closes on every route change
  useEffect(() => {
    setOpen(false);
    setMarketOpen(false);
  }, [route]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!navRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const resolvedSection =
    path === "/live/settings"
      ? resolveSettingsSection(search.get("section"), {
          passwordSet: search.get("passwordSet"),
          passwordError: search.get("passwordError"),
          workspaceInvite: search.get("workspaceInvite"),
          accountInvite: search.get("accountInvite"),
          workspaceError: search.get("workspaceError"),
          workspaceArchived: search.get("workspaceArchived"),
          workspaceRestored: search.get("workspaceRestored"),
          shareLink: search.get("shareLink"),
          collect: search.get("collect"),
          cancel: search.get("cancel"),
          error: search.get("error"),
        })
      : null;
  useEffect(() => {
    setSettingsOpen(path === "/live/settings");
  }, [path]);
  useEffect(() => {
    if (!open || !settingsOpen) return;
    backRef.current?.focus({ preventScroll: true });
  }, [open, settingsOpen]);
  useEffect(() => {
    if (!open || !marketOpen) return;
    marketBackRef.current?.focus({ preventScroll: true });
  }, [open, marketOpen]);
  useEffect(() => {
    if (!open || settingsOpen || !restoreSettingsFocusRef.current) return;
    restoreSettingsFocusRef.current = false;
    settingsToggleRef.current?.focus({ preventScroll: true });
  }, [open, settingsOpen]);
  useEffect(() => {
    if (!open || marketOpen || !restoreMarketFocusRef.current) return;
    restoreMarketFocusRef.current = false;
    marketToggleRef.current?.focus({ preventScroll: true });
  }, [open, marketOpen]);
  useEffect(() => {
    if (open || !restoreFocusRef.current) return;
    restoreFocusRef.current = false;
    triggerRef.current?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const drawer = drawerRef.current;
    if (!drawer || drawer.contains(document.activeElement)) return;
    const [first] = focusableElementsIn(drawer);
    (first ?? drawer).focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    // The nav-level handler covers focus inside the drawer. This fallback keeps
    // Escape working when focus was lost to the body while the drawer stayed open.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const target = event.target;
      if (target instanceof Node && navRef.current?.contains(target)) return;
      if (drawerRef.current?.querySelector("details[open]")) return;
      if (
        target instanceof Element &&
        target.closest(
          '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], dialog[open], details[open], [popover]',
        )
      ) {
        return;
      }
      const otherDialogOpen = Array.from(
        document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"], dialog[open]'),
      ).some(
        (element) =>
          element.id !== DRAWER_ID &&
          !element.closest(`#${DRAWER_ID}`) &&
          element.getClientRects().length > 0,
      );
      if (otherDialogOpen) return;
      event.preventDefault();
      if (settingsOpen) {
        restoreSettingsFocusRef.current = true;
        setSettingsOpen(false);
      } else if (marketOpen) {
        restoreMarketFocusRef.current = true;
        setMarketOpen(false);
      } else {
        restoreFocusRef.current = true;
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, settingsOpen, marketOpen]);

  return (
    <nav
      className="mobile-nav"
      aria-label={t("เมนูหลัก")}
      ref={navRef}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          // Let the workspace disclosure inside the drawer consume its own Escape first.
          if (drawerRef.current?.querySelector("details[open]")) return;
          event.preventDefault();
          event.stopPropagation();
          if (settingsOpen) {
            closeSettings();
          } else if (marketOpen) {
            closeMarket();
          } else {
            close(true);
          }
          return;
        }
        if (!open || event.key !== "Tab") return;
        const focusables = focusableElementsIn(drawerRef.current);
        if (focusables.length === 0) {
          event.preventDefault();
          drawerRef.current?.focus({ preventScroll: true });
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        const activeInside = focusables.some((element) => element === active);
        if (event.shiftKey && (active === first || !activeInside)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (active === last || !activeInside)) {
          event.preventDefault();
          first.focus();
        }
      }}
    >
      <button
        type="button"
        ref={triggerRef}
        tabIndex={open ? -1 : undefined}
        className="icon-btn mobile-menu-trigger"
        aria-expanded={open}
        aria-controls={open ? DRAWER_ID : undefined}
        aria-label={t("เมนูหลัก")}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="icon-swap" data-state={open ? "on" : "off"} aria-hidden="true">
          <svg
            className="icon-a"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
          <svg
            className="icon-b"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </span>
      </button>
      {open ? (
        <>
          <button
            type="button"
            className="mobile-nav-scrim"
            aria-hidden="true"
            tabIndex={-1}
            onClick={() => close(true)}
          />
          <div
            className="mobile-nav-drawer"
            id={DRAWER_ID}
            ref={drawerRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={t("เมนูหลัก")}
          >
            {settingsOpen ? (
              <div className="mobile-nav-subview" id="mobile-settings-links">
                <div className="mobile-nav-subview-head">
                  <button
                    type="button"
                    ref={backRef}
                    className="mobile-nav-back"
                    onClick={closeSettings}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      aria-hidden="true"
                    >
                      <path d="m15 18-6-6 6-6" />
                    </svg>
                    {lang === "th" ? "เมนู" : "Menu"}
                  </button>
                  <span className="mobile-nav-subview-title">{t(SETTINGS.label)}</span>
                </div>
                <SettingsLinks
                  activeSection={resolvedSection}
                  lang={lang}
                  onNavigate={handleNavLinkClick}
                  showQueue={showQueue}
                  sourcesBadge={countsValue?.sources}
                  archiveBadge={countsValue?.archive}
                  currentPath={path}
                />
              </div>
            ) : marketOpen ? (
              <div className="mobile-nav-subview" id="mobile-market-links">
                <div className="mobile-nav-subview-head">
                  <button
                    type="button"
                    ref={marketBackRef}
                    className="mobile-nav-back"
                    onClick={closeMarket}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      aria-hidden="true"
                    >
                      <path d="m15 18-6-6 6-6" />
                    </svg>
                    {lang === "th" ? "เมนู" : "Menu"}
                  </button>
                  <span className="mobile-nav-subview-title">{t(MARKET.label)}</span>
                </div>
                <Link
                  href={withScope(MARKET_ITEMS.href)}
                  className={
                    active(path, MARKET_ITEMS.href) || path === "/live/terms" ? "active" : undefined
                  }
                  aria-current={
                    active(path, MARKET_ITEMS.href) || path === "/live/terms" ? "page" : undefined
                  }
                  onClick={handleNavLinkClick}
                >
                  {t(MARKET_ITEMS.label)}
                  {countsValue?.items === undefined ? null : (
                    <span className="badge-n">{countsValue.items}</span>
                  )}
                </Link>
                {showMonitor || writable ? (
                  <Link
                    href={MONITOR.href}
                    className={active(path, MONITOR.href) ? "active" : undefined}
                    aria-current={active(path, MONITOR.href) ? "page" : undefined}
                    onClick={handleNavLinkClick}
                  >
                    {t(MONITOR.label)}
                  </Link>
                ) : null}
                <Link
                  href={ADS.href}
                  className={active(path, ADS.href) ? "active" : undefined}
                  aria-current={active(path, ADS.href) ? "page" : undefined}
                  onClick={handleNavLinkClick}
                >
                  {t(ADS.label)}
                  {countsValue?.ads === undefined ? null : (
                    <span className="badge-n">{countsValue.ads}</span>
                  )}
                </Link>
              </div>
            ) : (
              <>
                <div className="mobile-nav-scroll">
                  {workspaceSwitcher ? <WorkspaceSwitcher {...workspaceSwitcher} /> : null}
                  <Link
                    href={withScope(OVERVIEW.href)}
                    className={path === "/live" ? "active" : undefined}
                    aria-current={path === "/live" ? "page" : undefined}
                    onClick={handleNavLinkClick}
                  >
                    {t(OVERVIEW.label)}
                  </Link>
                  <Link
                    href={CHAT.href}
                    className={active(path, CHAT.href) ? "active" : undefined}
                    aria-current={active(path, CHAT.href) ? "page" : undefined}
                    onClick={handleNavLinkClick}
                  >
                    {t(CHAT.label)}
                  </Link>
                  <button
                    type="button"
                    ref={marketToggleRef}
                    className={`mobile-nav-settings-toggle${isMarketPath(path) ? " active" : ""}`}
                    aria-expanded={marketOpen}
                    aria-controls="mobile-market-links"
                    aria-current={isMarketPath(path) ? "page" : undefined}
                    onClick={() => setMarketOpen(true)}
                  >
                    <span>{t(MARKET.label)}</span>
                    <svg
                      className="nav-chevron"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      aria-hidden="true"
                    >
                      <path d="m9 18 6-6-6-6" />
                    </svg>
                  </button>
                  <Link
                    href={KNOWLEDGE.href}
                    className={active(path, KNOWLEDGE.href) ? "active" : undefined}
                    aria-current={active(path, KNOWLEDGE.href) ? "page" : undefined}
                    onClick={handleNavLinkClick}
                  >
                    {t(KNOWLEDGE.label)}
                  </Link>
                  <Link href="/privacy" onClick={handleNavLinkClick}>
                    {lang === "th" ? "ความเป็นส่วนตัว" : "Privacy"}
                  </Link>
                  {showAdmin === true ? (
                    <Link
                      href="/admin"
                      onClick={handleNavLinkClick}
                      aria-label={lang === "th" ? "คอนโซลเจ้าของ" : "Owner Console"}
                    >
                      {lang === "th" ? "คอนโซลเจ้าของ" : "Owner Console"}
                    </Link>
                  ) : null}
                </div>
                <div className="mobile-nav-settings-footer">
                  <button
                    type="button"
                    ref={settingsToggleRef}
                    className={`mobile-nav-settings-toggle${path === "/live/settings" ? " active" : ""}`}
                    aria-current={path === "/live/settings" ? "page" : undefined}
                    aria-controls="mobile-settings-links"
                    onClick={() => setSettingsOpen(true)}
                  >
                    <span>{t(SETTINGS.label)}</span>
                    <svg
                      className="nav-chevron"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      aria-hidden="true"
                    >
                      <path d="m9 18 6-6-6-6" />
                    </svg>
                  </button>
                </div>
              </>
            )}
          </div>
        </>
      ) : null}
    </nav>
  );
}

const MARKET_PATHS = ["/live/items", "/live/terms", "/live/monitor", "/live/ads"];

function isMarketPath(path: string): boolean {
  return MARKET_PATHS.some((href) => path === href || path.startsWith(`${href}/`));
}
