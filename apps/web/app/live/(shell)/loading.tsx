export default function LiveLoading() {
  return (
    <div className="page active live-loading" role="status" aria-busy="true" aria-label="Loading">
      <div className="live-loading-header" aria-hidden="true">
        <div className="skel skel-line skel-short" />
        <div className="skel skel-big" />
      </div>
      <div className="live-loading-rows" aria-hidden="true">
        <div className="skel skel-line skel-short" />
        {[0, 1, 2, 3, 4].map((index) => (
          <div className="skel skel-row" key={index} />
        ))}
      </div>
    </div>
  );
}
