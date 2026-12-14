/** Placeholder grid shown while a video feed loads (matches .video-grid layout). */
export default function VideoGridSkeleton({ count = 8, label = 'Loading videos' }) {
  return (
    <section className="video-grid" aria-busy="true" aria-label={label}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="skeleton-card" aria-hidden="true">
          <div className="skeleton-thumb shimmer" />
          <div className="skeleton-meta">
            <div className="skeleton-avatar shimmer" />
            <div className="skeleton-lines">
              <div className="skeleton-line shimmer" />
              <div className="skeleton-line short shimmer" />
            </div>
          </div>
        </div>
      ))}
    </section>
  )
}
