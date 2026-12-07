export default function LiveLoading() {
  return (
    <div className="page active live-loading" role="status" aria-busy="true" aria-label="Loading">
      <div className="live-loading-header" aria-hidden="true">
        <div className="skel skel-line skel-short" />
        <div className="skel skel-big" />
      </div>
      <div className="bento-grid" aria-hidden="true">
        <div className="bento-tile bento-span-5 bento-row-1">
          <div className="skel skel-line skel-short" />
          <div className="skel skel-big" />
          <div className="skel skel-line" />
        </div>
        <div className="bento-tile bento-span-4 bento-row-1">
          <div className="skel skel-line skel-short" />
          <div className="skel skel-big" />
          <div className="skel skel-line" />
        </div>
        <div className="bento-tile bento-span-3 bento-row-1">
          <div className="skel skel-line skel-short" />
          <div className="skel skel-row" />
          <div className="skel skel-row" />
        </div>
        <div className="bento-tile bento-span-8">
          {[0, 1, 2, 3].map((index) => (
            <div className="skel skel-row" key={index} />
          ))}
        </div>
        <div className="bento-tile bento-span-4">
          <div className="skel skel-line skel-short" />
          <div className="skel skel-row" />
          <div className="skel skel-row" />
        </div>
      </div>
    </div>
  );
}
