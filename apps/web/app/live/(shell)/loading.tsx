export default function LiveLoading() {
  return (
    <div className="page active" role="status" aria-busy="true" aria-label="กำลังโหลด">
      <div className="kpis">
        {[0, 1, 2, 3].map((index) => (
          <div className="card kpi" key={index}>
            <div className="skel skel-line" />
            <div className="skel skel-big" />
            <div className="skel skel-line skel-short" />
          </div>
        ))}
      </div>
      <div className="card" style={{ marginTop: 18 }}>
        <div className="skel skel-line skel-short" />
        {[0, 1, 2, 3, 4].map((index) => (
          <div className="skel skel-row" key={index} />
        ))}
      </div>
    </div>
  );
}
