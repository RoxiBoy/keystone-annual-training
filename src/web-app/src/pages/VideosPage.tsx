import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useVideos } from '../lib/useVideos';
import { resetDemoProgress } from '../lib/demo';
import { formatBytes } from '../lib/format';
import { ErrorBanner, PageHeader, ProgressBar, Spinner, StatusPill } from '../components/ui';
import { PlayIcon } from '../components/icons';

export function VideosPage() {
  const { isDemo } = useAuth();
  const { videos, progress, loading, error, progressAvailable, progressNote, reload } = useVideos();

  if (loading) return <Spinner label="Loading the video library…" />;
  if (error) return <ErrorBanner message={error} onRetry={() => void reload()} />;

  const completedCount = videos.filter((video) => progress[video.key]?.completed).length;
  const percent = videos.length ? (completedCount / videos.length) * 100 : 0;

  return (
    <div className="stack-lg">
      <PageHeader
        eyebrow="Step 1 · Required videos"
        title="Training videos"
        description="Watch each required module. You can pause and resume; a module counts as complete at 90% watched."
        actions={
          isDemo && completedCount > 0 ? (
            <button type="button" className="btn btn-secondary btn-sm" onClick={resetDemoProgress}>
              Reset preview progress
            </button>
          ) : null
        }
      />

      <section className="card">
        <div className="card-heading">
          <div>
            <p className="eyebrow">Your progress</p>
            <h2>
              {completedCount} of {videos.length} modules complete
            </h2>
          </div>
          <StatusPill tone={completedCount === videos.length && videos.length > 0 ? 'success' : 'info'}>
            {completedCount === videos.length && videos.length > 0 ? 'Videos complete' : 'In progress'}
          </StatusPill>
        </div>
        <ProgressBar value={percent} label="Required modules" />
        {!progressAvailable && progressNote ? <p className="hint">{progressNote}</p> : null}
        {isDemo ? (
          <p className="hint">
            Preview mode uses a sample clip and stores progress in this browser only.
          </p>
        ) : null}
      </section>

      <div className="video-grid">
        {videos.map((video) => {
          const entry = progress[video.key];
          const completed = entry?.completed ?? false;
          const started = Boolean(entry && (entry.positionSeconds > 0 || entry.progressPercent > 0));
          const videoPercent = completed ? 100 : entry?.progressPercent ?? 0;

          return (
            <article key={video.key} className={`video-card${completed ? ' is-complete' : ''}`}>
              <div className="video-thumb" aria-hidden="true">
                <span className="video-sequence">Module {video.sequence}</span>
                <span className="video-play">
                  <PlayIcon />
                </span>
                <span className="video-size">{formatBytes(video.sizeBytes)}</span>
              </div>
              <div className="video-body">
                <div className="video-title-row">
                  <h2>{video.title}</h2>
                  <StatusPill tone={completed ? 'success' : started ? 'info' : 'neutral'}>
                    {completed ? 'Complete' : started ? 'In progress' : 'Not started'}
                  </StatusPill>
                </div>
                <p className="muted video-topic">{video.topic}</p>
                {started || completed ? <ProgressBar value={videoPercent} /> : null}
                <div className="video-footer">
                  <span className="hint">{video.fileName}</span>
                  <Link className="btn btn-primary btn-sm" to={`/videos/${video.key}`}>
                    {completed ? 'Review' : started ? 'Resume' : 'Start'}
                  </Link>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {videos.length === 0 ? (
        <div className="empty-state">
          <h2>No videos found</h2>
          <p>The Annual Training Videos folder is empty or has not been shared with the app identity.</p>
        </div>
      ) : null}
    </div>
  );
}
