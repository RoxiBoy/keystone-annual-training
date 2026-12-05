import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import { DEMO_VIDEO_URL, saveDemoProgress } from '../lib/demo';
import { useVideos } from '../lib/useVideos';
import { formatBytes } from '../lib/format';
import { ErrorBanner, Spinner, StatusPill } from '../components/ui';
import { ArrowRightIcon, CheckIcon, PlayIcon } from '../components/icons';

const SAVE_INTERVAL_MS = 5_000;
const COMPLETION_THRESHOLD = 90;

function detectDeviceClass(): 'mobile' | 'tablet' | 'desktop' {
  if (typeof window === 'undefined') return 'desktop';
  if (window.innerWidth < 640) return 'mobile';
  if (window.innerWidth < 1024) return 'tablet';
  return 'desktop';
}

export function VideoPlayerPage() {
  const { key } = useParams<{ key: string }>();
  const { isDemo } = useAuth();
  const {
    videos,
    progress,
    progressAvailable,
    loading,
    error: libraryError,
    reload,
  } = useVideos();
  const video = videos.find((candidate) => candidate.key === key);
  const savedProgress = key ? progress[key] : undefined;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastSavedRef = useRef(0);
  const completedRef = useRef(false);
  const playCountRef = useRef(0);
  const [src, setSrc] = useState<string | null>(null);
  const [tokenLoading, setTokenLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [percent, setPercent] = useState(0);
  const [completed, setCompleted] = useState(false);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const loadToken = useCallback(async () => {
    if (!key) return;
    setTokenLoading(true);
    setError(null);
    try {
      if (isDemo) {
        setSrc(DEMO_VIDEO_URL);
        setExpiresAt(null);
      } else {
        const grant = await api.videoToken(key);
        setSrc(grant.url);
        setExpiresAt(grant.expiresAt);
      }
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : caught instanceof Error
            ? caught.message
            : 'Unable to authorize playback.',
      );
    } finally {
      setTokenLoading(false);
    }
  }, [key, isDemo]);

  useEffect(() => {
    void loadToken();
  }, [loadToken]);

  // Reflect the saved row whenever the library refreshes.
  useEffect(() => {
    if (!savedProgress) return;
    completedRef.current = savedProgress.completed;
    playCountRef.current = Math.max(playCountRef.current, savedProgress.playCount);
    setCompleted(savedProgress.completed);
    setPercent(savedProgress.completed ? 100 : savedProgress.progressPercent);
  }, [savedProgress]);

  const persistProgress = useCallback(
    async (
      positionSeconds: number,
      durationSeconds: number,
      currentPercent: number,
      forceComplete = false,
    ) => {
      if (!key) return;
      const duration = Number.isFinite(durationSeconds) ? durationSeconds : 0;
      const isComplete =
        forceComplete || completedRef.current || currentPercent >= COMPLETION_THRESHOLD;
      const storedPercent = isComplete ? 100 : Math.min(99, Math.max(0, Math.round(currentPercent)));

      if (isDemo) {
        saveDemoProgress(key, {
          positionSeconds,
          percent: storedPercent,
          completed: isComplete,
        });
        completedRef.current = isComplete;
        setCompleted(isComplete);
        setPercent(isComplete ? 100 : currentPercent);
        return;
      }

      setSaving(true);
      setSaveError(null);
      try {
        const result = await api.saveVideoProgress(key, {
          positionSeconds,
          ...(duration > 0 ? { durationSeconds: duration } : {}),
          watchedSeconds: positionSeconds,
          completed: isComplete,
          playCount: playCountRef.current,
          deviceClass: detectDeviceClass(),
        });
        completedRef.current = result.progress.completed;
        setCompleted(result.progress.completed);
        setPercent(result.progress.completed ? 100 : result.progress.progressPercent);
      } catch (caught) {
        setSaveError(
          caught instanceof ApiError
            ? caught.message
            : 'Progress could not be saved. Keep watching and it will retry automatically.',
        );
      } finally {
        setSaving(false);
      }
    },
    [key, isDemo],
  );

  const handleLoadedMetadata = () => {
    const element = videoRef.current;
    if (!element) return;
    const resumeAt = savedProgress?.positionSeconds ?? 0;
    const duration = Number.isFinite(element.duration) ? element.duration : 0;
    if (resumeAt > 0 && (duration === 0 || resumeAt < duration - 2)) {
      element.currentTime = resumeAt;
    }
  };

  const handleTimeUpdate = () => {
    const element = videoRef.current;
    if (!element || !video) return;
    const duration = Number.isFinite(element.duration) ? element.duration : 0;
    const currentPercent = duration > 0 ? (element.currentTime / duration) * 100 : 0;
    setPercent(currentPercent);

    const crossedThreshold =
      !completedRef.current && currentPercent >= COMPLETION_THRESHOLD;
    const now = Date.now();
    const shouldSave =
      now - lastSavedRef.current > SAVE_INTERVAL_MS || crossedThreshold || element.ended;
    if (!shouldSave) return;

    lastSavedRef.current = now;
    void persistProgress(
      element.currentTime,
      duration,
      currentPercent,
      crossedThreshold || element.ended,
    );
  };

  const handlePlay = () => {
    playCountRef.current += 1;
  };

  const handlePause = () => {
    const element = videoRef.current;
    if (!element || !video) return;
    const duration = Number.isFinite(element.duration) ? element.duration : 0;
    const currentPercent = duration > 0 ? (element.currentTime / duration) * 100 : percent;
    lastSavedRef.current = Date.now();
    void persistProgress(element.currentTime, duration, currentPercent);
  };

  const handleEnded = () => {
    if (!video) return;
    const element = videoRef.current;
    lastSavedRef.current = Date.now();
    setPercent(100);
    void persistProgress(element?.duration ?? 0, element?.duration ?? 0, 100, true);
  };

  const handleMarkComplete = () => {
    if (!video || !isDemo) return;
    const element = videoRef.current;
    lastSavedRef.current = Date.now();
    void persistProgress(element?.currentTime ?? 0, element?.duration ?? 0, 100, true);
  };

  if (loading) return <Spinner label="Loading the module…" />;
  if (libraryError) return <ErrorBanner message={libraryError} onRetry={() => void reload()} />;

  if (!video) {
    return (
      <div className="empty-state">
        <h2>Module not found</h2>
        <p>This training module does not exist in the library.</p>
        <Link className="btn btn-secondary" to="/videos">
          Back to videos
        </Link>
      </div>
    );
  }

  return (
    <div className="stack-lg">
      <div className="breadcrumb">
        <Link to="/videos">Training videos</Link>
        <span>/</span>
        <span>Module {video.sequence}</span>
      </div>

      <div className="player-layout">
        <section className="stack">
          <div className="player-shell">
            {tokenLoading ? (
              <div className="player-placeholder">
                <Spinner label="Authorizing playback…" />
              </div>
            ) : error ? (
              <div className="player-placeholder">
                <ErrorBanner message={error} onRetry={() => void loadToken()} />
              </div>
            ) : src ? (
              <video
                ref={videoRef}
                className="player"
                controls
                playsInline
                preload="metadata"
                src={src}
                onLoadedMetadata={handleLoadedMetadata}
                onTimeUpdate={handleTimeUpdate}
                onPlay={handlePlay}
                onPause={handlePause}
                onEnded={handleEnded}
                onError={() => setError('The video could not be played. Refresh the playback link and try again.')}
              >
                Your browser does not support HTML5 video.
              </video>
            ) : (
              <div className="player-placeholder">
                <PlayIcon />
                <p>Playback is not available for this module.</p>
              </div>
            )}
          </div>

          <div className="card">
            <div className="card-heading">
              <div>
                <p className="eyebrow">Module {video.sequence}</p>
                <h1 className="player-title">{video.title}</h1>
                <p className="muted">{video.topic}</p>
              </div>
              <StatusPill tone={completed ? 'success' : percent > 0 ? 'info' : 'neutral'}>
                {completed ? 'Complete' : percent > 0 ? 'In progress' : 'Not started'}
              </StatusPill>
            </div>

            <div className="player-meta">
              <span>{video.fileName}</span>
              <span>{formatBytes(video.sizeBytes)}</span>
              <span>{video.mimeType ?? 'video/mp4'}</span>
              <span>Required</span>
            </div>

            {isDemo ? (
              <div className="banner banner-info">
                <div>
                  <strong>Preview clip</strong>
                  <p>
                    This is a sample video, not Keystone training content. Watching to 90% marks
                    the module complete in this browser so you can see the journey advance.
                  </p>
                </div>
              </div>
            ) : progressAvailable ? (
              <div className="banner banner-info">
                <div>
                  <strong>Progress saves automatically</strong>
                  <p>
                    Your position is saved every few seconds and when you pause. A module counts
                    as complete at 90% watched, and completion is never undone.
                  </p>
                </div>
              </div>
            ) : (
              <div className="banner banner-warning">
                <div>
                  <strong>Progress storage is not provisioned yet</strong>
                  <p>
                    Playback works, but this browser cannot save your position until the AT Video
                    Progress list is created.
                  </p>
                </div>
              </div>
            )}

            {saveError ? (
              <div className="banner banner-warning">
                <div>
                  <strong>Could not save progress</strong>
                  <p>{saveError}</p>
                </div>
              </div>
            ) : null}

            <div className="player-actions">
              {isDemo && !completed ? (
                <button type="button" className="btn btn-secondary" onClick={handleMarkComplete}>
                  <CheckIcon />
                  Mark as watched
                </button>
              ) : null}
              <Link className="btn btn-primary" to="/videos">
                Back to all modules
                <ArrowRightIcon />
              </Link>
              {saving ? <span className="hint">Saving progress…</span> : null}
              {expiresAt ? (
                <span className="hint">Playback link expires {new Date(expiresAt).toLocaleTimeString()}.</span>
              ) : null}
            </div>
          </div>
        </section>

        <aside className="card player-sidebar">
          <p className="eyebrow">Course outline</p>
          <h2>Required modules</h2>
          <ol className="module-list">
            {videos.map((item) => {
              const entry = progress[item.key];
              return (
                <li key={item.key}>
                  <Link
                    to={`/videos/${item.key}`}
                    className={`module-link${item.key === video.key ? ' is-current' : ''}`}
                  >
                    <span className="module-number">{item.sequence}</span>
                    <span>
                      <strong>{item.title}</strong>
                      <small>
                        {entry?.completed ? 'Complete' : entry?.progressPercent ? `${entry.progressPercent}% watched` : item.topic}
                      </small>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </aside>
      </div>
    </div>
  );
}
