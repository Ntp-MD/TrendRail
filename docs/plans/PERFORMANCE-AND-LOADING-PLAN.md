# Performance and loading — detailed implementation plan

วันที่ตรวจโค้ด: 2026-11-16
สถานะ: **PLAN ONLY — ยังไม่เริ่ม implementation และยังไม่มี runtime benchmark**

แผนนี้แยกจาก [Menu redesign](MENU-REDESIGN-PLAN.md) และอ้างอิงโค้ดใน working tree
ณ วันที่ตรวจ ไม่ได้ยืนยันว่าโค้ดนั้น deploy แล้ว การเปลี่ยนครั้งนี้สร้างเอกสารเท่านั้น
ยังไม่มีการแก้ app, เรียก Supabase, สร้างข้อมูลทดสอบ หรือเปลี่ยน environment/deployment

เอกสารนี้เป็นข้อกำหนดการทำงาน ไม่ใช่ remaining-work register เมื่อได้รับมอบหมายให้ลงมือ
ให้ใช้ `docs/plans/REMAINING-WORK.md` เพียงแห่งเดียวตาม [AGENTS.md](../../AGENTS.md)
และปิดรายการที่เสร็จหรือถูกยกเลิกใน change เดียวกัน

## 1. เป้าหมายและขอบเขต

เป้าหมายคือให้ผู้ใช้เห็นข้อมูลที่ต้องใช้เร็วขึ้น และลด query, payload, CPU และ polling
โดยคงผลลัพธ์ ตัวกรอง pagination สิทธิ์ และ workspace isolation เดิม

ลำดับหลัก: **วัดก่อน → ลดงานที่ไม่จำเป็น → ใช้ผลร่วมกัน → soft navigation →
polling ชุดเดียว → streaming ส่วนรอง → วัดซ้ำ**

### ทำได้ในรอบหลัก

- ใช้ Next.js/React และเครื่องมือทดสอบเดิม ไม่มี dependency เพิ่ม
- ลด full summary ในหน้าที่ต้องการเพียง metadata
- ใช้ request-local memoization และเริ่ม independent reads พร้อมกัน
- ใช้ `next/form` เฉพาะฟอร์มค้นหา/กรองแบบ GET
- ให้สถานะงานทั้งสองจุดใช้ request stream เดียวกันต่อ foreground job
- แยก loading/error boundary ของข้อมูลหลักและข้อมูลรอง
- ประสาน focused Settings กับ Menu plan โดยไม่สร้าง implementation ซ้ำ

### คงพฤติกรรมเดิม

- คง pathname, query contract, server-action module paths และ export/job HTTP response shape
- prod ยัง dynamic; ตรวจ verified identity, membership, role และ workspace scope ตามเดิม
- คง `assertWritable()`, permission checks และ scoping ของทุก mutation
- แยก mockup fixtures, prod data/writes และ live retired ตาม AGENTS.md
- ไม่ใช้ mockup เป็นหลักฐานความเร็วของ prod และไม่เพิ่ม auth bypass เพื่อ benchmark
- ไม่เปลี่ยน collection เป็นอัตโนมัติ ไม่เปลี่ยน worker ownership หรือ source integration
- ไม่เปลี่ยนจำนวน sample, exact counts, metric หรือ date semantics เพื่อให้ตัวเลขเร็วขึ้น
- ไม่แก้ legacy CSS/UI, schema/RLS/storage, API contract, deployment หรือ env ในรอบนี้

Cross-request cache, SQL aggregate/RPC, index และการเปลี่ยน pagination contract
เป็นทางเลือกหลังมีหลักฐานตาม §10 ไม่รวมอยู่ในรอบหลัก

## 2. หลักฐานจากโค้ดปัจจุบัน

ค่าด้านล่างเป็นโครงสร้างการเรียกจาก source ไม่ใช่เวลาที่วัดได้ และจำนวน logical queries
อาจต่างจาก HTTP requests จริงเมื่อ framework deduplicate transport บางส่วน
shared layout ที่ถูกเก็บไว้ระหว่าง client navigation ก็ไม่จำเป็นต้องทำงานซ้ำทั้งหมด

| จุด | สิ่งที่พบ | ผลที่ต้องการ |
|---|---|---|
| Items | `queryItems` แสดงเริ่มต้น 25 แถว แต่รอ `getSummary({days})` เพื่อสร้าง source/keyword options | โหลดตารางตามหน้า และโหลด options ด้วย projection เบา |
| Sources | ใช้ full summary เพียงเพื่อ `bySource` | อ่าน sample metadata โดยไม่ดึง body หรือตัดคำ |
| `getSummary` | exact-count 1 + profiles 1 + sample 1–3 queries; sample สูงสุด 3,000 แถว | เก็บ full analytics เฉพาะ consumer ที่ใช้จริง |
| Overview profiles | อ่านผ่าน `resolveScope`, `listProfiles` และ summary | reuse profiles query หนึ่งชุดต่อ resolved workspace ต่อ RSC render |
| Settings counts | หน้า Settings เรียก `getCounts` ซ้ำกับ layout | reuse batch เดิมภายใน render เดียว |
| Shared shell | `getCounts` มี 4 data queries และ freshness อีก 1; layout รอ identity → counts → freshness | ลด waterfall และไม่ให้ optional metadata ขวางเนื้อหาหลัก |
| Terms | summary ทั้งสอง window คำนวณคำ แล้ว `termTrends` นับซ้ำ | นับความถี่ครั้งเดียวต่อ window เมื่อ profiling ยืนยันว่าคุ้ม |
| Settings/Workspace | โหลดข้อมูลหลายส่วน; member list เรียก Auth Admin เพิ่มหนึ่งครั้งต่อสมาชิก | อ่านเฉพาะ section ที่เปิด และเลื่อนส่วนรองออกจากเส้นทางหลัก |
| Job status | Indicator และ Status ต่าง poll ID เดียวทุก 2.5 วินาทีเมื่อมี `?job=` | หนึ่ง poller ใช้ snapshot ร่วมกัน |
| GET filters | ใช้ native form submission | soft navigation โดยคง URL และ browser history |

จุดที่มีอยู่แล้วและต้อง reuse:

