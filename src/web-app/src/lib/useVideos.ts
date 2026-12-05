import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from './api';
import { DEMO_VIDEOS, demoProgressAsVideoProgress } from './demo';
import type { TrainingVideo, VideoProgress } from './types';
import { useAuth } from '../context/AuthContext';

export function useVideos() {
  const { isDemo } = useAuth();
  const [videos, setVideos] = useState<TrainingVideo[]>([]);
  const [progress, setProgress] = useState<Record<string, VideoProgress>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [progressAvailable, setProgressAvailable] = useState(false);
  const [progressNote, setProgressNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (isDemo) {
        setVideos(DEMO_VIDEOS);
        setProgress(demoProgressAsVideoProgress());
        setProgressAvailable(true);
        setProgressNote('Preview mode stores progress in this browser only.');
      } else {
        const result = await api.videos();
        setVideos(result.videos);
        setProgress(result.progress ?? {});
        setProgressAvailable(result.progressAvailable);
        setProgressNote(result.progressNote);
      }
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : caught instanceof Error
            ? caught.message
            : 'Unable to load the video library.',
      );
    } finally {
      setLoading(false);
    }
  }, [isDemo]);

  useEffect(() => {
    void load();
  }, [load]);

  // Preview progress lives in localStorage, so refresh when the player writes it.
  useEffect(() => {
    if (!isDemo) return;
    const refresh = () => setProgress(demoProgressAsVideoProgress());
    window.addEventListener('keystone:progress', refresh);
    return () => window.removeEventListener('keystone:progress', refresh);
  }, [isDemo]);

  return { videos, progress, loading, error, progressAvailable, progressNote, reload: load };
}
