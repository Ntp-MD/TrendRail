import Link from "next/link";
import { redirect } from "next/navigation";

import { ICONS, MOCK_SOURCE_HEALTH, type MockViewData, VIEWS } from "@/app/mock-home-data";
import AdsView from "@/app/mock-views/ads";
import ArchiveView from "@/app/mock-views/archive";
import CalendarView from "@/app/mock-views/calendar";
import CompetitorsView from "@/app/mock-views/competitors";
import CrmView from "@/app/mock-views/crm";
import GoalsView from "@/app/mock-views/goals";
import IdeasView from "@/app/mock-views/ideas";
import ItemsView from "@/app/mock-views/items";
import OverviewView from "@/app/mock-views/overview";
import ReportsView from "@/app/mock-views/reports";
import SettingsView from "@/app/mock-views/settings";
import SourcesView from "@/app/mock-views/sources";
import TasksView from "@/app/mock-views/tasks";
import TermsView from "@/app/mock-views/terms";
import UnknownView from "@/app/mock-views/unknown";
import { BrandLogo } from "@/components/brand-logo";
import { PatchNotes } from "@/components/live/patch-notes";
import { ThemeToggle } from "@/components/live/theme-toggle";
import { UserMenu } from "@/components/live/user-menu";
import { MOCK_ITEMS, MOCK_PROFILES, mockTerms } from "@/lib/mock/fixtures";
import { appVariant } from "@/lib/variant";

export default async function MockPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const { view = "overview" } = await searchParams;
  const variant = appVariant();
  if (variant === "live" || appVariant() === "mockup") redirect("/live");
  const items = MOCK_ITEMS;
  const sources = MOCK_SOURCE_HEALTH.map((source) => source.name);
  const totalScore = items.reduce((sum, item) => sum + Number(item.score), 0);
  const terms = mockTerms();
  const termTotal = terms.reduce((sum, [, count]) => sum + count, 0);
  const data: MockViewData = { items, sources, terms, totalScore, termTotal };

  return (
    <>
      <link rel="stylesheet" href="/assets/css/user-menu.css" />
      <div className="app">
        <aside className="sidebar" aria-label="Primary">
          <div className="logo">
            <BrandLogo />
          </div>
          <nav className="nav">
            {VIEWS.map((item) =>
              item.locked ? (
                <span key={item.key} className="locked" aria-disabled="true" title="Coming soon">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path d={ICONS[item.key]} />
                  </svg>
                  {item.label}
                  <svg
                    className="lock-ico"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <rect x="4" y="10.5" width="16" height="9.5" rx="2" />
                    <path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" />
                  </svg>
                </span>
              ) : (
                <Link
                  key={item.key}
                  href={item.href}
                  className={view === item.key ? "active" : ""}
                  aria-current={view === item.key ? "page" : undefined}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path d={ICONS[item.key]} />
                  </svg>
                  {item.label}
                  {item.key === "items" && <span className="badge-n">{items.length}</span>}
                  {item.key === "sources" && <span className="badge-n">{sources.length}</span>}
                </Link>
              ),
            )}
          </nav>
          <div className="help-card">
            <span className="proto-tag">
              {variant === "mockup" ? "MOCKUP · sample data" : "MOCK PREVIEW · real data at /live"}
            </span>
            <PatchNotes />
            <Link className="ver-legal" href="/privacy">
              Privacy &amp; cookies
            </Link>
          </div>
        </aside>

        <h2 className="visually-hidden">Overview</h2>
        <div className="main">
          <div className="topbar">
            <h1>Analytics</h1>
            <div className="top-actions">
              <ThemeToggle />
              <UserMenu mode="mock" name="ITOPPLUS" email="demo@trendrail.app" />
            </div>
            <div className="page-sub">
              {variant === "mockup"
                ? "MOCKUP · sample data · no backend"
                : "MOCK PREVIEW · production data lives at /live"}
            </div>
          </div>

          <nav className="mobile-nav" aria-label="Mobile">
            {VIEWS.map((item) =>
              item.locked ? (
                <span key={item.key} className="locked" aria-disabled="true" title="Coming soon">
                  {item.label}
                </span>
              ) : (
                <Link
                  key={item.key}
                  href={item.href}
                  aria-current={view === item.key ? "page" : undefined}
                >
                  {item.label}
                </Link>
              ),
            )}
          </nav>

          <div className="fetch-strip">
            <div className="fetch-main">
              <div className="field">
                <label htmlFor="mockProfile">โปรไฟล์</label>
                <select id="mockProfile" defaultValue="0">
                  <option value="0">Keyword ใหม่</option>
                  {MOCK_PROFILES.map((profile) => (
                    <option key={profile.name}>{profile.name}</option>
                  ))}
                </select>
              </div>
              <div className="field grow">
                <label htmlFor="mockKeyword">Keyword</label>
                <input
                  id="mockKeyword"
                  type="text"
                  placeholder="Keyword…"
                  defaultValue="Digital Marketing"
                />
              </div>
              <div className="field">
                <label htmlFor="mockSources">Sources</label>
                <select id="mockSources" defaultValue="YouTube">
                  <option>YouTube</option>
                  <option>Facebook</option>
                  <option>TikTok</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="mockFresh">Fresh</label>
                <select id="mockFresh" defaultValue="30">
                  <option value="30">30 วัน</option>
                  <option value="7">7 วัน</option>
                  <option value="0">ทั้งหมด</option>
                </select>
              </div>
              <button className="btn btn-primary fetch-btn" type="button">
                Search Now
              </button>
            </div>
            <div className="status">Sample data (mock) · ปุ่มนี้ไม่เรียก backend</div>
          </div>

          {view === "overview" && <OverviewView {...data} />}
          {view === "items" && <ItemsView {...data} />}
          {view === "sources" && <SourcesView {...data} />}
          {view === "terms" && <TermsView {...data} />}
          {view === "ideas" && <IdeasView {...data} />}
          {view === "archive" && <ArchiveView {...data} />}
          {view === "ads" && <AdsView {...data} />}
          {view === "crm" && <CrmView {...data} />}
          {view === "competitors" && <CompetitorsView {...data} />}
          {view === "calendar" && <CalendarView {...data} />}
          {view === "tasks" && <TasksView {...data} />}
          {view === "reports" && <ReportsView {...data} />}
          {view === "goals" && <GoalsView {...data} />}
          {view === "settings" && <SettingsView {...data} />}
          {!VIEWS.some((item) => item.key === view) && <UnknownView {...data} />}
        </div>
      </div>
    </>
  );
}
