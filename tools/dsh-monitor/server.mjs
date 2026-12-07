import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const JOB_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_JOBS = 30;
const MAX_EVENTS = 400;
const CSP = "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'";

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>DSH Flightdeck</title>
<style>
@layer reset, base, components, layout, scoped;

@layer reset {
  *,
  *::before,
  *::after {
    box-sizing: border-box;
  }

  html {
    color-scheme: dark;
  }

  body,
  h1,
  h2,
  p,
  pre,
  dl,
  dd,
  dt,
  ul,
  li {
    margin: 0;
  }

  ul {
    padding: 0;
    list-style: none;
  }

  button {
    border: 0;
    padding: 0;
    background: none;
    color: inherit;
    font: inherit;
  }
}

@layer base {
  :root {
    --void: #070b09;
    --field: #0b100d;
    --panel: #0f1612;
    --panel-raised: #131d17;
    --line: #223128;
    --line-hot: #3b5545;
    --ink: #e6e8df;
    --ink-dim: #a3b1a6;
    --muted: #7e8e83;
    --live: #ff9e57;
    --live-soft: rgba(255, 158, 87, 0.13);
    --signal: #77dfc9;
    --signal-soft: rgba(119, 223, 201, 0.1);
    --amber: #e8bd6d;
    --danger: #ff867d;
    --display: "Bahnschrift", "DIN Alternate", "Aptos Display", "Segoe UI Variable Display", "Segoe UI", sans-serif;
    --sans: "Aptos", "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif;
    --mono: "Cascadia Mono", "Cascadia Code", "SFMono-Regular", Consolas, monospace;
    --radius: 9px;
    --gap: 14px;
    --pad: 18px;
    --z-toast: 30;
  }

  body {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100vh;
    overflow: hidden;
    background:
      linear-gradient(rgba(119, 223, 201, 0.026) 1px, transparent 1px),
      linear-gradient(90deg, rgba(119, 223, 201, 0.026) 1px, transparent 1px),
      radial-gradient(circle at 88% -12%, rgba(255, 158, 87, 0.09), transparent 38%),
      var(--void);
    background-size: 44px 44px, 44px 44px, auto;
    color: var(--ink);
    font-family: var(--sans);
    font-size: 14px;
    line-height: 1.5;
  }

  h1,
  h2 {
    font-family: var(--display);
    font-weight: 600;
  }

  h1 {
    font-size: 20px;
    letter-spacing: 0.06em;
    line-height: 1;
    text-transform: uppercase;
  }

  h2 {
    color: var(--ink-dim);
    font-size: 11px;
    letter-spacing: 0.17em;
    line-height: 1.2;
    text-transform: uppercase;
  }

  button:focus-visible,
  [tabindex]:focus-visible {
    outline: 2px solid var(--signal);
    outline-offset: 3px;
  }

  .mono {
    font-family: var(--mono);
    font-variant-numeric: tabular-nums;
  }

  .hint {
    color: var(--muted);
    font-family: var(--mono);
    font-size: 10px;
    letter-spacing: 0.04em;
  }

  .eyebrow {
    color: var(--muted);
    font-family: var(--mono);
    font-size: 9px;
    letter-spacing: 0.16em;
    text-transform: uppercase;
  }
}

