/** What to do and say when a request gets no answer (shared by the screens). */

/**
 * The request got no answer (no signal, connection dropped): Safari says "Load failed", Chrome "Failed to fetch",
 * Firefox "NetworkError…". Not a refusal by the database.
 */
export const isConnectionError = (message: string): boolean => /load failed|failed to fetch(?! dynamically)|networkerror|network request failed|network connection was lost|internet connection appears to be offline/i.test(message);

/** Why the data could not be loaded, in plain words. */
export const loadErrorText = (message: string): string => (isConnectionError(message) ? 'Could not reach the server. Check your internet connection, then try again.' : message);

/** Reads again after each wait (ms) when the connection failed; any other error is thrown at once. For reads only: a save could be stored twice. */
export async function readWithRetry<T>(read: () => Promise<T>, textOf: (e: unknown) => string, waits: number[] = [1000, 3000]): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await read();
    } catch (e) {
      if (i >= waits.length || !isConnectionError(textOf(e))) throw e;
      await new Promise((done) => setTimeout(done, waits[i]));
    }
  }
}

/** Why an action failed, in plain words: without an answer it is not known whether it was saved. */
export const unsavedText = (message: string): string => (isConnectionError(message) ? 'Could not reach the server, so this may not be saved. Check your internet connection, then try again.' : message);
