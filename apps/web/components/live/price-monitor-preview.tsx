"use client";

import { useState } from "react";
import { useLang, useT } from "@/components/i18n/language-provider";
import { type Lang, trTemplate } from "@/lib/i18n";
import {
  type DerivedPriceChange,
  derivePriceChange,
  formatBangkokTimestamp,
  formatThb,
  type MonitorConnectionMode,
  type MonitorPreviewFixture,
  pickBilingual,
  type WatchStatus,
} from "@/lib/monitor/preview-model";

function changePill(
  change: DerivedPriceChange,
  lang: Lang,
  t: (thai: string) => string,
): { label: string; tone: string } {
  if (change.latestFailed) {
    return { label: t("อ่านราคาไม่สำเร็จ"), tone: "pill-yellow" };
  }
  if (change.delta === null) {
    return { label: t("ราคาคงเดิม"), tone: "pill-gray" };
  }
  if (change.delta < 0) {
    return {
      label: trTemplate(lang, "ลดลง {amount}", { amount: formatThb(Math.abs(change.delta)) }),
      tone: "pill-green",
    };
  }
  if (change.delta > 0) {
    return {
      label: trTemplate(lang, "เพิ่มขึ้น {amount}", { amount: formatThb(change.delta) }),
      tone: "pill-red",
    };
  }
  return { label: t("ราคาคงเดิม"), tone: "pill-gray" };
}

