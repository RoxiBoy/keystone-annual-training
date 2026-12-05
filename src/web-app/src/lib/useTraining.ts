import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from './api';
import { buildDemoSnapshot } from './demo';
import type { TrainingSnapshot } from './types';
import { useAuth } from '../context/AuthContext';

export function useTraining() {
  const { employee, isDemo } = useAuth();
  const [data, setData] = useState<TrainingSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!employee) return;
    setLoading(true);
    setError(null);
    try {
      if (isDemo) {
        setData(buildDemoSnapshot());
      } else {
        setData(await api.training());
      }
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : caught instanceof Error
            ? caught.message
            : 'Unable to load your training record.',
      );
    } finally {
      setLoading(false);
    }
  }, [employee, isDemo]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!isDemo) return;
    const refresh = () => setData(buildDemoSnapshot());
    window.addEventListener('keystone:progress', refresh);
    return () => window.removeEventListener('keystone:progress', refresh);
  }, [isDemo]);

  return { data, loading, error, reload: load };
}