- `getWorkspaceContext = cache(...)` ทำ request-local reuse อยู่แล้ว
- `supabaseAdmin()` reuse client instance อยู่แล้ว แต่ไม่ได้ cache query results
- Items มี server pagination และ list projection ที่ไม่รวม body
- Chart/ItemRows หลักเป็น Server Components; มี skeleton ใน `(shell)/loading.tsx` แล้ว
- สมาชิกแต่ละคนถูก lookup email พร้อมกันหลังอ่าน member rows ไม่ใช่ serial loop
- Proxy duration log วัดเฉพาะ Proxy ไม่รวม downstream page render

## 3. P0 — วัด baseline ให้แยกสาเหตุได้

### 3.1 แยกหลักฐานสามประเภท

| ประเภท | พิสูจน์ได้ | พิสูจน์ไม่ได้ |
|---|---|---|
| Node/Python fixtures | output, query shape/count, permissions, timer/router behavior | เวลา prod render หรือ Supabase จริง |
| Local production build + controlled server transport | rendering/streaming order และ navigation ภายใต้ delay ที่กำหนด | latency ของ Auth/PostgREST จริง |
| Manual read-only measurement ของ environment ที่เลือก | เวลา Auth/DB/network จริงของชุดข้อมูลนั้น | deterministic regression หรือผลกับทุกขนาดข้อมูล |

ปัจจุบันยังไม่มี production-render fixture benchmark runner สำเร็จรูปใน repo
อย่าอ้างคำสั่งหรือผลของ harness ที่ยังไม่สร้าง ใช้ module fixtures สำหรับ structural gates ก่อน
หากจำเป็นต้องเพิ่ม runtime harness ให้ใช้ server-side fixture transport ที่แยกชัดเจน
ไม่เพิ่ม auth bypass หรือ benchmark endpoint ใน app

Browser interception อย่างเดียวไม่ mock request จาก Next server ไป Supabase
และ browser throttling ไม่ได้เพิ่ม latency ให้ server-to-Supabase โดยอัตโนมัติ

### 3.2 Environment และวิธีเก็บ

ใช้ production build สำหรับวัด ไม่ใช้เวลา `next dev` เป็น production baseline:

```powershell
npm run build:web
npm run start -w apps/web -- --hostname 127.0.0.1 --port 3000
```

คำสั่งนี้ไม่ทำให้ข้อมูลเป็น fixture โดยอัตโนมัติ ต้องตรวจ environment และ data target ก่อนรัน
การทดสอบทั้งหมดต้องใช้ mock/local adapter; การวัด real Supabase แยกเป็น operator read-only
และอยู่นอก automated test suite ห้ามเปิด worker หรือ enqueue งานเพื่อสร้าง benchmark โดยปริยาย

บันทึก commit/working-tree fingerprint, Node/browser version, build mode, เครื่อง/region,
viewport, dataset, workspace/role, filter URL, network/CPU setting และ session state
ใช้ข้อมูลชุดเดิมก่อน–หลัง; ถ้าข้อมูลเปลี่ยนระหว่าง batch ให้ระบุหรือทำ comparison ใหม่

แยก scenario:

- เปิดหน้าใหม่, warm reload, client navigation, เปลี่ยน filter/page/size และ workspace switch
- browser-cold กับ server-process-cold แยกกัน; ล้าง browser cache ไม่เท่ากับ Vercel cold start
- fixture ขนาด 0, 25, 1,000, 3,000 และมากกว่า 3,000 แถว พร้อม body size คงที่
- workspace สมาชิกน้อย/มาก; viewer/editor/owner และ custom role ที่มีสิทธิ์จำกัด
- active job, queued job, ไม่มี job, worker heartbeat เก่า และ network/auth failure

ต่อ scenario ที่ใช้เปรียบเทียบ ให้ทิ้ง warmup 3 ครั้งแล้วเก็บ warm samples อย่างน้อย 30 ครั้ง
รายงาน raw samples, p50 และ p75; p95 จากชุดเล็กต้องระบุว่า exploratory
ถ้าจะใช้ p95 เป็น gate จริงให้เก็บประมาณ 100 samples ใน environment ที่เหมาะสม
cold-start samples จำนวนน้อยให้แสดงแยก ไม่เอามาปนกับ warm distribution
ไม่ยิงจำนวนนี้ไป deployment จริงโดยอัตโนมัติ

### 3.3 Metrics

| Metric | วิธีเก็บ / ข้อจำกัด |
|---|---|
| Initial TTFB | browser request start → first byte; แยก cold/warm |
| Authorized shell / primary content | navigation start → shell และตาราง/section ที่ใช้ได้จริง |
| Filter feedback / completion | submit → pending feedback → ผลลัพธ์ใหม่; ไม่รอ network idle เพราะมี polling |
| Server stages | verified user, workspace context, counts, sample/list, term extraction, admin/email reads |
| Work volume | logical calls, HTTP calls เมื่อ trace ได้, row count, selected columns, term passes |
| Payload | browser document/RSC transferred bytes; server response bytes หรือ estimated JSON bytes แยกป้ายให้ชัด |
| Polling | requests ต่อ foreground tab/minute, overlap, hidden-tab requests, terminal router operations |
| Rendering quality | console/error requests, layout shift, focus และ history correctness |

ใช้ timer/log มาตรฐาน เก็บเฉพาะ stage, duration, counts และ correlation ID ที่เข้าถึงได้
ไม่ log service keys, cookies, tokens, email, query content หรือ body
อย่าถือว่า Proxy request ID เข้าถึงได้ทุก Server Component โดยอัตโนมัติ
`Server-Timing` ใช้เฉพาะ response ที่ตั้ง header ได้ก่อนส่งจริง; อย่าเพิ่ม response-body contract

ผล baseline ตอนเขียนแผน: **ยังไม่ได้วัด**
กำหนด latency budget หลังรู้ baseline และ variance; แผนนี้ไม่รับรองเปอร์เซ็นต์ความเร็วล่วงหน้า

## 4. P1 — ลด data work และ reuse ต่อ request

### 4.1 P1a: request-local identity/profiles/counts และ concurrency

