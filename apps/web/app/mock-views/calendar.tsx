import type { MockViewData } from "@/app/mock-home-data";
import { MOCK_CALENDAR } from "@/app/mock-home-data";

// Extracted from page.tsx unchanged.
export default function CalendarView(_data: MockViewData) {
  return (
    <section className="page active">
      <div className="kpis">
        <div className="card kpi">
          <div className="label">à¹‚à¸žà¸ªà¸•à¹Œà¸ªà¸±à¸›à¸”à¸²à¸«à¹Œà¸™à¸µà¹‰</div>
          <div className="big">15</div>
          <div className="delta up">à¸„à¸£à¸šà¸—à¸¸à¸à¸Šà¹ˆà¸­à¸‡à¸—à¸²à¸‡</div>
        </div>
        <div className="card kpi">
          <div className="label">Approved</div>
          <div className="big">8</div>
          <div className="delta up">à¸žà¸£à¹‰à¸­à¸¡à¹‚à¸žà¸ªà¸•à¹Œ</div>
        </div>
        <div className="card kpi">
          <div className="label">Draft</div>
          <div className="big">4</div>
          <div className="delta">
            <small>à¸£à¸­à¸£à¸µà¸§à¸´à¸§</small>
          </div>
        </div>
        <div className="card kpi">
          <div className="label">Scheduled</div>
          <div className="big">3</div>
          <div className="delta">
            <small>à¸•à¸±à¹‰à¸‡à¹€à¸§à¸¥à¸²à¹à¸¥à¹‰à¸§</small>
          </div>
        </div>
      </div>
      <div className="cal-week" style={{ marginTop: 16 }}>
        {MOCK_CALENDAR.map((day) => (
          <div className="card cal-day" key={day.day}>
            <h5>{day.day}</h5>
            {day.posts.map((post) => (
              <div className={`post ${post.status}`} key={`${day.day}-${post.title}`}>
                <b>{post.platform}</b> {post.title}
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
