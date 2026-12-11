import { useCallback, useEffect, useState } from 'react';
import { recordDetail } from '../lib/appHistory.ts';

/**
 * A detail open inside a page (a job card), kept in the browser history so the phone's back
 * button closes it instead of leaving the page (KAN-106). Drop-in for useState<string | null>.
 */
export function useDetailHistory(): [string | null, (id: string | null) => void] {
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => {
    const onPop = (event: PopStateEvent) => setSelected((event.state as { detail?: string } | null)?.detail ?? null);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const select = useCallback((id: string | null) => {
    recordDetail(id);
    setSelected(id);
  }, []);
  return [selected, select];
}
