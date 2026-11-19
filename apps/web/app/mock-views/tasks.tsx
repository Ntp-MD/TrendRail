import type { MockViewData } from "@/app/mock-home-data";
import { MOCK_TASKS } from "@/app/mock-home-data";

// Extracted from page.tsx unchanged.
export default function TasksView(_data: MockViewData) {
  return (
    <section className="page active">
      <div className="kpis">
        <div className="card kpi">
          <div className="label">à¸‡à¸²à¸™à¸—à¸±à¹‰à¸‡à¸«à¸¡à¸”</div>
          <div className="big">
            {MOCK_TASKS.reduce((sum, column) => sum + column.tasks.length, 0)}
          </div>
          <div className="delta">
            <small>4 à¸„à¸­à¸¥à¸±à¸¡à¸™à¹Œ</small>
          </div>
        </div>
        <div className="card kpi">
          <div className="label">Due à¸§à¸±à¸™à¸™à¸µà¹‰</div>
          <div className="big">2</div>
          <div className="delta up">à¸•à¹‰à¸­à¸‡à¸ªà¹ˆà¸‡à¸à¹ˆà¸­à¸™ 18:00</div>
        </div>
        <div className="card kpi">
          <div className="label">à¹€à¸ªà¸£à¹‡à¸ˆà¹à¸¥à¹‰à¸§</div>
          <div className="big">1</div>
          <div className="delta up">Content à¸ªà¹ˆà¸‡à¹à¸¥à¹‰à¸§</div>
        </div>
        <div className="card kpi">
          <div className="label">à¸£à¸­à¸£à¸µà¸§à¸´à¸§</div>
          <div className="big">1</div>
          <div className="delta">
            <small>Founder review</small>
          </div>
        </div>
      </div>
      <div
        className="tbl-tabs"
        role="tablist"
        aria-label="Task filters"
        style={{ margin: "12px 0" }}
      >
        <a className="active" href="?view=tasks" role="tab" aria-selected="true">
          All
        </a>
        <a href="?view=tasks" role="tab" aria-selected="false">
          Mine
        </a>
        <a href="?view=tasks" role="tab" aria-selected="false">
          Due today
        </a>
        <a href="?view=tasks" role="tab" aria-selected="false">
          Overdue
        </a>
      </div>
      <div className="kanban" style={{ marginTop: 4 }}>
        {MOCK_TASKS.map((column) => (
          <div className="card kcol" key={column.stage}>
            <h4>
              {column.stage}
              <span className="badge-n kcount">{column.tasks.length}</span>
            </h4>
            {column.tasks.map((task) => (
              <div className="card lead" key={task.name}>
                <b>{task.name}</b>
                <span>
                  {task.owner} Â· {task.due}
                </span>
                <span className={`pill pill-${column.tone} lead-src`}>{column.stage}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