ไฟล์หลัก: `lib/auth/`, `lib/workspaces/context.ts`, `lib/data/live.ts`,
`lib/data/counts.ts`, `app/live/(shell)/layout.tsx`, Overview และ Settings

1. ให้ layout/context/Settings ใช้ verified-user helper ร่วมกันต่อ RSC render
   โดยยังเรียก `auth.getUser()` จริงและคง error/fail-closed behavior
2. คง `getWorkspaceContext` เดิม; ไม่สร้าง membership cache อีกระบบ
3. ให้ `listProfiles` และ summary ใช้ internal profiles reader ที่ request-cache
   ด้วย resolved `workspaceId` แบบ primitive พร้อมรักษา variant behavior
4. Overview reuse `scope.profiles` ใน FetchStrip แทน explicit profile read ซ้ำ
5. ให้ `getCounts` reuse ต่อ render; Settings ไม่สร้าง batch 4 queries ซ้ำ
6. หลังผ่าน context/gate ให้เริ่ม independent counts/freshness และข้อมูลส่วนอื่นพร้อมกัน
   คง fallback ของ optional read แต่ละตัว; auth/workspace failure ห้ามถูกแปลงเป็นข้อมูล unscoped

ข้อควรระวัง:

- summary รองรับ trusted explicit workspace สำหรับ public share; ห้ามแทน profiles query
  ด้วย `listProfiles()` ที่ใช้ cookie workspace โดยไม่ส่ง resolved scope
- `cache(fn)` ประกาศร่วมกันระดับ module ไม่สร้างใหม่ทุกครั้ง
- object literal คนละตัวอาจไม่ share cache key; normalize primitive arguments ให้แน่นอน
- React request cache ไม่ใช่ cache ของ Proxy, Route Handler, worker หรือ request ถัดไป
- คง cookie-bound auth client แยกต่อ request; ห้ามเก็บ user/session ใน module-global singleton
- ทุก mutation ตรวจสิทธิ์ของ action นั้น; authorization ก่อนหน้า/prefetch ไม่ใช่หลักฐานถาวร
  และ `revalidatePath` ไม่ล้าง promise/context ที่ถืออยู่ใน memory แล้ว

Structural gates:

| จุด | ก่อนจาก source | เป้าหมายหลัง P1a |
|---|---|---|
| Overview profiles | 3 logical reads | 1 ต่อ resolved workspace/RSC render |
| Terms comparison profiles | 3 logical reads รวม scope | 1 ต่อ resolved workspace/RSC render |
| Settings counts รวม layout | 2 batches × 4 queries | 1 batch × 4 queries |
| Shell counts + freshness | 5 data queries | ยัง 5; เริ่มพร้อมกันและแยก optional loading |
| Proxy/auth/member gate | แยกจาก page | คง security boundary เดิม |

### 4.2 P1b: sample metadata สำหรับ Items / Sources / Settings

เสนอ helper ภายใน เช่น `getSampleMetadata` ใน `lib/data/live.ts`
ชื่อนี้เป็นข้อเสนอ ยังไม่มี implementation

- เลือกเฉพาะ `keyword,source`; ไม่ดึง title/body/metric/score/views มาเป็น payload
- คง active-state filters, workspace และ `created_at` day bounds
- คง order `score DESC, id ASC` แม้ไม่ได้ return สอง column นี้
- คง page size 1,000, เพดาน 3,000 และ early-stop เดิม
- คืน unique keywords, sampled `bySource`, `sampleSize` และข้อมูล limit ที่ตรวจได้
- ไม่อ่าน exact total/profiles และไม่คำนวณ terms/metrics

หากตัด exact count ออก helper จะไม่รู้แน่ว่า sample 3,000 แถวคือข้อมูลทั้งหมดหรือมีมากกว่า
ให้ใช้ชื่อ `limitReached`/ข้อความ “จากสูงสุด 3,000 รายการ” ที่ตรงกับหลักฐาน
ห้ามสร้าง `sampled:false` หรืออ้างว่าเป็น exact aggregate โดยเดา

Caller contract ที่ต้องรักษา:

| Caller | Scope ของ metadata |
|---|---|
| Items | workspace + `days` เท่านั้น ตาม `getSummary({days})` ปัจจุบัน; ไม่ตาม q/keyword/profile/source/published-from/to ของตาราง |
| Items options | union metadata keywords + `scope.profiles` keywords + selected keyword แล้ว sort ตามเดิม |
| Sources | all-time workspace sample สำหรับ `bySource` |
| Settings compatibility fallback | profiles จาก shared reader + all-time sample metadata; คง data counts reader แยก |

อย่าใช้เฉพาะ 25 แถวที่มองเห็นสร้าง options เพราะจะทำให้ตัวเลือกหายเมื่อเปลี่ยนหน้า
และอย่ารวม summary `days → created_at` กับ table `from/to → published` เป็น filter เดียว

| งาน metadata | ก่อน | เป้าหมาย |
|---|---:|---:|
| Items/Sources queries | 3–5 | 1–3 |
| Settings summary replacement | 3–5 | 2–4 รวม profiles; counts dedupe คิดแยก |
| Selected sample fields | 7 | 2 |
| Metadata rows ที่มี title/body | สูงสุด 3,000 | 0 |
| Metadata term-extraction passes | 1 | 0 |

เป้าหมายนี้ลด column/งานคำนวณ ไม่ได้ลดจำนวน sample หรือรับรอง latency gain

### 4.3 P1c: term frequencies ครั้งเดียวต่อ window

ทำหลัง P0 เห็น CPU cost ชัด หรือรวมเป็น change เล็กที่พิสูจน์ output parity ได้

- แยก pure frequency-count และ comparison โดย reuse counts ต่อ window
- ทางเลือกเล็ก: เพิ่ม `termTrendsFromCounts`, คง `termTrends(items,...)` เป็น wrapper
  และให้ Terms ขอ top-500 counts ผ่าน internal summary option ที่ default ยัง top-12
- คง Thai Segmenter, stopwords, normalization, equal-count ordering และ previous top-500 behavior
- คง Terms display limit 200; new เมื่อ previous=0 และ rising ที่ current ≥1.5× previous
- คงสอง time windows, exact total และ sample 3,000 ต่อ window; ไม่ส่ง body เพิ่มไป browser