/** Interactive preview demonstrating the owner's lunch-offer price question with fixed fixtures. */
export function PriceMonitorPreview({ data }: { data: MonitorPreviewFixture }) {
  const lang = useLang();
  const t = useT();

  const [savedSearchId, setSavedSearchId] = useState(data.savedSearches[0]?.id ?? "");
  const [selectedMenuId, setSelectedMenuId] = useState(data.menus[0]?.id ?? "");
  const [watchStateByMenu, setWatchStateByMenu] = useState<Record<string, WatchStatus>>(() =>
    Object.fromEntries(data.menus.map((menu) => [menu.id, menu.initialWatchStatus])),
  );
  const [monitorMode, setMonitorMode] = useState<MonitorConnectionMode>("offline");

  const activeSearch =
    data.savedSearches.find((search) => search.id === savedSearchId) ?? data.savedSearches[0];
  const visibleMenus = activeSearch
    ? data.menus.filter((menu) => activeSearch.menuIds.includes(menu.id))
    : data.menus;
  const selectedMenu =
    visibleMenus.find((menu) => menu.id === selectedMenuId) ?? visibleMenus[0] ?? data.menus[0];

  if (!activeSearch || !selectedMenu) return null;

  const selectedWatchStatus: WatchStatus =
    watchStateByMenu[selectedMenu.id] ?? selectedMenu.initialWatchStatus;
  const isPaused = selectedWatchStatus === "paused";
  const selectedChange = derivePriceChange(selectedMenu.observations);
  const selectedBadge = changePill(selectedChange, lang, t);
  const queuedMenu = data.menus.find((menu) => menu.id === data.queuedCheck.menuId);

  function selectSavedSearch(searchId: string) {
    setSavedSearchId(searchId);
    const nextSearch = data.savedSearches.find((entry) => entry.id === searchId);
    if (nextSearch && !nextSearch.menuIds.includes(selectedMenuId) && nextSearch.menuIds[0]) {
      setSelectedMenuId(nextSearch.menuIds[0]);
    }
  }

  function togglePause() {
    setWatchStateByMenu((current) => ({
      ...current,
      [selectedMenu.id]: selectedWatchStatus === "paused" ? "watching" : "paused",
    }));
  }

  return (
    <div className="stack stack-lg">
      <article className="card">
        <div className="card-head">
          <h2>{pickBilingual(data.ownerQuestion, lang)}</h2>
          <span className="pill pill-gray">{t("ข้อมูลตัวอย่าง")}</span>
        </div>
        <p className="notice notice-ok">
          {t("พบ 1 จาก 3 เมนูที่เปลี่ยนราคา: ข้าวกล่องสยามลดลง THB 10 (THB 99 → THB 89)")}
        </p>
        <p className="chart-note chart-note-wrap">
          {t(
            "ข้อมูลตัวอย่าง — ปุ่มใช้สลับสถานะตัวอย่างเท่านั้น ปิดการส่งงานเช็กจริงและการแก้ไข · ราคาที่เปลี่ยนแล้วกลับมาเท่าเดิมระหว่างรอบเช็กอาจไม่ถูกตรวจพบ",
          )}
        </p>
        <div className="cluster" role="group" aria-label={t("คำค้นที่บันทึกไว้")}>
          {data.savedSearches.map((search) => {
            const active = search.id === activeSearch.id;
            return (
              <button
                key={search.id}
                type="button"
                className={active ? "btn btn-primary btn-sm" : "btn btn-ghost btn-sm"}
                aria-pressed={active}
                onClick={() => selectSavedSearch(search.id)}
              >
                {pickBilingual(search.title, lang)}
              </button>
            );
          })}
          <button type="button" className="btn btn-ghost btn-sm" disabled>
            {t("ค้นหาเมนูเพิ่ม")}
          </button>
        </div>
        <p className="chart-note chart-note-wrap">
          {t("คำค้น")}: <code>{pickBilingual(activeSearch.query, lang)}</code> · {t("บันทึกเมื่อ")}{" "}
          {formatBangkokTimestamp(activeSearch.savedAt, lang)}
        </p>
      </article>

      <div className="monitor-layout">
        <div className="card">
          <div className="card-head">
            <h3>{t("เมนูที่ติดตาม")}</h3>
            <span className="chart-note">
              {visibleMenus.length} {t("เมนู")}
            </span>
            <button type="button" className="btn btn-ghost btn-sm" disabled>
              {t("เพิ่มเมนู")}
            </button>
          </div>
          <div className="monitor-menu-list">
            {visibleMenus.map((menu) => {
              const isSelected = menu.id === selectedMenu.id;
              const menuWatch = watchStateByMenu[menu.id] ?? menu.initialWatchStatus;
              const menuPaused = menuWatch === "paused";
              const change = derivePriceChange(menu.observations);
              const badge = changePill(change, lang, t);
              return (
                <button
                  key={menu.id}
                  type="button"
                  className="monitor-menu-btn"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedMenuId(menu.id)}
                >
                  <span className="cluster cluster-between">
                    <strong>{pickBilingual(menu.shopName, lang)}</strong>
                    <span className={`pill ${menuPaused ? "pill-yellow" : "pill-green"}`}>
                      {t(menuPaused ? "หยุดชั่วคราว" : "กำลังติดตาม")}
                    </span>
                  </span>
                  <span>{pickBilingual(menu.menuName, lang)}</span>
                  <span className="cluster cluster-between">
                    {change.latest ? (
                      <strong>{formatThb(change.latest.amount)}</strong>
                    ) : (
                      <span>—</span>
                    )}
                    <span className={`pill ${badge.tone}`}>{badge.label}</span>
                  </span>
                  <span className="chart-note chart-note-wrap">
                    {t("การอ่านราคาล่าสุดที่สำเร็จของเมนูนี้")}:{" "}
                    {formatBangkokTimestamp(menu.lastSuccessfulReadingAt, lang)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="stack">
          <article className="card">
            <div className="card-head">
              <h3>
                {pickBilingual(selectedMenu.shopName, lang)} —{" "}
                {pickBilingual(selectedMenu.menuName, lang)}
              </h3>
              <span className={`pill ${isPaused ? "pill-yellow" : "pill-green"}`}>
                {t(isPaused ? "หยุดชั่วคราว" : "กำลังติดตาม")}
              </span>
            </div>

            <div className="monitor-price-row">
              {selectedChange.comparable &&
              selectedChange.previous &&
              selectedChange.latest &&
              selectedChange.delta !== null &&
              selectedChange.delta !== 0 ? (
                <>
                  <span className="monitor-price-old">
                    {formatThb(selectedChange.previous.amount)}
                  </span>
                  <span aria-hidden="true">→</span>
                  <span className="monitor-price-new">
                    {formatThb(selectedChange.latest.amount)}
                  </span>
                  <span className={`pill ${selectedBadge.tone}`}>{selectedBadge.label}</span>
                </>
              ) : selectedChange.latest ? (
                <>
                  <span className="monitor-price-new">
                    {formatThb(selectedChange.latest.amount)}
                  </span>
                  <span className={`pill ${selectedBadge.tone}`}>{selectedBadge.label}</span>
                </>
              ) : (
                <span className={`pill ${selectedBadge.tone}`}>{selectedBadge.label}</span>
              )}
            </div>

            <div className="stack stack-xs">
              <div className="kv">
                <span>{t("การอ่านราคาล่าสุดที่สำเร็จของเมนูนี้")}</span>
                <strong>
                  {formatBangkokTimestamp(selectedMenu.lastSuccessfulReadingAt, lang)}
                </strong>
              </div>
              <div className="kv">
                <span>{t("การติดต่อล่าสุดของตัวติดตามบนเครื่อง")}</span>
                <span className="cluster cluster-sm">
                  <strong>
                    {formatBangkokTimestamp(data.monitorLastContact[monitorMode], lang)}
                  </strong>
                  <span className={`pill ${monitorMode === "online" ? "pill-green" : "pill-gray"}`}>
                    {t(monitorMode === "online" ? "ออนไลน์" : "ออฟไลน์")}
                  </span>
                </span>
              </div>
              <div className="kv">
                <span>{t("ขนาดที่เปรียบเทียบ")}</span>
                <span>{pickBilingual(selectedMenu.portion, lang)}</span>
              </div>
              <div className="kv">
                <span>{t("ลิงก์ต้นทาง")}</span>
                <code>{selectedMenu.sourceUrl}</code>
              </div>
            </div>

            <div className="action-row">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-pressed={isPaused}
                onClick={togglePause}
              >
                {t(isPaused ? "กลับมาติดตามต่อ" : "หยุดติดตามชั่วคราว")}
              </button>
              <button type="button" className="btn btn-primary btn-sm" disabled>
                {t("เช็กราคาตอนนี้")}
              </button>
            </div>

            {isPaused ? (
              <p className="notice" role="status">
                {t(
                  "หยุดติดตามชั่วคราว (สถานะตัวอย่าง) — จะไม่มีการเช็กใหม่ระหว่างหยุด แต่ยังเปิดดูหลักฐานเดิมได้",
                )}
              </p>
            ) : null}
          </article>

          <article className="card">
            <div className="card-head">
              <h3>{t("ประวัติการอ่านราคาและข้อความต้นทาง")}</h3>
              <span className="chart-note">
                {selectedMenu.observations.length} {t("รอบเช็ก")}
              </span>
            </div>
            <div className="stack stack-sm">
              {selectedMenu.observations.map((obs, index) => {
                const isFirst = index === 0 && selectedMenu.observations.length > 1;
                const isLast = index === selectedMenu.observations.length - 1;
                const priceText =
                  obs.outcome === "read_failed" || obs.amount === null
                    ? t("อ่านราคาไม่สำเร็จ")
                    : formatThb(obs.amount);
                const whenText = formatBangkokTimestamp(obs.observedAt, lang);
                return (
                  <article className="monitor-reading" key={obs.checkId}>
                    <div className="cluster cluster-between">
                      <strong>
                        {isFirst
                          ? `${t("ราคาเริ่มต้น")}: `
                          : isLast
                            ? `${t("ราคาล่าสุด")}: `
                            : ""}
                        {priceText}
                      </strong>
                      <span className="chart-note">{whenText}</span>
                    </div>
                    <details className="compact-disclosure monitor-passage">
                      <summary>
                        {t("เปิดข้อความต้นทาง")} · {whenText} · {priceText}
                      </summary>
                      <blockquote className="monitor-quote">
                        {pickBilingual(obs.quote, lang)}
                      </blockquote>
                      {obs.note ? (
                        <p className="chart-note chart-note-wrap">
                          {pickBilingual(obs.note, lang)}
                        </p>
                      ) : null}
                      <div className="monitor-meta">
                        <span>
                          {t("ลิงก์ต้นทาง")}: <code>{obs.sourceUrl}</code>
                        </span>
                        <span>
                          {t("รหัสหลักฐาน")}: <code>{obs.evidenceId}</code>
                        </span>
                        <span>
                          {t("รหัสรอบเช็ก")}: <code>{obs.checkId}</code>
                        </span>
                        <span>
                          {t("วันที่อ่านข้อมูล")}: {whenText}
                        </span>
                        <span>
                          {t("ขนาดที่เปรียบเทียบ")}: {pickBilingual(obs.portion, lang)}
                        </span>
                      </div>
                    </details>
                  </article>
                );
              })}
            </div>
          </article>

          <article className="card">
            <div className="card-head">
              <h3>{t("สถานะตัวติดตามบนเครื่องและงานรอคิว")}</h3>
              <span className={`pill ${monitorMode === "online" ? "pill-green" : "pill-gray"}`}>
                {t(monitorMode === "online" ? "ออนไลน์" : "ออฟไลน์")}
              </span>
            </div>

            <div className="cluster" role="group" aria-label={t("สลับสถานะตัวอย่างของตัวติดตาม")}>
              <button
                type="button"
                className={
                  monitorMode === "offline" ? "btn btn-primary btn-sm" : "btn btn-ghost btn-sm"
                }
                aria-pressed={monitorMode === "offline"}
                onClick={() => setMonitorMode("offline")}
              >
                {t("เครื่องออฟไลน์ (มีงานรอคิว)")}
              </button>
              <button
                type="button"
                className={
                  monitorMode === "online" ? "btn btn-primary btn-sm" : "btn btn-ghost btn-sm"
                }
                aria-pressed={monitorMode === "online"}
                onClick={() => setMonitorMode("online")}
              >
                {t("เครื่องออนไลน์")}
              </button>
            </div>

            <div className="kv">
              <span>
                {t("การติดต่อล่าสุดของตัวติดตามบนเครื่อง")} ({pickBilingual(data.workerLabel, lang)})
              </span>
              <strong>{formatBangkokTimestamp(data.monitorLastContact[monitorMode], lang)}</strong>
            </div>

            {monitorMode === "offline" ? (
              <div className="monitor-reading">
                <div className="cluster cluster-between">
                  <strong>
                    {t("งานเช็กด้วยตนเองที่รอคิว")} · {data.queuedCheck.jobLabel}
                  </strong>
                  <span className="pill pill-yellow">{t("รอตัวติดตามบนเครื่อง")}</span>
                </div>
                <div className="stack stack-xs">
                  <div className="kv">
                    <span>{t("เมนูเป้าหมาย")}</span>
                    <span>
                      {queuedMenu
                        ? `${pickBilingual(queuedMenu.shopName, lang)} — ${pickBilingual(queuedMenu.menuName, lang)}`
                        : data.queuedCheck.menuId}
                    </span>
                  </div>
                  <div className="kv">
                    <span>{t("เวลาที่เข้าคิว")}</span>
                    <span>{formatBangkokTimestamp(data.queuedCheck.queuedAt, lang)}</span>
                  </div>
                  <div className="kv">
                    <span>{t("ผู้สั่งเช็ก")}</span>
                    <span>{pickBilingual(data.queuedCheck.requestedBy, lang)}</span>
                  </div>
                </div>
                <p className="notice" role="status">
                  {t(
                    "ตัวติดตามบนเครื่องออฟไลน์อยู่ — หลักฐานที่บันทึกไว้ยังเปิดดูได้ และงานเช็กด้วยตนเองนี้จะรอในคิวจนกว่าคอมพิวเตอร์ Windows ของคุณจะกลับมาออนไลน์",
                  )}
                </p>
                <div className="action-row">
                  <button type="button" className="mini-btn danger" disabled>
                    {t("ยกเลิกงาน")}
                  </button>
                </div>
              </div>
            ) : (
              <p className="notice notice-ok" role="status">
                {t(
                  "ตัวติดตามบนเครื่องออนไลน์และพร้อมรับงานเช็กด้วยตนเอง ไม่มีงานค้างในคิว (สถานะออนไลน์ไม่ได้เปลี่ยนเวลาการอ่านราคาล่าสุดของเมนูจนกว่าจะมีรอบเช็กใหม่สำเร็จ)",
                )}
              </p>
            )}
          </article>
        </div>
      </div>
    </div>
  );
}
