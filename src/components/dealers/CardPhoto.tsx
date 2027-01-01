import React, { useEffect, useRef, useState } from 'react';
import { smallPhoto } from '../vehicleService/CheckPhoto.tsx';
import { ErrorBox, errorText } from '../vehicleService/ui.tsx';

/** The signed warranty card: take or choose a photo (onPick), or open the saved one (load). */
export default function CardPhoto({ picked, onPick, load, disabled }: { picked?: Blob | null; onPick?: (photo: Blob) => void; load?: () => Promise<Blob>; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [saved, setSaved] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = picked ?? saved;
  useEffect(() => {
    if (!shown) return setUrl(null);
    const address = URL.createObjectURL(shown);
    setUrl(address);
    return () => URL.revokeObjectURL(address);
  }, [shown]);

  const work = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex w-full flex-col gap-2">
      {url && <img src={url} alt="Signed warranty card" className="max-h-96 w-full rounded-genie-md border border-genie-border object-contain" />}
      <ErrorBox message={error} />
      {onPick && (
        <>
          <input
            ref={input}
            type="file"
            accept="image/*"
            className="hidden"
            aria-label="Photo of the signed warranty card"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) work(async () => onPick(await smallPhoto(file)));
            }}
          />
          <button type="button" className="genie-btn-secondary self-start" disabled={disabled || busy} onClick={() => input.current?.click()}>
            {busy ? 'One moment…' : picked ? 'Take the photo again' : 'Photo of the signed warranty card'}
          </button>
        </>
      )}
      {load && !saved && (
        <button type="button" className="genie-btn-secondary self-start" disabled={busy} onClick={() => work(async () => setSaved(await load()))}>
          {busy ? 'One moment…' : 'View warranty card'}
        </button>
      )}
    </div>
  );
}