สำหรับสอง window เต็ม เป้าหมายลด item tokenization visits จาก 12,000 เป็น 6,000
โดยไม่เพิ่ม data queries ถ้า P0 ไม่พบ cost มีนัยสำคัญ ให้บันทึกการ defer แทนขยาย scope

## 5. P2 — Soft GET navigation และ pending feedback

ไฟล์หลัก: Items, Terms, `components/live/context-bar.tsx` และ loading/pending UI ที่เกี่ยวข้อง

- ใช้ `Form` จาก `next/form` สำหรับ string action ของฟอร์มกรองแบบ GET
  โดยคงชื่อ query, defaults, reset behavior และ URL encoding เดิม
- ไม่ส่ง unsupported method props ของ native form ตามไปโดยอัตโนมัติ
- ไม่เปลี่ยน mutation/file-import/server-action forms เป็น string-action GET
- คง Link pagination/sort และ browser reload/Back/Forward ให้ได้ filter state เดิม
- เลือก pending mechanism ที่ตรวจแล้วกับ Next รุ่นที่ติดตั้ง
  อย่าสมมติว่า `useFormStatus` ครอบคลุม string-action GET navigation โดยไม่ทดสอบ
- แสดง pending ที่ results/filter area ทันที; คง previous table ระหว่าง update เมื่อเหมาะสม
  พร้อม `aria-busy` โดยไม่บอกว่าแถวเก่าเป็นผลลัพธ์ของ filter ใหม่
- initial navigation ใช้ table/filter skeleton; คง keyboard focus/scroll ที่เหมาะสม
  และมี completion/error feedback ที่เข้าถึงได้

Acceptance: หลัง hydration การ submit filter เป็น client navigation ไม่ใช่ document reload;
ไม่มี JavaScript ยังทำ GET ได้; submission ซ้ำไม่สร้างงานซ้อนโดยไม่จำเป็น
ผลลัพธ์ pagination/export URLs และ query scope ต้องตรงกับก่อนเปลี่ยน

## 6. P3 — Shared foreground-job polling

เสนอ `components/live/job-progress-provider.tsx` ใต้ verified prod shell
ให้ JobIndicator และ JobStatus อ่าน snapshot เดียวกัน ไม่เพิ่ม dependency หรือ endpoint

ใช้ foreground job เดียวต่อ provider ตาม UI ปัจจุบัน: valid `?job=` ที่ไม่ได้ถูกพักไว้มี priority ก่อน
มิฉะนั้นค้นจาก `/api/jobs/active` หลัง URL cleanup ของงานที่หายเสร็จ
ไม่สร้าง multi-job subscription system ในรอบนี้
ตาราง history ไม่เริ่ม polling แยกทุก row

Provider มี key จาก account + workspace + variant ที่ตรวจแล้ว
เมื่อเปลี่ยน key ให้ abort request, ล้าง timer/snapshot/terminal guard และตัด response รุ่นเก่า
consumer ห้ามนำ snapshot ของ ID เก่ามาแสดงแทน ID ใหม่

### 6.1 State machine และ proposed defaults

ค่าเหล่านี้เป็นข้อเสนอเชิงเทคนิคให้ตรวจด้วย baseline ไม่ใช่ผลที่วัดแล้ว

| State | Request / interval / transition |
|---|---|
| Initial / visible resume | fetch ทันทีหนึ่งครั้งเมื่อ visible/online, auth-blocked=false และไม่มี pending missing-job cleanup |
| Idle discovery | `/api/jobs/active`; ไม่พบงาน → 30 วินาที |
| Queued | poll `/api/jobs/[id]` ทุก 10 วินาที |
| Running | poll ID เดิมทุก 2.5 วินาที |
| Queued + stale heartbeat | 15 วินาที; แสดง hint เดิม ไม่สรุปว่า worker ที่ต้องใช้ตาย |
| Transient error | backoff 5, 10, 20, 40, สูงสุด 60 วินาที; reset หลัง valid response |
| Terminal done/error/cancelled | หยุด ID นี้; completion หนึ่งครั้ง; กลับไปค้นงานถัดไป |
| Missing job | 404 หรือ valid 2xx JSON ที่มี `job:null` → พัก ID, cleanup matching URL ครั้งเดียว แล้วกลับ discovery ตามกติกาด้านล่าง |
| Auth blocked | 401/403 หรือยืนยันว่า redirect/HTML เป็นหน้า login → latch หยุด provider จน verified context ใหม่หรือ intentional Retry |
| Hidden / offline | ล้าง timer และ abort; resume ต้องตรวจ auth-blocked/missing-job state เดิมก่อน |
| Unmount / workspace change | abort, discard และไม่ retry การ abort จาก cleanup |

ใช้ request deadline เสนอ 15 วินาที มี request ต่อ foreground ID ได้ไม่เกินหนึ่งที่กำลังรอ
พัก discovery ขณะติดตาม foreground job และกลับค้นทันทีเมื่องานจบ/ไม่พร้อมให้ดู
manual Retry reset backoff; throttle เคารพ `Retry-After` ที่ถูกต้อง; malformed JSON ใช้ error path
Retry ใน §6 หมายถึงลองอ่านสถานะ/สิทธิ์ใหม่ด้วย GET เท่านั้น ไม่ใช่ enqueue, requeue หรือ
restart งาน; manual job retry ยังอยู่นอก scope ตาม Menu plan

ลำดับ gate คือ disposed/context generation → auth-blocked → visibility/online →
missing-job cleanup → poll timer การเปลี่ยน visibility, network หรือ job query ไม่ล้าง
auth-blocked latch ส่วน HTML ที่ไม่ยืนยันว่าเป็นหน้า login ให้ใช้ transient-error path

เมื่อ job หาย ให้ mark unavailable และพัก ID นั้นก่อน scheduling หรือเปลี่ยน URL:

