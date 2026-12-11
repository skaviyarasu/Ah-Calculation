import { useCallback, useEffect, useState } from 'react';
import { currentHistoryState, recordDetail } from '../lib/appHistory.ts';

/**
 * A detail open inside a page (a job card), kept in the browser history so the phone's back
 * button closes it instead of leaving the page (KAN-106). Drop-in for useState<string | null>.
 */
export function useDetailHistory(): [string | null, (id: string | null) => void] {
  // After a refresh the open detail comes back from the history entry (KAN-112).
  const [selected, setSelected] = useState<string | null>(() => currentHistoryState().detail ?? null);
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