@layer components {
  .section-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }

  .pill {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    border: 1px solid var(--line);
    border-radius: 999px;
    padding: 8px 12px;
    color: var(--muted);
    font-family: var(--mono);
    font-size: 10px;
    letter-spacing: 0.13em;
    white-space: nowrap;
  }

  .pill--live {
    border-color: rgba(255, 158, 87, 0.5);
    background: var(--live-soft);
    color: var(--live);
  }

  .pill-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--muted);
  }

  .pill--live .pill-dot {
    background: var(--live);
    box-shadow: 0 0 0 4px rgba(255, 158, 87, 0.1);
    animation: beacon 1.4s ease-in-out infinite;
  }

  .model-badge {
    display: grid;
    justify-items: center;
    gap: 2px;
    border: 1px solid var(--line-hot);
    border-radius: var(--radius);
    padding: 8px 16px;
    background: rgba(19, 29, 23, 0.76);
    text-align: center;
  }

  .model-badge strong {
    max-width: 44ch;
    overflow-wrap: anywhere;
    color: var(--ink);
    font-family: var(--display);
    font-size: 15px;
    font-weight: 600;
    letter-spacing: 0.02em;
    line-height: 1.15;
  }

  .model-meta {
    color: var(--signal);
    font-family: var(--mono);
    font-size: 9px;
    letter-spacing: 0.06em;
    overflow-wrap: anywhere;
  }

  .brand-mark {
    display: grid;
    place-items: center;
    width: 42px;
    height: 42px;
    border: 1px solid rgba(119, 223, 201, 0.38);
    border-radius: 4px 12px 4px 12px;
    background: var(--signal-soft);
    color: var(--signal);
    font-family: var(--mono);
    font-size: 10px;
    letter-spacing: 0.12em;
  }

  .brand-copy {
    display: grid;
    gap: 4px;
  }

  .brand-copy p {
    color: var(--muted);
    font-family: var(--mono);
    font-size: 9px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }

  .auto-button {
    border: 1px solid var(--line);
    border-radius: 999px;
    padding: 5px 9px;
    color: var(--muted);
    cursor: pointer;
    font-family: var(--mono);
    font-size: 9px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }

  .auto-button:hover {
    border-color: var(--line-hot);
    color: var(--ink);
  }

  .auto-button[aria-pressed="true"] {
    border-color: rgba(119, 223, 201, 0.5);
    background: var(--signal-soft);
    color: var(--signal);
  }

  .job-card {
    display: grid;
    width: 100%;
    gap: 6px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 11px 12px;
    background: rgba(19, 29, 23, 0.56);
    cursor: pointer;
    text-align: left;
    transition: border-color 140ms ease, background 140ms ease;
  }

  .job-card:hover {
    border-color: var(--line-hot);
    background: var(--panel-raised);
  }

  .job-card--active {
    border-color: rgba(119, 223, 201, 0.62);
    background: var(--signal-soft);
  }

  .job-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }

  .job-branch {
    overflow: hidden;
    color: var(--ink);
    font-family: var(--display);
    font-size: 12px;
    letter-spacing: 0.025em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .job-status {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    gap: 5px;
    color: var(--muted);
    font-family: var(--mono);
    font-size: 8px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .job-status--live {
    color: var(--live);
  }

  .status-dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--muted);
  }

  .job-card--live .status-dot {
    background: var(--live);
    animation: beacon 1.4s ease-in-out infinite;
  }

  .job-id,
  .job-meta {
    overflow: hidden;
    color: var(--muted);
    font-family: var(--mono);
    font-size: 9px;
    letter-spacing: 0.015em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .job-meta {
    color: var(--ink-dim);
  }

  .empty-state {
    color: var(--muted);
    font-family: var(--mono);
    font-size: 10px;
    line-height: 1.7;
  }

  .proof-branch {
    color: var(--signal);
    font-family: var(--mono);
    font-size: 9px;
    overflow-wrap: anywhere;
    text-align: right;
  }

  .proof-grid {
    display: grid;
    grid-template-columns: 1.15fr 1.15fr 1fr 1.25fr;
    gap: 8px;
  }

  .proof-cell {
    display: grid;
    min-width: 0;
    gap: 4px;
    border: 1px solid var(--line);
    border-radius: 7px;
    padding: 9px 10px;
    background: rgba(7, 11, 9, 0.33);
  }

  .proof-cell dt {
    color: var(--muted);
    font-family: var(--mono);
    font-size: 8px;
    letter-spacing: 0.14em;
  }

  .proof-cell dd {
    overflow-wrap: anywhere;
    color: var(--ink-dim);
    font-family: var(--mono);
    font-size: 10px;
    line-height: 1.45;
  }

  .proof-pending {
    color: var(--muted);
  }

  .spec-view {
    overflow: auto;
    border: 1px solid var(--line);
    border-radius: 7px;
    padding: 12px 14px;
    background: rgba(7, 11, 9, 0.52);
    color: var(--ink-dim);
    font-family: var(--mono);
    font-size: 11px;
    line-height: 1.7;
    tab-size: 2;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .stream-state {
    flex: 0 0 auto;
    color: var(--muted);
    font-family: var(--mono);
    font-size: 9px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .stream-state--live {
    color: var(--signal);
  }

  .stream-state--warn {
    color: var(--live);
  }

  .thread {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 8px;
    min-height: 0;
    overflow: auto;
    padding-block: 2px;
    scrollbar-color: var(--line-hot) transparent;
  }

  .event {
    display: flex;
    flex-direction: column;
    gap: 7px;
    border: 1px solid var(--line);
    border-radius: 7px;
    padding: 9px 11px;
    background: rgba(19, 29, 23, 0.35);
    animation: event-in 160ms ease-out both;
  }

  .event--thinking {
    background: rgba(11, 16, 13, 0.7);
  }

  .event--tool_call {
    border-color: rgba(119, 223, 201, 0.28);
  }

  .event--tool_result {
    background: rgba(7, 11, 9, 0.54);
  }

  .event--final {
    border-color: rgba(255, 158, 87, 0.45);
    background: rgba(255, 158, 87, 0.04);
  }

  .event--status,
  .event--session {
    border-style: dashed;
    padding-block: 6px;
    background: transparent;
  }

  .event-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  .event-kind {
    color: var(--signal);
    font-family: var(--mono);
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.11em;
    text-transform: uppercase;
  }

  .event--final .event-kind {
    color: var(--live);
  }

  .badge {
    border: 1px solid var(--line);
    border-radius: 999px;
    padding: 2px 7px;
    color: var(--ink-dim);
    font-family: var(--mono);
    font-size: 8px;
    letter-spacing: 0.04em;
    line-height: 1.5;
    text-transform: uppercase;
  }

  .badge--token {
    border-color: rgba(232, 189, 109, 0.32);
    color: var(--amber);
  }

  .badge--ok {
    border-color: rgba(119, 223, 201, 0.32);
    color: var(--signal);
  }

  .badge--warn {
    border-color: rgba(255, 134, 125, 0.32);
    color: var(--danger);
  }

  .event-body {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .event-note {
    color: var(--muted);
    font-family: var(--mono);
    font-size: 9px;
    overflow-wrap: anywhere;
  }

  .event-copy {
    overflow: auto;
    max-height: 260px;
    border: 1px solid rgba(34, 49, 40, 0.72);
    border-radius: 5px;
    padding: 8px 10px;
    background: rgba(0, 0, 0, 0.16);
    color: var(--ink-dim);
    font-family: var(--mono);
    font-size: 11px;
    line-height: 1.62;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .toast {
    position: fixed;
    inset-block-end: 18px;
    inset-inline-start: 50%;
    max-width: min(90vw, 560px);
    border: 1px solid rgba(255, 134, 125, 0.45);
    border-radius: var(--radius);
    padding: 10px 14px;
    background: #1a1210;
    color: var(--danger);
    font-family: var(--mono);
    font-size: 10px;
    box-shadow: 0 14px 40px rgba(0, 0, 0, 0.38);
    transform: translateX(-50%);
    z-index: var(--z-toast);
  }

  .toast[hidden] {
    display: none;
  }
}

@layer layout {
  .topbar {
    display: grid;
    flex: 0 0 auto;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: var(--gap);
    border-block-end: 1px solid var(--line);
    padding: 13px 22px;
    background: rgba(7, 11, 9, 0.82);
    backdrop-filter: blur(8px);
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 11px;
    min-width: 0;
  }

  .topbar-end {
    display: flex;
    align-items: center;
    justify-self: end;
    gap: 12px;
  }

  .clock {
    color: var(--muted);
    font-family: var(--mono);
    font-size: 10px;
    letter-spacing: 0.05em;
    white-space: nowrap;
  }

  .shell {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: var(--gap);
    min-height: 0;
    padding: var(--gap) 22px 22px;
  }

  .proof {
    display: flex;
    flex: 0 0 auto;
    flex-direction: column;
    gap: 9px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 12px 14px;
    background: linear-gradient(100deg, rgba(15, 22, 18, 0.96), rgba(13, 24, 18, 0.8));
  }

  .workspace {
    display: grid;
    flex: 1 1 auto;
    grid-template-columns: minmax(238px, 312px) minmax(0, 1fr);
    gap: var(--gap);
    min-height: 0;
  }

  .jobs-panel,
  .spec-panel,
  .thread-panel {
    display: flex;
    flex-direction: column;
    gap: 11px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: rgba(15, 22, 18, 0.84);
  }

  .jobs-panel {
    min-height: 0;
    padding: 14px;
  }

  .jobs-list {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 7px;
    min-height: 0;
    overflow: auto;
    scrollbar-color: var(--line-hot) transparent;
  }

  .main-stack {
    display: flex;
    flex-direction: column;
    gap: var(--gap);
    min-height: 0;
  }

  .spec-panel {
    flex: 0 1 31%;
    min-height: 156px;
    padding: 14px;
  }

  .spec-view {
    flex: 1 1 auto;
    min-height: 0;
  }

  .thread-panel {
    flex: 1 1 auto;
    min-height: 260px;
    padding: 14px;
  }
}

@layer scoped {
  @keyframes beacon {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.35;
    }
  }

  @keyframes event-in {
    from {
      opacity: 0;
      transform: translateY(3px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  @media (max-width: 980px) {
    body {
      height: auto;
      min-height: 100vh;
      overflow: auto;
    }

    .topbar {
      grid-template-columns: 1fr auto;
      padding: 12px 14px;
    }

    .model-badge {
      grid-column: 1 / -1;
      justify-items: start;
      width: 100%;
      text-align: left;
    }

    .shell {
      padding: var(--gap) 14px 16px;
    }

    .workspace {
      grid-template-columns: 1fr;
    }

    .jobs-panel {
      max-height: 310px;
    }

    .spec-panel {
      max-height: 36vh;
    }

    .thread-panel {
      min-height: 420px;
      max-height: 72vh;
    }

    .proof-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (min-width: 981px) and (max-height: 700px) {
    body {
      height: auto;
      min-height: 100vh;
      overflow: auto;
    }

    .shell {
      min-height: 700px;
    }
  }

  @media (max-width: 620px) {
    .brand-mark {
      display: none;
    }

    .topbar-end {
      gap: 8px;
    }

    .clock {
      display: none;
    }

    .proof-grid {
      grid-template-columns: 1fr;
    }

    .proof .section-head {
      flex-direction: column;
    }

    .proof-branch {
      text-align: left;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .pill--live .pill-dot,
    .job-card--live .status-dot,
    .event {
      animation: none;
    }

    .job-card {
      transition: none;
    }
  }
}
</style>
</head>
<body>
<header class="topbar">
  <div class="brand">
    <span class="brand-mark" aria-hidden="true">DSH</span>
    <div class="brand-copy">
      <h1>Flightdeck</h1>
      <p>worker live monitor</p>
    </div>
  </div>
  <div class="model-badge" aria-label="Pinned model">
    <span class="eyebrow">Pinned model</span>
    <strong id="modelName">reading model</strong>
    <span class="model-meta" id="modelMeta">—</span>
  </div>
  <div class="topbar-end">
    <div class="pill pill--idle" id="livePill" aria-live="polite" aria-atomic="true">
      <span class="pill-dot" aria-hidden="true"></span>
      <span id="liveText">IDLE</span>
    </div>
    <span class="clock" id="clock">--:--:--</span>
  </div>
</header>
<main class="shell">
  <section class="proof" aria-labelledby="proofHeading">
    <div class="section-head">
      <h2 id="proofHeading">Proof rail</h2>
      <span class="proof-branch" id="proofBranch">no job selected</span>
    </div>
    <dl class="proof-grid">
      <div class="proof-cell">
        <dt>Job id</dt>
        <dd id="proofJob">—</dd>
      </div>
      <div class="proof-cell">
        <dt>Session</dt>
        <dd id="proofSession">—</dd>
      </div>
      <div class="proof-cell">
        <dt>Commit SHA</dt>
        <dd id="proofCommit">—</dd>
      </div>
      <div class="proof-cell">
        <dt>Content SHA-256</dt>
        <dd id="proofContent">—</dd>
      </div>
    </dl>
  </section>
  <div class="workspace">
    <aside class="jobs-panel" aria-labelledby="jobsHeading">
      <div class="section-head">
        <div>
          <h2 id="jobsHeading">Recent jobs</h2>
          <p class="hint" id="jobsCount">0 tracked</p>
        </div>
        <button class="auto-button" id="autoButton" type="button" aria-pressed="true">Auto-follow</button>
      </div>
      <ul class="jobs-list" id="jobsList" aria-label="Recent jobs"></ul>
    </aside>
    <div class="main-stack">
      <section class="spec-panel" aria-labelledby="specHeading">
        <div class="section-head">
          <h2 id="specHeading">Prompt / Spec</h2>
          <span class="hint" id="specMeta">—</span>
        </div>
        <pre class="spec-view" id="specView" tabindex="0">Select a job to inspect its exact prompt.</pre>
      </section>
      <section class="thread-panel" aria-labelledby="threadHeading">
        <div class="section-head">
          <div>
            <h2 id="threadHeading">Event thread</h2>
            <p class="hint" id="threadMeta">waiting for stream</p>
          </div>
          <span class="stream-state stream-state--warn" id="streamState">connecting</span>
        </div>
        <div class="thread" id="thread" role="log" aria-live="polite" aria-relevant="additions"></div>
      </section>
    </div>
  </div>
</main>
<div class="toast" id="toast" role="status" aria-live="polite" hidden></div>
<script>
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const els = {
    modelName: $('modelName'),
    modelMeta: $('modelMeta'),
    livePill: $('livePill'),
    liveText: $('liveText'),
    clock: $('clock'),
    proofBranch: $('proofBranch'),
    proofJob: $('proofJob'),
    proofSession: $('proofSession'),
    proofCommit: $('proofCommit'),
    proofContent: $('proofContent'),
    jobsCount: $('jobsCount'),
    jobsList: $('jobsList'),
    autoButton: $('autoButton'),
    specMeta: $('specMeta'),
    specView: $('specView'),
    threadMeta: $('threadMeta'),
    streamState: $('streamState'),
    thread: $('thread'),
    toast: $('toast')
  };

  const state = {
    model: null,
    jobs: [],
    mode: 'auto',
    activeId: null,
    detail: null,
    spec: '',
    events: [],
    totalEvents: 0,
    stream: null,
    loading: false,
    queue: [],
    token: 0
  };

  let toastTimer = null;
  const knownTypes = {
    session: true,
    status: true,
    thinking: true,
    tool_call: true,
    tool_result: true,
    text: true,
    final: true
  };

  function dash(value) {
    return value === null || value === undefined || value === '' ? '—' : String(value);
  }

  function findJob(id) {
    if (!id) return null;
    for (let index = 0; index < state.jobs.length; index += 1) {
      if (state.jobs[index] && state.jobs[index].job_id === id) return state.jobs[index];
    }
    if (state.detail && state.detail.job_id === id) return state.detail;
    return null;
  }

  function compact(value) {
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0) return '0';
    if (number >= 1000000) return (number / 1000000).toFixed(1).replace('.0', '') + 'M';
    if (number >= 1000) return (number / 1000).toFixed(1).replace('.0', '') + 'k';
    return String(Math.round(number));
  }

  function formatDuration(seconds) {
    let value = Number(seconds);
    if (!Number.isFinite(value) || value < 0) value = 0;
    const whole = Math.floor(value);
    const hours = Math.floor(whole / 3600);
    const minutes = Math.floor((whole % 3600) / 60);
    const secs = whole % 60;
    if (hours > 0) return hours + 'h ' + minutes + 'm';
    if (minutes > 0) return minutes + 'm ' + secs + 's';
    return secs + 's';
  }

  function statusLabel(job) {
    if (!job) return 'no job';
    if (job.live) return 'running';
    return job.status || 'unknown';
  }

  function shortId(id) {
    return id ? String(id).slice(0, 8) : '—';
  }

  function updateClock() {
    const now = new Date();
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const seconds = String(now.getSeconds()).padStart(2, '0');
    els.clock.textContent = hours + ':' + minutes + ':' + seconds;
  }

  function setProof(node, value, emptyLabel) {
    const hasValue = value !== null && value !== undefined && value !== '';
    node.textContent = hasValue ? String(value) : (emptyLabel || '—');
    node.classList.toggle('proof-pending', !hasValue);
    node.title = hasValue ? String(value) : '';
  }

  function renderModel() {
    const model = state.model || {};
    const name = model.name || model.model || 'model unknown';
    els.modelName.textContent = name;
    const meta = [];
    if (model.provider) meta.push(model.provider);
    if (model.model) meta.push(model.model);
    els.modelMeta.textContent = meta.length ? meta.join(' / ') : '—';
  }

  function updateLive() {
    const running = state.jobs.some((job) => Boolean(job && job.live));
    els.livePill.classList.toggle('pill--live', running);
    els.livePill.classList.toggle('pill--idle', !running);
    els.liveText.textContent = running ? 'LIVE • RUNNING' : 'IDLE';
  }

  function renderProof(job) {
    if (!job) {
      els.proofBranch.textContent = 'no job selected';
      setProof(els.proofJob, null);
      setProof(els.proofSession, null);
      setProof(els.proofCommit, null);
      setProof(els.proofContent, null);
      return;
    }
    els.proofBranch.textContent = (job.branch || 'detached') + ' / ' + statusLabel(job);
    setProof(els.proofJob, job.job_id);
    setProof(els.proofSession, job.session_id);
    setProof(els.proofCommit, job.commit_sha, 'not committed');
    setProof(els.proofContent, job.content_sha256, 'not recorded');
  }

  function renderSpec(job, spec) {
    const exactSpec = typeof spec === 'string' ? spec : '';
    els.specMeta.textContent = job
      ? (job.branch || 'detached') + ' / ' + shortId(job.job_id)
      : '—';
    els.specView.textContent = exactSpec || 'No prompt recorded for this job.';
  }

  function setStreamState(label, tone) {
    els.streamState.textContent = label;
    els.streamState.className = 'stream-state stream-state--' + tone;
  }

  function showNotice(message) {
    els.toast.textContent = String(message || 'Something went wrong.');
    els.toast.hidden = false;
    if (toastTimer !== null) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 5000);
  }

  function renderJobs() {
    const focused = document.activeElement && document.activeElement.classList.contains('job-card')
      ? document.activeElement
      : null;
    const focusedId = focused ? focused.dataset.jobId : null;
    const previousScroll = els.jobsList.scrollTop;
    els.jobsList.replaceChildren();
    els.jobsCount.textContent = state.jobs.length + ' tracked';
    if (!state.jobs.length) {
      const empty = document.createElement('li');
      empty.className = 'empty-state';
      empty.textContent = 'No jobs yet. Start a dsh task to see prompts, steps, and proofs.';
      els.jobsList.appendChild(empty);
      return;
    }

    state.jobs.forEach((job) => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'job-card' + (job.live ? ' job-card--live' : '');
      button.dataset.jobId = job.job_id;
      if (state.activeId === job.job_id) {
        button.classList.add('job-card--active');
        button.setAttribute('aria-current', 'true');
      }
      button.addEventListener('click', () => {
        pinJob(job.job_id);
      });

      const top = document.createElement('span');
      top.className = 'job-top';
      const branch = document.createElement('span');
      branch.className = 'job-branch';
      branch.textContent = job.branch || 'detached';
      const status = document.createElement('span');
      status.className = 'job-status' + (job.live ? ' job-status--live' : '');
      const dot = document.createElement('span');
      dot.className = 'status-dot';
      dot.setAttribute('aria-hidden', 'true');
      const statusText = document.createElement('span');
      statusText.textContent = statusLabel(job);
      status.append(dot, statusText);
      top.append(branch, status);

      const id = document.createElement('span');
      id.className = 'job-id';
      id.textContent = shortId(job.job_id);
      id.title = job.job_id;

      const meta = document.createElement('span');
      meta.className = 'job-meta';
      const tokenTotal = job.tokens && job.tokens.total;
      meta.textContent = 'step ' + compact(job.steps) + ' / ' + compact(tokenTotal) + ' tok / ' + formatDuration(job.duration_sec);

      button.append(top, id, meta);
      item.appendChild(button);
      els.jobsList.appendChild(item);
    });

    if (focusedId) {
      const replacement = Array.from(els.jobsList.querySelectorAll('.job-card'))
        .find((button) => button.dataset.jobId === focusedId);
      if (replacement) replacement.focus({ preventScroll: true });
    }
    els.jobsList.scrollTop = previousScroll;
  }

  function updateThreadMeta() {
    const job = findJob(state.activeId);
    const events = state.events.length;
    const step = job ? compact(job.steps) : '0';
    const tokens = job && job.tokens ? compact(job.tokens.total) : '0';
    els.threadMeta.textContent = events + ' events / step ' + step + ' / ' + tokens + ' tokens';
  }

  function scrollThread() {
    els.thread.scrollTop = els.thread.scrollHeight;
  }

  function pretty(value) {
    if (value === null || value === undefined) return '—';
    if (typeof value === 'string') return value;
    try {
      return JSON.stringify(value, null, 2);
    } catch (error) {
      return String(value);
    }
  }

  function addBadge(parent, label, tone) {
    if (label === null || label === undefined || label === '') return;
    const badge = document.createElement('span');
    badge.className = 'badge' + (tone ? ' badge--' + tone : '');
    badge.textContent = String(label);
    parent.appendChild(badge);
  }

  function usageTotal(usage) {
    if (!usage || typeof usage !== 'object') return null;
    const value = usage.totalTokens ?? usage.total_tokens ?? usage.total;
    return Number.isFinite(Number(value)) ? Number(value) : null;
  }

  function typeOf(event) {
    const type = String(event.type || 'event').toLowerCase();
    return knownTypes[type] ? type : 'other';
  }

  function appendEventNode(event) {
    if (!event || typeof event !== 'object' || Array.isArray(event)) return;
    const type = typeOf(event);
    const card = document.createElement('article');
    card.className = 'event event--' + type;

    const head = document.createElement('div');
    head.className = 'event-head';
    const kind = document.createElement('span');
    kind.className = 'event-kind';
    if (type === 'status' && typeof event.phase === 'string') {
      kind.textContent = event.phase;
    } else if (type === 'tool_call') {
      kind.textContent = 'tool call';
    } else if (type === 'tool_result') {
      kind.textContent = 'tool result';
    } else if (type === 'other') {
      kind.textContent = 'event';
    } else {
      kind.textContent = type;
    }
    head.appendChild(kind);

    if (Number.isFinite(Number(event.turn))) addBadge(head, 'turn ' + event.turn);
    if (Number.isFinite(Number(event.step))) addBadge(head, 'step ' + event.step);
    if (type === 'tool_call' && event.tool) addBadge(head, String(event.tool));
    if (type === 'tool_result' && event.status) {
      addBadge(head, event.status, event.status === 'completed' ? 'ok' : 'warn');
    }
    const tokens = usageTotal(event.usage);
    if (tokens !== null) addBadge(head, compact(tokens) + ' tokens', 'token');

    const body = document.createElement('div');
    body.className = 'event-body';

    if (type === 'tool_call') {
      if (event.callId) {
        const note = document.createElement('p');
        note.className = 'event-note';
        note.textContent = 'call ' + event.callId;
        body.appendChild(note);
      }
      const input = document.createElement('pre');
      input.className = 'event-copy';
      input.textContent = pretty(event.input);
      body.appendChild(input);
    } else if (type === 'tool_result') {
      if (event.callId) {
        const note = document.createElement('p');
        note.className = 'event-note';
        note.textContent = 'call ' + event.callId;
        body.appendChild(note);
      }
      const result = document.createElement('pre');
      result.className = 'event-copy';
      result.textContent = pretty(event.result);
      body.appendChild(result);
    } else if (type === 'thinking' || type === 'text' || type === 'final') {
      const copy = typeof event.text === 'string' ? event.text : '';
      if (copy) {
        const text = document.createElement('pre');
        text.className = 'event-copy';
        text.textContent = copy;
        body.appendChild(text);
      }
    } else if (type === 'session') {
      const session = event.sessionId || event.session_id;
      if (session) {
        const note = document.createElement('p');
        note.className = 'event-note';
        note.textContent = 'session ' + session;
        body.appendChild(note);
      }
    } else if (type === 'status') {
      const reason = event.reason && typeof event.reason === 'object' ? event.reason.kind : event.reason;
      if (reason) {
        const note = document.createElement('p');
        note.className = 'event-note';
        note.textContent = 'reason ' + reason;
        body.appendChild(note);
      }
    } else {
      const copy = document.createElement('pre');
      copy.className = 'event-copy';
      copy.textContent = pretty(event);
      body.appendChild(copy);
    }

    card.appendChild(head);
    if (body.childNodes.length) card.appendChild(body);
    els.thread.appendChild(card);
  }

  function appendEvent(event) {
    appendEventNode(event);
    state.events.push(event);
    updateThreadMeta();
    scrollThread();
  }

  function renderThread(events) {
    els.thread.replaceChildren();
    state.events = [];
    events.forEach((event) => {
      if (!event || typeof event !== 'object' || Array.isArray(event)) return;
      appendEventNode(event);
      state.events.push(event);
    });
    updateThreadMeta();
    scrollThread();
  }

  function drainQueue(queue, initialEvents) {
    if (!queue.length) return;
    const counts = new Map();
    initialEvents.forEach((event) => {
      let key;
      try {
        key = JSON.stringify(event);
      } catch (error) {
        return;
      }
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    let added = false;
    queue.forEach((event) => {
      let key;
      try {
        key = JSON.stringify(event);
      } catch (error) {
        return;
      }
      const seen = counts.get(key) || 0;
      if (seen > 0) {
        counts.set(key, seen - 1);
        return;
      }
      if (!event || typeof event !== 'object' || Array.isArray(event)) return;
      appendEventNode(event);
      state.events.push(event);
      added = true;
    });
    updateThreadMeta();
    if (added) scrollThread();
  }

  function clearActive() {
    state.activeId = null;
    state.detail = null;
    state.spec = '';
    state.events = [];
    state.totalEvents = 0;
    state.loading = false;
    state.queue = [];
    state.token += 1;
    els.thread.replaceChildren();
    els.threadMeta.textContent = 'waiting for a job';
    renderSpec(null, '');
    renderProof(null);
  }

  async function loadDetail(id) {
    const token = ++state.token;
    state.loading = true;
    state.queue = [];
    try {
      const response = await fetch('/api/jobs/' + encodeURIComponent(id), {
        cache: 'no-store',
        headers: { accept: 'application/json' }
      });
      if (!response.ok) {
        throw new Error(response.status === 404 ? 'This job is no longer available.' : 'Detail request failed (' + response.status + ').');
      }
      const data = await response.json();
      if (token !== state.token || state.activeId !== id) return;
      state.detail = data.job || null;
      state.spec = typeof data.spec === 'string' ? data.spec : '';
      state.totalEvents = Number(data.total_events) || 0;
      const events = Array.isArray(data.events) ? data.events : [];
      renderSpec(state.detail, data.spec);
      renderProof(state.detail || findJob(id));
      renderThread(events);
      const queued = state.queue;
      state.queue = [];
      state.loading = false;
      drainQueue(queued, events);
      renderJobs();
    } catch (error) {
      if (token !== state.token) return;
      state.loading = false;
      state.queue = [];
      els.threadMeta.textContent = 'detail unavailable';
      showNotice(error && error.message ? error.message : 'Could not load the job detail.');
    }
  }

  function selectActive(id, force) {
    if (!id) {
      clearActive();
      return;
    }
    if (!force && state.activeId === id && (state.loading || state.detail)) {
      renderProof(findJob(id));
      return;
    }
    state.activeId = id;
    state.detail = null;
    state.loading = true;
    state.queue = [];
    state.token += 1;
    els.thread.replaceChildren();
    els.threadMeta.textContent = 'loading events';
    els.specMeta.textContent = 'loading';
    els.specView.textContent = 'Loading prompt / spec…';
    renderProof(findJob(id));
    loadDetail(id);
  }

  function pinJob(id) {
    state.mode = 'pinned';
    els.autoButton.setAttribute('aria-pressed', 'false');
    selectActive(id, true);
    openStream(id);
    renderJobs();
  }

  function followAuto() {
    state.mode = 'auto';
    els.autoButton.setAttribute('aria-pressed', 'true');
    openStream(null);
    renderJobs();
  }

  function applySnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') return;
    state.model = snapshot.model || null;
    state.jobs = Array.isArray(snapshot.jobs) ? snapshot.jobs : [];
    renderModel();
    updateLive();

    if (state.mode === 'auto') {
      let target = typeof snapshot.follow_job_id === 'string' ? snapshot.follow_job_id : null;
      if (!target && state.jobs.length) target = state.jobs[0].job_id;
      if (target !== state.activeId) selectActive(target);
    }

    const active = findJob(state.activeId);
    if (active) renderProof(active);
    updateThreadMeta();
    renderJobs();
  }

  function handleLog(event) {
    if (!event || typeof event !== 'object' || Array.isArray(event)) return;
    if (state.loading) {
      state.queue.push(event);
      return;
    }
    if (!state.activeId) return;
    appendEvent(event);
  }

  function parseData(raw) {
    try {
      return JSON.parse(raw);
    } catch (error) {
      return null;
    }
  }

  function openStream(jobId) {
    if (state.stream) {
      state.stream.close();
      state.stream = null;
    }
    state.queue = [];
    const source = new EventSource(jobId ? '/api/stream?job_id=' + encodeURIComponent(jobId) : '/api/stream');
    state.stream = source;
    setStreamState('connecting', 'warn');

    source.addEventListener('open', () => {
      if (state.stream !== source) return;
      setStreamState('stream live', 'live');
    });

    source.addEventListener('snapshot', (message) => {
      if (state.stream !== source) return;
      setStreamState('stream live', 'live');
      const snapshot = parseData(message.data);
      if (snapshot) applySnapshot(snapshot);
    });

    source.addEventListener('log', (message) => {
      if (state.stream !== source) return;
      const event = parseData(message.data);
      if (event) handleLog(event);
    });

    source.addEventListener('error', () => {
      if (state.stream !== source) return;
      setStreamState('reconnecting', 'warn');
    });
  }

  els.autoButton.addEventListener('click', followAuto);

  updateClock();
  setInterval(updateClock, 1000);
  renderModel();
  updateLive();
  renderJobs();

  fetch('/api/jobs', { cache: 'no-store', headers: { accept: 'application/json' } })
    .then((response) => response.ok ? response.json() : null)
    .then((data) => {
      if (!data) return;
      state.model = data.model || null;
      state.jobs = Array.isArray(data.jobs) ? data.jobs : [];
      renderModel();
      updateLive();
      renderJobs();
    })
    .catch(() => {});

  openStream(null);
})();
</script>
</body>
</html>`;

function jobId(value) {
  return typeof value === 'string' && JOB_ID_RE.test(value);
}

function timestamp(value) {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function regularStat(file) {
  try {
    const stat = fs.lstatSync(file);
    return stat.isFile() ? stat : null;
  } catch {
    return null;
  }
}

function readRegularText(file) {
  if (!regularStat(file)) return null;
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

function readRegularJson(file) {
  const stat = regularStat(file);
  if (!stat) return null;
  let value;
  try {
    value = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return { value, stat };
}

function parseYamlScalar(raw) {
  let value = String(raw).trim();
  if (!value) return null;
  if (value.startsWith('"') && value.endsWith('"')) {
    try {
      value = JSON.parse(value);
    } catch {
      value = value.slice(1, -1);
    }
  } else if (value.startsWith("'") && value.endsWith("'")) {
    value = value.slice(1, -1).replaceAll("''", "'");
  } else {
    const comment = value.indexOf(' #');
    if (comment !== -1) value = value.slice(0, comment).trim();
  }
  return value || null;
}

function readModel(yamlFile) {
  const empty = { provider: null, model: null, name: null };
  let source;
  try {
    source = fs.readFileSync(yamlFile, 'utf8');
  } catch {
    return empty;
  }
  const lines = source.split(/\r?\n/);
  let provider = null;
  let model = null;
  for (const line of lines) {
    if (provider === null) {
      const match = /^\s*provider:\s*(.+?)\s*$/.exec(line);
      if (match) provider = parseYamlScalar(match[1]);
    }
    if (model === null) {
      const match = /^\s*model:\s*(.+?)\s*$/.exec(line);
      if (match) model = parseYamlScalar(match[1]);
    }
    if (provider && model) break;
  }

  let name = null;
  if (model) {
    for (let index = 0; index < lines.length && !name; index += 1) {
      const idMatch = /^\s*-\s+id:\s*(.+?)\s*$/.exec(lines[index]);
      if (!idMatch || parseYamlScalar(idMatch[1]) !== model) continue;
      const baseIndent = lines[index].search(/\S/);
      for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
        const line = lines[cursor];
        if (!line.trim() || line.trim().startsWith('#')) continue;
        const indent = line.search(/\S/);
        if (indent <= baseIndent) break;
        const nameMatch = /^\s*name:\s*(.+?)\s*$/.exec(line);
        if (nameMatch) {
          name = parseYamlScalar(nameMatch[1]);
          break;
        }
      }
    }
  }

  return { provider, model, name };
}

function emptyTokens() {
  return { input: 0, output: 0, total: 0, cache_read: 0 };
}

function numericField(object, keys) {
  if (!object || typeof object !== 'object') return null;
  for (const key of keys) {
    const value = object[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  }
  return null;
}

function nextTokens(current, usage) {
  if (!usage || typeof usage !== 'object' || Array.isArray(usage)) return current;
  const input = numericField(usage, ['inputTokens', 'input_tokens', 'input']);
  const output = numericField(usage, ['outputTokens', 'output_tokens', 'output']);
  const total = numericField(usage, ['totalTokens', 'total_tokens', 'total']);
  const cacheRead = numericField(usage, ['cacheReadTokens', 'cache_read_tokens', 'cache_read']);
  if (input === null && output === null && total === null && cacheRead === null) return current;
  const next = {
    input: input === null ? current.input : input,
    output: output === null ? current.output : output,
    total: total === null ? current.total : total,
    cache_read: cacheRead === null ? current.cache_read : cacheRead
  };
  if (total === null && (input !== null || output !== null)) {
    next.total = next.input + next.output;
  }
  return next;
}

function deriveLogSummary(raw) {
  let steps = 0;
  let lastPhase = null;
  let lastTool = null;
  let tokens = emptyTokens();

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let event;
    try {
      event = JSON.parse(trimmed);
    } catch {
      continue;
    }
    if (!event || typeof event !== 'object' || Array.isArray(event)) continue;

    if (Number.isInteger(event.step) && event.step >= 0) {
      steps = Math.max(steps, event.step);
    }
    if (event.type === 'status' && typeof event.phase === 'string') {
      lastPhase = event.phase;
    }
    if (event.type === 'tool_call') {
      const tool = typeof event.tool === 'string' ? event.tool : (typeof event.name === 'string' ? event.name : null);
      if (tool) lastTool = tool;
    }
    tokens = nextTokens(tokens, event.usage);
  }

  return { steps, last_phase: lastPhase, last_tool: lastTool, tokens };
}

function parseLogDetails(file) {
  const raw = readRegularText(file);
  if (raw === null) return { events: [], total_events: 0 };
  const events = [];
  let total = 0;
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let event;
    try {
      event = JSON.parse(trimmed);
    } catch {
      continue;
    }
    if (!event || typeof event !== 'object' || Array.isArray(event)) continue;
    total += 1;
    events.push(event);
    if (events.length > MAX_EVENTS) events.shift();
  }
  return { events, total_events: total };
}

function pidIsAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return Boolean(error && error.code === 'EPERM');
  }
}

function durationSeconds(startedAt, endedAt) {
  const start = timestamp(startedAt);
  if (!start) return 0;
  const end = endedAt ? timestamp(endedAt) : Date.now();
  if (!end) return 0;
  return Math.max(0, Math.round(((end - start) / 1000) * 1000) / 1000);
}

function shaOrNull(value) {
  return typeof value === 'string' && value.trim() ? value : null;
}

function buildJobSummary(job, id, stats) {
  const status = typeof job.status === 'string' ? job.status : 'unknown';
  const pid = Number.isInteger(job.pid) && job.pid > 0 ? job.pid : null;
  const startedAt = typeof job.started_at === 'string' ? job.started_at : null;
  const endedAt = typeof job.ended_at === 'string' ? job.ended_at : null;
  return {
    job_id: id,
    branch: typeof job.branch === 'string' ? job.branch : null,
    status,
    live: status === 'running' && pid !== null && pidIsAlive(pid),
    pid,
    session_id: typeof job.session_id === 'string' ? job.session_id : null,
    started_at: startedAt,
    ended_at: endedAt,
    duration_sec: durationSeconds(startedAt, endedAt),
    exit_code: Number.isInteger(job.exit_code) ? job.exit_code : null,
    commit_sha: shaOrNull(job.commit_sha),
    content_sha256: shaOrNull(job.content_sha256),
    steps: stats.steps,
    last_phase: stats.last_phase,
    last_tool: stats.last_tool,
    tokens: { ...stats.tokens }
  };
}

function readJobCandidates(jobsDir) {
  let entries;
  try {
    entries = fs.readdirSync(jobsDir, { withFileTypes: true });
  } catch {
    return [];
  }

  const candidates = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    const id = entry.name.slice(0, -5).toLowerCase();
    if (!jobId(id)) continue;
    const file = path.join(jobsDir, entry.name);
    const record = readRegularJson(file);
    if (!record) continue;
    candidates.push({ id, job: record.value, stat: record.stat });
  }
  return candidates;
}

export function createMonitorServer({ root, port = 4777, pollMs = 250 } = {}) {
  if (typeof root !== 'string' || !root.trim()) {
    throw new TypeError('createMonitorServer requires a root directory');
  }
  const rootDir = path.resolve(root);
  const jobsDir = path.join(rootDir, '.dsh-worker', 'jobs');
  const logsDir = path.join(rootDir, '.dsh-worker', 'logs');
  const modelFile = path.join(rootDir, 'tools', 'dsh-mcp', 'opencode-go.yml');
  const listenPort = Number(port);
  if (!Number.isInteger(listenPort) || listenPort < 0 || listenPort > 65535) {
    throw new TypeError('port must be an integer between 0 and 65535');
  }
  const pollInterval = Number.isFinite(Number(pollMs)) ? Math.max(25, Math.trunc(Number(pollMs))) : 250;
  const clients = new Set();
  const statsCache = new Map();
  let closePromise = null;

  function logFile(id) {
    return path.join(logsDir, id + '.log');
  }

  function getLogStats(file) {
    const stat = regularStat(file);
    if (!stat) {
      statsCache.delete(file);
      return { stats: { steps: 0, last_phase: null, last_tool: null, tokens: emptyTokens() }, stat: null };
    }
    const key = stat.size + ':' + stat.mtimeMs;
    const cached = statsCache.get(file);
    if (cached && cached.key === key) return { stats: cached.stats, stat };
    let raw;
    try {
      raw = fs.readFileSync(file, 'utf8');
    } catch {
      return { stats: { steps: 0, last_phase: null, last_tool: null, tokens: emptyTokens() }, stat };
    }
    const stats = deriveLogSummary(raw);
    statsCache.set(file, { key, stats });
    return { stats, stat };
  }

  function loadJobsSnapshot() {
    const model = readModel(modelFile);
    const candidates = readJobCandidates(jobsDir);
    candidates.sort((left, right) => {
      const difference = timestamp(right.job.started_at) - timestamp(left.job.started_at);
      return difference !== 0 ? difference : left.id.localeCompare(right.id);
    });
    const selected = candidates.slice(0, MAX_JOBS);
    const jobs = [];
    const signatureJobs = [];

    for (const candidate of selected) {
      const log = getLogStats(logFile(candidate.id));
      const job = buildJobSummary(candidate.job, candidate.id, log.stats);
      jobs.push(job);
      const stableJob = { ...job };
      delete stableJob.duration_sec;
      signatureJobs.push({
        job: stableJob,
        file_size: candidate.stat.size,
        file_mtime: candidate.stat.mtimeMs,
        log_size: log.stat ? log.stat.size : null,
        log_mtime: log.stat ? log.stat.mtimeMs : null
      });
    }

    return {
      model,
      jobs,
      signature: JSON.stringify({ model, jobs: signatureJobs })
    };
  }

  function chooseFollowId(jobs, requestedId) {
    if (requestedId) return requestedId;
    const running = jobs.find((job) => job.live);
    if (running) return running.job_id;
    return jobs.length ? jobs[0].job_id : null;
  }

  function writeSse(res, event, payload) {
    if (res.writableEnded || res.destroyed) return false;
    let data;
    try {
      data = JSON.stringify(payload);
    } catch {
      return false;
    }
    try {
      res.write('event: ' + event + '\ndata: ' + data + '\n\n');
      return true;
    } catch {
      return false;
    }
  }

  function stopClient(client) {
    if (client.closed) return;
    client.closed = true;
    if (client.timer !== null) {
      clearInterval(client.timer);
      client.timer = null;
    }
    for (const watcher of client.watchers) {
      try {
        watcher.close();
      } catch {}
    }
    client.watchers.length = 0;
    clients.delete(client);
    try {
      if (!client.res.writableEnded) client.res.end();
    } catch {}
  }

  function readLogDelta(client) {
    if (!client.followId) return;
    const file = logFile(client.followId);
    const stat = regularStat(file);
    if (!stat) return;
    if (stat.size < client.offset) client.offset = 0;
    if (stat.size <= client.offset) return;

    const length = Math.min(stat.size - client.offset, 4 * 1024 * 1024);
    let fd = null;
    let bytesRead = 0;
    const buffer = Buffer.alloc(length);
    try {
      fd = fs.openSync(file, 'r');
      bytesRead = fs.readSync(fd, buffer, 0, length, client.offset);
    } catch {
      return;
    } finally {
      if (fd !== null) {
        try {
          fs.closeSync(fd);
        } catch {}
      }
    }
    if (bytesRead <= 0) return;

    const lastNewline = buffer.lastIndexOf(0x0a, bytesRead - 1);
    if (lastNewline < 0) return;
    const chunk = buffer.subarray(0, lastNewline + 1);
    client.offset += chunk.length;

    for (const line of chunk.toString('utf8').split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      let event;
      try {
        event = JSON.parse(trimmed);
      } catch {
        continue;
      }
      if (!event || typeof event !== 'object' || Array.isArray(event)) continue;
      if (!writeSse(client.res, 'log', event)) {
        stopClient(client);
        return;
      }
    }
  }

  function pump(client) {
    if (client.closed || client.res.writableEnded) return;
    let snapshot;
    try {
      snapshot = loadJobsSnapshot();
    } catch {
      return;
    }
    const nextFollowId = chooseFollowId(snapshot.jobs, client.requestedId);
    const followStat = nextFollowId ? regularStat(logFile(nextFollowId)) : null;
    const signature = snapshot.signature
      + '|follow:' + (nextFollowId || '')
      + '|' + (followStat ? followStat.size + ':' + followStat.mtimeMs : 'none');
    const followChanged = nextFollowId !== client.followId;
    if (followChanged) {
      client.followId = nextFollowId;
      client.offset = followStat ? followStat.size : 0;
    }

    if (client.lastSignature === null || client.lastSignature !== signature) {
      client.lastSignature = signature;
      if (!writeSse(client.res, 'snapshot', {
        model: snapshot.model,
        jobs: snapshot.jobs,
        follow_job_id: nextFollowId
      })) {
        stopClient(client);
        return;
      }
    }

    if (!followChanged) readLogDelta(client);
  }

  function openStream(req, res, url) {
    const hasRequested = url.searchParams.has('job_id');
    const rawRequested = hasRequested ? url.searchParams.get('job_id') : null;
    if (hasRequested && (!rawRequested || !jobId(rawRequested))) {
      sendJson(res, 400, { error: 'Invalid job id' });
      return;
    }
    const requestedId = hasRequested ? rawRequested.toLowerCase() : null;

    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const client = {
      req,
      res,
      requestedId,
      followId: null,
      offset: 0,
      lastSignature: null,
      timer: null,
      watchers: [],
      closed: false
    };
    clients.add(client);

    const stop = () => stopClient(client);
    req.on('close', stop);
    res.on('close', stop);
    res.on('error', stop);

    for (const directory of [jobsDir, logsDir]) {
      try {
        const watcher = fs.watch(directory, { persistent: false }, () => pump(client));
        watcher.on('error', () => {});
        client.watchers.push(watcher);
      } catch {}
    }

    client.timer = setInterval(() => pump(client), pollInterval);
    if (typeof client.timer.unref === 'function') client.timer.unref();
    pump(client);
  }

  function applySecurityHeaders(res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', CSP);
  }

  function sendJson(res, status, payload, extraHeaders) {
    if (res.writableEnded || res.destroyed) return;
    const body = Buffer.from(JSON.stringify(payload));
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Length', body.length);
    if (extraHeaders) {
      for (const [name, value] of Object.entries(extraHeaders)) res.setHeader(name, value);
    }
    res.end(body);
  }

  function sendHtml(res, html) {
    if (res.writableEnded || res.destroyed) return;
    const body = Buffer.from(html);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Length', body.length);
    res.end(body);
  }

  function serveJob(res, id) {
    const normalized = id.toLowerCase();
    const record = readRegularJson(path.join(jobsDir, normalized + '.json'));
    if (!record) {
      sendJson(res, 404, { error: 'Job not found' });
      return;
    }
    const model = readModel(modelFile);
    const stats = getLogStats(logFile(normalized));
    const job = buildJobSummary(record.value, normalized, stats.stats);
    const details = parseLogDetails(logFile(normalized));
    sendJson(res, 200, {
      model,
      job,
      spec: typeof record.value.spec === 'string' ? record.value.spec : '',
      events: details.events,
      total_events: details.total_events
    });
  }

  function route(req, res) {
    applySecurityHeaders(res);
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'Method not allowed' }, { Allow: 'GET' });
      return;
    }

    let url;
    try {
      url = new URL(req.url || '/', 'http://127.0.0.1');
    } catch {
      sendJson(res, 400, { error: 'Invalid request' });
      return;
    }
    const pathname = url.pathname;

    if (pathname === '/') {
      sendHtml(res, PAGE);
      return;
    }

    if (pathname === '/api/jobs') {
      const snapshot = loadJobsSnapshot();
      sendJson(res, 200, { model: snapshot.model, jobs: snapshot.jobs });
      return;
    }

    if (pathname === '/api/stream') {
      openStream(req, res, url);
      return;
    }

    if (pathname.startsWith('/api/jobs/')) {
      const encoded = pathname.slice('/api/jobs/'.length);
      let id;
      try {
        id = decodeURIComponent(encoded);
      } catch {
        sendJson(res, 400, { error: 'Invalid job id' });
        return;
      }
      if (!jobId(id)) {
        sendJson(res, 400, { error: 'Invalid job id' });
        return;
      }
      serveJob(res, id);
      return;
    }

    sendJson(res, 404, { error: 'Not found' });
  }

  const server = http.createServer((req, res) => {
    try {
      route(req, res);
    } catch {
      if (!res.headersSent) {
        try {
          applySecurityHeaders(res);
          sendJson(res, 500, { error: 'Internal error' });
        } catch {}
      } else {
        try {
          res.end();
        } catch {}
      }
    }
  });

  function close() {
    if (closePromise) return closePromise;
    for (const client of [...clients]) stopClient(client);
    closePromise = new Promise((resolve) => {
      if (!server.listening) {
        resolve();
        return;
      }
      try {
        server.close(() => resolve());
        if (typeof server.closeAllConnections === 'function') {
          server.closeAllConnections();
        }
      } catch {
        resolve();
      }
    });
    return closePromise;
  }

  server.listen(listenPort, '127.0.0.1');
  return { server, close };
}

function argumentPort(argv) {
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--port') return argv[index + 1];
    if (argument.startsWith('--port=')) return argument.slice('--port='.length);
  }
  return undefined;
}

function parsePort(raw, fallback) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 0 && value <= 65535 ? value : fallback;
}

const direct = process.argv[1]
  && path.resolve(fileURLToPath(import.meta.url)).toLowerCase() === path.resolve(process.argv[1]).toLowerCase();

if (direct) {
  const port = parsePort(argumentPort(process.argv.slice(2)) ?? process.env.DSH_MONITOR_PORT, 4777);
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const monitor = createMonitorServer({ root, port });
  monitor.server.once('error', (error) => {
    console.error('dsh monitor failed: ' + error.message);
    process.exitCode = 1;
  });
  monitor.server.once('listening', () => {
    const address = monitor.server.address();
    const actualPort = address && typeof address === 'object' ? address.port : port;
    console.log('dsh monitor listening at http://127.0.0.1:' + actualPort);
  });

  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    monitor.close().finally(() => process.exit(0));
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