- ถ้า current `job` ยังตรงกับ ID ที่หาย ให้ลบเฉพาะ `job` โดยรักษา pathname,
  query อื่นและ hash ด้วย `router.replace(cleanURL, {scroll:false})` ครั้งเดียว
  สำหรับ missing-job cleanup ไม่ต้องตามด้วย refresh เพราะไม่มีผลสำเร็จของงานให้ยืนยัน
- ระหว่างรอ cleanup commit ห้ามเลือก URL ID เดิมซ้ำหรือเริ่ม foreground ตัวอื่น
  Status consumer ที่ยังถือ ID เก่าต้องแสดง unavailable ไม่ใช่ snapshot ของงานใหม่
- เมื่อ URL cleanup commit แล้วจึงกลับ discovery; ถ้า current URL เลือก ID อื่นไปแล้ว
  ห้ามแก้ URL/ล้าง ID ใหม่นั้นจาก response เก่า
- discovery ที่คืน terminal/unavailable ID ที่ถูกพักต้องรอ idle interval ตามปกติ
  ห้ามวน discovery → ID → unavailable แบบ immediate; ID เดิมลองใหม่ได้เมื่อผู้ใช้
  เลือก job query ใหม่, กด Retry อย่างตั้งใจ หรือมี verified provider context ใหม่
- `/active` ที่ไม่มีงานไม่ใช่ missing foreground job และไม่ trigger URL cleanup

Auth-blocked หยุดทั้ง discovery และ foreground polling พร้อม abort request ที่เหลือ
hidden → visible, offline → online และการเปลี่ยน filters/job ID ต้องยังไม่ส่ง request ใหม่
กลับทำงานได้หลัง sign in แล้ว verified shell/context ถูกสร้างใหม่ หรือ explicit Retry
ที่ visible/online ซึ่ง probe ได้หนึ่ง request; ถ้ายังถูกปฏิเสธให้คง latch และไม่ auto-retry
valid response จึงปลด latch และกลับสู่ timer ปกติ โดยยังตรวจ workspace ทุก request

ตรวจ visibility/online/provider generation เมื่อ timer ทำงานและเมื่อ response กลับ
heartbeat `worker_status` ใช้ร่วมกันระหว่าง Node/Python จึงไม่ยืนยันว่า connector ที่ต้องใช้พร้อม
ห้ามเปลี่ยนสถานะ job เป็น failed/cancelled จาก heartbeat หรือเวลาที่รอ

`/active` ที่คืน `job:null` อาจแยก empty queue จาก error ที่ helper กลืนไว้ไม่ได้
รักษา endpoint contract และบันทึกข้อจำกัดนี้ แทนสร้างความหมายใหม่ให้ response

### 6.2 URL synchronization และ completion

- validate ID เป็น positive safe integer ก่อนส่ง request
- รับ `?job` ที่เพิ่ม/เปลี่ยนระหว่าง shared layout ยังอยู่ ไม่ใช้ state initializer เพียงครั้งแรก
- เมื่อ ID เปลี่ยน ให้ abort/ยกเลิก foreground เดิม และเริ่มตัวใหม่; stale response ไม่มีผล
- terminal guard ต่อ provider/job ป้องกัน toast/router operation ซ้ำจากสอง consumer หรือ late response
- first response ที่ terminal อยู่แล้ว cleanup URL ได้ครั้งเดียว ไม่เกิด toast/refresh loop
- ตอนจบให้อ่าน route/query/hash ล่าสุด ไม่ใช้ค่าที่ capture ตอนเริ่ม polling
- ตั้ง terminal guard ก่อน URL update หรือ refresh เพื่อให้ effect/consumer อีกตัวไม่ทำซ้ำ
- ถ้า current `job` ตรงกับงานที่จบ ให้ clone URL แล้วลบเฉพาะ `job`
  เก็บ pathname, filter, page, size, section และ hash ด้วย public Native History API ของ Next:
  `window.history.replaceState(null, "", cleanSameOriginRelativeURL)`
  นี่เป็น URL cleanup ไม่ใช่ data refresh; ไม่ใช้ `router.replace()` เพิ่มอีก navigation
- เมื่อ Next รับ cleaned URL แล้ว เรียก `router.refresh()` ครั้งเดียวเพื่อโหลดทั้ง page
  และ shared-layout data ใหม่ ถ้าไม่มี matching `job` ให้ข้าม cleanup แล้ว refresh ครั้งเดียว
  coalesce completion ซ้ำเป็น server-data refresh เดียว
- ตาราง/section, sidebar counts และ freshness timestamp ต้องอัปเดตจากผลอ่านใหม่ครบ
  shared layout ถูกเก็บไว้ระหว่าง soft navigation จึงไม่ถือว่า replace query เพียงอย่างเดียวพอ
  ค่าอาจเหมือนเดิมใน no-op/refresh-only job; ต้องตรงกับข้อมูลล่าสุด ไม่บังคับให้ counts
  หรือ timestamp เปลี่ยนเมื่อไม่มี item ใหม่
- ต้องทดสอบ Native History → refresh ordering ใน App Router รุ่นที่ติดตั้ง:
  `useSearchParams` ต้องเห็น URL ใหม่และ refresh ใช้ URL นั้น, ไม่เพิ่ม history entry,
  ไม่ย้าย scroll และไม่มี RSC navigation ซ้ำ; ไม่อาศัย private router state/API
- ห้ามลบ job ใหม่หรือพาผู้ใช้กลับ route/filter ที่เลิกดูแล้ว
- cancel ยังใช้ gated collect-only action เดิม; request ยกเลิกสำเร็จยังไม่เท่ากับ terminal cancelled

### 6.3 Request-volume gates

นับ nominal steady-state ไม่รวม immediate bootstrap, retries, request latency และ tab อื่น

