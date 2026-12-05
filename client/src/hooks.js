import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

// Oxirgi javoblar xotirada saqlanadi: bo'lim almashganda ro'yxat darrov ko'rinadi,
// yangilanishi esa orqada jim o'tadi (spinner va sakrash bo'lmaydi).
const store = new Map();

export const prefetch = path => api('GET', path).then(d => { store.set(path, d); return d; }).catch(() => {});

export function useGet(path) {
  const [data, setData] = useState(() => store.get(path));
  const [error, setError] = useState('');
  const load = useCallback(() => api('GET', path)
    .then(d => { store.set(path, d); setData(d); setError(''); })
    .catch(e => setError(e.message)), [path]);
  useEffect(() => { setData(store.get(path)); setError(''); load(); }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, reload: load };
}
