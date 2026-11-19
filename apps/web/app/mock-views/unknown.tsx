import type { MockViewData } from "@/app/mock-home-data";

// Extracted from page.tsx unchanged.
export default function UnknownView(_data: MockViewData) {
  return (
    <section className="page active">
      <div className="card">
        <div className="empty">
          à¸«à¸™à¹‰à¸²à¸™à¸µà¹‰à¸¢à¸±à¸‡à¹„à¸¡à¹ˆà¹€à¸›à¸´à¸” â€” mock
          à¹à¸ªà¸”à¸‡à¹€à¸‰à¸žà¸²à¸°à¸«à¸™à¹‰à¸²à¸—à¸µà¹ˆà¸­à¸¢à¸¹à¹ˆà¹ƒà¸™à¹€à¸¡à¸™à¸¹
        </div>
      </div>
    </section>
  );
}