| Scenario | ก่อนจาก intervals | เป้าหมาย |
|---|---|---|
| มี `?job=id` และ job กำลัง running | Indicator + Status ≈48/minute | รวม ≈24/minute; ไม่มี duplicate stream |
| พบ running job จาก discovery | ≈24 job + 5 discovery/minute | ≈24 job/minute; discovery พัก |
| ไม่มีงาน | ≈5 discovery/minute | ≈2/minute ด้วย proposed idle interval |
| Hidden/offline | ยังมี timer polls | ไม่มี request ใหม่หลัง pause; resume หนึ่งครั้งไม่ burst |
| Missing foreground job | URL เดิมอาจถูกเลือกซ้ำ | cleanup navigation ไม่เกินหนึ่งครั้งต่อ URL selection; ID ที่พักไม่เกิด immediate loop |
| Auth blocked | visibility/network อาจกระตุ้น resume | ไม่มี automatic requests จน reauthentication/context ใหม่ หรือ intentional Retry probe |
| Terminal | หลาย consumer อาจตอบสนอง | completion/toast และ server-data refresh อย่างละไม่เกินหนึ่งครั้ง; native URL cleanup ไม่ fetch ซ้ำ |

การ polling ช้าลงของ idle/queued มี freshness trade-off ให้ตรวจ UX จริง
งานที่เริ่มจาก action และมี valid job ID ต้องเริ่มติดตามทันที ไม่รอ idle timer

## 7. P4 — Streaming และโหลดเฉพาะส่วนที่ใช้

ภาพรวมที่ต้องการ:

```mermaid
flowchart TD
  A["Verified session + workspace + permissions"] --> B["Authorized shell / navigation"]
  B --> C["Primary table or selected section"]
  B --> D["Optional counts / freshness"]
  B --> E["Secondary analytics / management"]
```

- gate ต้องเสร็จก่อนส่ง protected HTML, serialized RSC props หรือ workspace metadata
- เริ่ม independent reads พร้อมกันหลัง context; ไม่ await ข้อมูลรองไว้ก่อน boundary ทั้งหน้า
- วาง Suspense ใกล้ component ที่อ่านข้อมูลช้า พร้อม fallback ที่มีขนาดใกล้ content จริง
- `(shell)/loading.tsx` อยู่ใต้ layout จึงไม่แก้การ await ใน layout ด้วยตัวเอง
- แยก error/fallback ของ optional counts/freshness; navigation และ primary results ยังใช้ได้
- auth/missing workspace ไม่ใช่ optional failure ห้ามแสดง unscoped/เก่าจาก workspace อื่น
- Suspense/result identity ต้องตอบสนองทุก query ที่เปลี่ยนผล; client form controls ต้อง sync
  กับ URL ตอน Back/Forward ไม่ค้างที่ `defaultValue` เก่า
- ไม่ใช้ page-wide spinner หรือ CSS ซ่อนข้อมูลที่ยังไม่มีสิทธิ์
- ไม่ stream body/metadata ที่ไม่ได้ใช้ไป client เพียงเพื่อให้ boundary render ง่าย

### ประสาน Menu plan

Menu P2 เป็นเจ้าของ focused Settings extraction, section resolver, legacy fallback,
navigation และ response-token consumers; Performance เป็นเจ้าของ measurement,
request reuse และ loading boundaries ห้ามทำ extraction สองชุด

ก่อน Menu P2 เสร็จ ให้ benchmark bare Settings และปรับ data reuse ได้ตาม P1
หลัง section มีจริงจึงทดสอบว่า Account ไม่อ่าน summary/jobs/members/shares/invites
และ Workspace/Share อ่านเฉพาะสิทธิ์ของ section นั้น

performance ของ Items, GET navigation และ polling ไม่ต้องรอ Menu P2
อย่าสร้าง `?section=` ที่ยังไม่ implement หรือแก้ menu plan โดยอ้อม
member-email N Auth requests ให้ลดด้วยการไม่โหลด section ที่ไม่ใช้ก่อน
การเปลี่ยนแหล่งข้อมูล identity/member directory เป็นงานแยก

## 8. Test matrix และเกณฑ์ผ่าน

ใช้ fixture/mock เท่านั้นสำหรับ automated tests; ห้ามแตะ Supabase ตาม AGENTS.md
ไฟล์ใหม่ที่อาจเพิ่ม เช่น `tests/web_data_loading.test.cjs` และ
`tests/job_progress.test.cjs` เป็นชื่อเสนอ ไม่ใช่คำสั่งที่มีอยู่แล้ว

| กลุ่ม | พฤติกรรมที่ต้องพิสูจน์ |
|---|---|
| Metadata boundaries | 0/999/1000/1001/2000/3000/3001 rows; exact boundary extra empty page ตามเดิม; keyword/source ที่อยู่นอก sample ไม่ถูกเพิ่มเอง |
| Scope/order parity | active-only, tied scores + id order, อีก workspace ถูกตัดออก, created_at/published ต่างกัน, Items option union ตามเดิม |
| Payload/CPU | metadata ไม่ select title/body/metric; ไม่เรียก term extraction/count/profiles โดยไม่จำเป็น |
| Cache context | reuse ใน RSC request เดียว; ไม่ share ระหว่าง request/user/workspace; explicit public-share workspace ไม่ถูกแทนด้วย cookie workspace |
| Authorization | missing/revoked membership, viewer/editor/custom roles, denied direct action และ workspace switch fail closed |
| Terms | Thai/empty/equal ties/>500 previous terms/1.5× threshold; outputs เดิมและ visits ลดเมื่อทำ P1c |
| Soft navigation | GET request URL/output เดิม, no-JS fallback, Back/Forward/reload, pending/focus, request failure แล้วกู้คืนได้ |
| Poll sharing | consumer สองตัวใช้หนึ่ง stream; query ID เปลี่ยน, invalid ID, discovery pause/next job |
| Poll lifecycle | queued/running/backoff/deadline/throttle/malformed/null/auth; ไม่มี overlap; hidden/offline/resume; cleanup และ late old-workspace response |
| Missing foreground | `job:null`/404 กับ URL เดิม → หนึ่ง cleanup, ไม่มี repeated ID/discovery loop; ไม่แสดง snapshot งานใหม่ใต้ ID เก่า; ไม่ลบ job query ใหม่ |
| Auth-blocked latch | 401/403/login response → ทั้งสอง pollers หยุด; visibility/network/query changes ไม่ปลด latch; GET Retry probe ไม่ซ้อน/ไม่สร้างงาน และ denied probe ไม่ auto-retry |
| Completion | duplicate terminal → หนึ่ง toast + หนึ่ง server-data refresh; table/sidebar counts/freshness ตรงกับข้อมูลล่าสุดครบ; no-op คงค่าเดิมได้; preserve filters/section/hash/history/scroll; first terminal ไม่วน |
| URL-refresh ordering | native cleanup ทำให้ search params เปลี่ยนก่อน refresh; ไม่มี replace-navigation ซ้ำ; ไม่เขียนทับ navigation/filter/job ที่ผู้ใช้เลือกทีหลัง |
| Streaming | delayed optional read ไม่ขวาง primary content; delayed/denied auth ไม่ปล่อย workspace bytes |
| Variants | mockup `/` และ implemented `/live/*` read pages เป็น fixtures/no login/no backend data calls; assets/RSC requests ยังมี; prod gates/writes และ retired live/public-route behavior เดิม |

