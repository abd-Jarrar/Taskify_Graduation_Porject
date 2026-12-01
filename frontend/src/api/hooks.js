import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Runs an async loader when `deps` change and exposes { data, error, loading, reload }.
 * A response that arrives after the inputs changed (or after unmount) is ignored.
 */
export function useLoad(loader, deps) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const run = useRef(0);

  const execute = useCallback(() => {
    const id = ++run.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    loader()
      .then((data) => id === run.current && setState({ data, error: null, loading: false }))
      .catch((error) => id === run.current && setState({ data: null, error, loading: false }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    execute();
    return () => {
      run.current += 1;
    };
  }, [execute]);

  return { ...state, reload: execute };
}

/** The value, but only after it stopped changing for `ms` (for search boxes). */
export function useDebounced(value, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
