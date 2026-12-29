import { useCallback, useEffect, useRef, useState } from 'react';

// Loads now and every few seconds; `key` restarts it when what to load changes.
export function usePolling(load, key = '', interval = 3000) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const latest = useRef(load);
  const request = useRef(0);
  latest.current = load;

  const refresh = useCallback(async () => {
    const id = ++request.current;
    try {
      const next = await latest.current();
      if (id !== request.current) return;
      setData(next);
      setError('');
    } catch (err) {
      if (id === request.current) setError(err.message);
    }
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, interval);
    return () => {
      clearInterval(timer);
      request.current++;
    };
  }, [refresh, key, interval]);

  return { data, error, refresh };
}