ใช้ Node built-in test และ mock/fake time ตาม fixture pattern เดิม ไม่เพิ่ม test dependency
อย่าอ้างว่าเรียก cached function ใน plain Node พิสูจน์ React request-cache lifetime ได้
ต้องตรวจ boundary นั้นด้วย App Router request ที่ควบคุม transport ได้ หรือ manual runtime trace
request ถูกยกเลิกอาจไปถึง server ก่อน abort แล้ว; gate hidden-tab หมายถึงไม่มี request ใหม่

### คำสั่ง runtime implementation

รัน checks ที่ตรงกับไฟล์แต่ละ slice และครบก่อนอ้าง completion:

```powershell
python -m unittest discover -s tests
python -m py_compile backend/server.py backend/db.py backend/pw_login.py
node --test tests/*.test.cjs
npx tsc --noEmit -p apps/web/tsconfig.json
npm run build:web
```

worker changes เพิ่ม `npm run typecheck`; build config/shared types ใช้ `npm run build`
แทน web-only build ไม่รัน worker เพื่อทำ check

Lint/format ใช้ Biome/Ruff กับไฟล์ที่แก้ตาม AGENTS.md และ CRLF guidance:
`npx biome check <changed paths>`, `npx biome format <changed paths>`,
`python -m ruff check <changed paths>`, `python -m ruff format --check <changed paths>`
ข้อความ `<changed paths>` ต้องแทนด้วยไฟล์จริง ไม่ใช่คำสั่งที่ copy รันได้ทันที

สำหรับ existing read-only variant smoke ให้ตั้ง `E2E_MOCKUP_URL`, `E2E_LIVE_URL`
และ `E2E_PROD_URL` ให้ตรง target ก่อนใช้:

```powershell
python -m unittest e2e.test_variants.ReadOnlyTests -v
```

default ของ E2E ชี้ deployment จริง และ full test discovery อาจเปิด write tests เมื่อมี
credentials จึงไม่ใช้ `npm run test:e2e` เป็น performance command โดยปริยาย
authenticated filter/poll/streaming scenarios ต้องใช้ controlled fixture หรือ authorized
manual session แยก; existing ReadOnlyTests ไม่ครอบคลุม authenticated performance ทั้งหมด
mockup smoke ต้องใช้ fixture-serving expectation ปัจจุบันของ `/live`, `/live/items`
และ `/live/sources` ไม่ใช้ redirect กลับ `/` แบบเก่า และต้องตรวจทั้ง browser requests
กับ server data-reader/fixture contracts ก่อนอ้างว่าไม่มี Supabase calls

สำหรับการสร้างเอกสารครั้งนี้ ตรวจ relative links, source references, whitespace และ diff เท่านั้น
ไม่ได้รัน runtime commands หรือ benchmark ที่ระบุเป็น future gates

## 9. ลำดับส่งงานและ exit criteria

| Slice | ขอบเขต | Dependency / exit |
|---|---|---|
| P0 | baseline + stage/call measurement | แยก evidence lanes, scenario/environment และ raw results; ไม่อ้าง gains ก่อนวัด |
| P1a | request-local identity/profile/count reuse + concurrency | workspace/auth parity; structural query gates ผ่าน |
| P1b | narrow sample metadata ใน Items/Sources/Settings | output/options/scope เดิม; metadata body rows และ term passes เป็นศูนย์ |
| P1c | term-count reuse เมื่อมีหลักฐานหรือ parity ชัด | full fixture parity; 1 pass/window; บันทึก defer ได้ถ้าไม่คุ้ม |
| P2 | soft GET + pending | ทำหลังลด unnecessary reads; URL/history/no-JS/focus ผ่าน |
| P3 | shared polling + URL/completion lifecycle | ทำแยกขนานกับ P2 ได้; missing-ID/auth latch gates ผ่าน; completion refresh อัปเดต table + shared layout ครั้งเดียว |
| P4 | streaming + section loading | primary/security gates ผ่าน; focused Settings รอ Menu P2 เฉพาะส่วนนั้น |
| P5 | paired before/after measurement + docs/register closure | structural/output/security gates ผ่าน; รายงานผลจริงและข้อจำกัด; ปิด register เฉพาะ scope ที่ส่งแล้ว |

แต่ละ slice มี code, behavioral verification และเอกสารที่ตรงกันใน change เดียว
ไม่รวม branch/worktree changes ที่ไม่เกี่ยวข้อง และไม่รอจนท้ายงานจึงแก้ test expectations

Completion ของรอบหลักต้องมีหลักฐานทั้ง:
ผลลัพธ์/สิทธิ์ไม่เปลี่ยน, งานที่ตั้งใจลดหายจริง, และเวลา/payload ไม่ถดถอยอย่างมีนัยสำคัญ
เมื่อเทียบ scenario เดิม หาก timing noise สูงให้วัดซ้ำและรายงาน variance
การแสดง skeleton เร็วขึ้นอย่างเดียวไม่พอจะอ้างว่า query หรือ total work ลดลง

## 10. งานหลังมีหลักฐาน — แยกการตัดสินใจ

