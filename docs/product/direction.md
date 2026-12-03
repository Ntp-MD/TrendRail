# บันทึกทิศทางผลิตภัณฑ์

## คุยต่อเรื่องติดตามคู่แข่งบน Vercel + Supabase

**ทิศทางที่ตกลงแล้ว** — เจ้าของร้านปิดเครื่องได้ งานของ TrendRail ต้องรันและเก็บสถานะบน Vercel + Supabase ตาม [กติกาโครงการ](../../AGENTS.md) เครื่องมือด้านล่างใช้ศึกษาแนวทางได้ เช่น ศึกษาวิธีเทียบราคาจาก ChangeDetection.io โดยไม่ต้องตั้งเซิร์ฟเวอร์เพิ่ม

The Overview pilot is live. Owners can check a named offer on a competitor's public page and see
the price, time, and evidence. An unreadable price preserves the last successful observation.
After a successful manual check, owners can opt that offer into the daily queue. See the
[operating guide](../deploy.md#daily-competitor-price-checks).

An open research question is which offer an owner wants to track first and which decision would
change if its price moves. This is a research prompt for future interviews.

## แหล่งข้อมูล

- DBD Data Warehouse — <https://datawarehouse.dbd.go.th/>
- Biz opportunity — <https://datawarehouse.dbd.go.th/bizopp>
- Business type overview — <https://datawarehouse.dbd.go.th/biztype/overview>
- DataReportal — <https://datareportal.com/>
- ETDA Open Data — <https://opendata.etda.or.th/dataset/>
- Google Ads Transparency (TH) — <https://adstransparency.google.com/?region=TH>

## เครื่องมือที่พิจารณา

### 1. Product Intelligence & Documentation

1. Marketing Skills — 62.9K — ชุด Agent Skills สำหรับ Marketing, Pricing, SEO, CRO, Strategy และ Growth
2. Mermaid — 91.3K — สร้าง Data Flow, Architecture, ERD, Sequence และ Business Workflow Diagram
3. Repomix — 29.4K — รวม Codebase เป็นข้อมูลที่ AI อ่านง่าย เพื่อใช้ Reverse Engineering และ Product Discovery

### 2. Market Research & Competitor Intelligence

4. Firecrawl — 211K — ค้นหาและดึงข้อมูลเว็บไซต์คู่แข่งเพื่อให้ AI วิเคราะห์
5. Browser Use — 122K — ให้ AI Agent ใช้ Browser เพื่อสำรวจเว็บไซต์และเก็บข้อมูล
6. Crawl4AI — 88K — Web Crawling และ Data Extraction ที่ออกแบบสำหรับ AI
7. SearXNG — 39.9K — รวมผลการค้นหาจากหลาย Search Engine สำหรับ Market Research
8. ChangeDetection.io — 36.1K — ติดตามการเปลี่ยนแปลงราคา หน้าเว็บไซต์ ฟีเจอร์ และเนื้อหาของคู่แข่ง

### 3. SEO & Search Visibility

9. Claude SEO — 32.7K — Agent Skill สำหรับ Technical SEO, AEO, GEO, Schema, Local SEO และ Backlinks
10. Google Lighthouse — 31.2K — ตรวจ Performance, Accessibility, SEO และมาตรฐานเว็บไซต์

### 4. Product Analytics & Business Intelligence

11. Apache Superset — 75.7K — สร้าง Business Intelligence Dashboard และวิเคราะห์ข้อมูล
12. Metabase — 50.6K — ให้ Marketing วิเคราะห์ข้อมูลจาก Database โดยไม่ต้องเขียน SQL
13. PostHog — 41.2K — วิเคราะห์พฤติกรรมผู้ใช้, Funnel, Session Replay, Feature Adoption และ A/B Testing
14. Umami — 40.4K — วิเคราะห์ Traffic, Campaign, Conversion และพฤติกรรมผู้ใช้
15. Plausible — 29.9K — Web Analytics ที่เน้นความเป็นส่วนตัวและใช้งานง่าย
16. Matomo — 22.1K — ระบบ Web Analytics ทางเลือกของ Google Analytics
17. GrowthBook — 8.7K — ทำ A/B Testing, Feature Flags และวิเคราะห์ผลการทดลอง

### 5. Customer Research & Marketing Automation

18. Formbricks — 13.3K — สำรวจความต้องการลูกค้า เก็บ Feedback และ Customer Satisfaction
19. Postiz — 42.5K — จัดการและตั้งเวลาเผยแพร่ Social Media Content
20. Activepieces — 25.8K — สร้าง Marketing Automation, AI Workflow และเชื่อม MCP
21. Listmonk — 24.5K — จัดการ Newsletter, Email Campaign และ Mailing List
22. Mautic — 11.1K — Marketing Automation, Customer Segmentation และ Campaign Management

### 6. Sales, CRM & Monetization

23. Twenty — 61.5K — CRM สำหรับจัดการลูกค้า Leads และ Sales Pipeline
24. Chatwoot — 40.7K — Customer Support, Live Chat และรวบรวมข้อมูลปัญหาของลูกค้า
25. Lago — 10.9K — Subscription Billing, Usage Metering และ Revenue Analytics

### 7. Content, Design & Presentation

26. Excalidraw — 136.4K — สร้าง Visual Diagram, Customer Journey และ Business Model
27. Penpot — 62.8K — ออกแบบ UI/UX, Prototype และ Visual Assets
28. Motion Canvas — 20.3K — สร้าง Animation, Product Explainer และ Visual Presentation ด้วย Code

### 8. Marketing Science

29. Google Meridian — 1.6K — Marketing Mix Modeling วิเคราะห์ผลกระทบของช่องทางการตลาดและการจัดสรรงบ
30. Meta Robyn — 1.5K — ใช้ Statistical Modeling และ Machine Learning วิเคราะห์ประสิทธิภาพสื่อและงบการตลาด

https://github.com/mankidev/antialgorithm
https://github.com/coollabsio/coolify

https://github.com/xyc999-ai/go-bot
https://github.com/cubiclesoft/ultimate-web-scraper
https://github.com/mir-ashiq/canvix
https://github.com/msitarzewski/agency-agents

https://github.com/deadinternetstudios/100x-engineer-skill
https://github.com/Shubhamsaboo/awesome-llm-apps
https://github.com/cursor/plugins/tree/main/pstack

## Raily chat

Ask Raily on Overview to analyze business evidence, suggest content angles, or draft a weekly
content plan. The chat uses the confirmed Business Persona and cites available sources from the
Live Brief. Older bookmarks for Content Plan, Content Ideas, and Analysis Workbench open Raily.