| Candidate | หลักฐานก่อนเลือก | ขอบเขตเพิ่มเติม |
|---|---|---|
| Cross-request counts/summary cache | ยังช้าหลัง P1/P4 และยอมรับ bounded staleness ได้ | key explicit workspace/variant/normalized filters; auth ก่อน cache; invalidation ครบ app + worker; ไม่ cache identity/membership/token validity |
| SQL aggregate/RPC | raw source rows/exact counts เป็น cost หลักจาก query plan | schema/API review และ owner approval; append-only migration; exact/sample semantics ชัด |
| เพิ่ม/เปลี่ยน index | plan/slow query แสดง scan/sort ที่มีปัญหาจริง | owner approval; มี workspace indexes/trigram บางส่วนแล้ว ไม่เพิ่มซ้ำโดยเดา |
| Cursor pagination | deep offset เป็นคอขวดที่วัดได้ | URL/API/UX contract decision; คง pagination ปัจจุบันในรอบหลัก |
| Row-action DOM/asset tuning | hydration/transfer trace ชี้ว่าคุ้ม | ItemRows มี desktop/mobile action copies; วัดก่อน refactor; ไม่เพิ่ม virtualization โดยไม่มีเหตุผล |
| Cache Components / infrastructure / realtime | หลักฐานว่าแนวทางหลักยังไม่พอ | แยก framework/toolchain/infra approval ตาม AGENTS.md |

อย่านำข้อเสนอ public-live caching เก่าใน ARCHITECTURE.md มาเป็นข้ออนุมัติ
กติกาปัจจุบันคือ live retired และ prod ตรวจสิทธิ์แบบ dynamic
cross-request cache ห้ามเก็บ verified identity, role/membership, archived-workspace state,
invite validity หรือ share revocation/expiry ข้าม request

## 11. Rollback และ stop conditions

- รักษา existing helpers/response shape ที่ยังมี caller; เปลี่ยน consumer ทีละ slice
  ถ้า helper ถูก reuse ระหว่าง Menu/Performance ให้มี implementation เดียว
- rollback เฉพาะ code change ของ slice ไม่ reset ทั้ง working tree และไม่แตะข้อมูลผู้ใช้
- ถ้า latency ดีขึ้นแต่ผลลัพธ์/สิทธิ์/filters ผิด ให้ถือว่าไม่ผ่าน
- หยุดเพื่อปรับ scope เมื่อจำเป็นต้องแก้ schema/RLS/API/toolchain/collector integration
  หรือ deploy/env/protection ที่ยังไม่ได้รับอนุมัติ
- ไม่ปล่อย auth bypass, cache ข้าม workspace, lost query state, duplicate polling หรือ
  loading/focus regression เพื่อให้ผ่านตัวเลข benchmark
- Deploy ไม่รวมอยู่ในแผนเอกสารนี้ ต้องทำตาม approval rule ของ AGENTS.md

## 12. File map และเอกสารอ้างอิง

| พื้นที่ | ไฟล์ปัจจุบัน |
|---|---|
| Shell / initial reads | [layout](../../apps/web/app/live/(shell)/layout.tsx), [loading](../../apps/web/app/live/(shell)/loading.tsx) |
| Research consumers | [Overview](../../apps/web/app/live/(shell)/page.tsx), [Items](../../apps/web/app/live/(shell)/items/page.tsx), [Terms](../../apps/web/app/live/(shell)/terms/page.tsx) |
| Other consumers | [Sources](../../apps/web/app/live/(shell)/sources/page.tsx), [Settings](../../apps/web/app/live/(shell)/settings/page.tsx) |
| Data readers | [summary/profiles](../../apps/web/lib/data/live.ts), [counts](../../apps/web/lib/data/counts.ts), [freshness](../../apps/web/lib/data/freshness.ts), [item queries](../../apps/web/lib/data/items-query.ts) |
| Term CPU | [top terms](../../apps/web/lib/data/top-terms.ts), [fixtures](../../tests/top_terms.test.cjs) |
| Auth/scope | [workspace context](../../apps/web/lib/workspaces/context.ts), [scope](../../apps/web/lib/data/scope.ts), [SSR client](../../apps/web/lib/supabase/ssr.ts), [Proxy](../../apps/web/proxy.ts) |
| Polling | [Indicator](../../apps/web/components/live/job-indicator.tsx), [Status](../../apps/web/components/live/job-status.tsx), [job reads](../../apps/web/lib/data/jobs.ts), [feedback](../../apps/web/lib/job-feedback.ts) |
| GET / rendering | [ContextBar](../../apps/web/components/live/context-bar.tsx), [ItemRows](../../apps/web/components/live/item-rows.tsx) |
| Workspace reads | [admin component](../../apps/web/components/live/workspace-admin.tsx), [members](../../apps/web/lib/workspaces/members.ts) |
| Existing fixtures/smoke | [web export fixtures](../../tests/web_export.test.cjs), [auth fixtures](../../tests/web_auth.test.cjs), [job feedback fixtures](../../tests/job_feedback.test.cjs), [E2E variants](../../e2e/test_variants.py) |
| Related design | [Menu plan](MENU-REDESIGN-PLAN.md), [docs index](../README.md), [deployment rules](../DEPLOY.md) |

เอกสารทางการที่ใช้ประกอบแนวทาง:

- [React cache](https://react.dev/reference/react/cache): ขอบเขต Server Components/request และ argument identity
- [Next data fetching](https://nextjs.org/docs/app/getting-started/fetching-data): parallel reads และ streaming
- [Next loading boundaries](https://nextjs.org/docs/app/api-reference/file-conventions/loading): layout/loading interaction
- [Next Form](https://nextjs.org/docs/app/api-reference/components/form): string-action GET และ client navigation
- [Next layouts](https://nextjs.org/docs/app/getting-started/layouts-and-pages): shared layout ถูกเก็บระหว่าง navigation
- [Next useRouter](https://nextjs.org/docs/app/api-reference/functions/use-router): refresh Server Components โดยเก็บ client state ที่ไม่เกี่ยวข้อง
- [Next Native History API](https://nextjs.org/docs/app/getting-started/linking-and-navigating#native-history-api): URL cleanup ที่ sync กับ search params
- [Next data security](https://nextjs.org/docs/app/guides/data-security): ตรวจสิทธิ์ใกล้ data access/action
- [Supabase query optimization](https://supabase.com/docs/guides/database/query-optimization): query-plan evidence ก่อน index
