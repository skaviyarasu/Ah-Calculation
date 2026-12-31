import React, { useEffect, useRef, useState } from 'react';
import type { VehicleServiceApi } from '../../lib/vehicleService/index.ts';
import { ErrorBox, errorText } from './ui.tsx';

const LONGEST_SIDE = 1600;

/** A phone photo (often 5 MB or more) as a JPEG of a few hundred kB, so it also goes through on a slow connection. */
export async function smallPhoto(file: Blob): Promise<Blob> {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('This file is not a photo the app can read. Take the photo again.');
  });
  const scale = Math.min(1, LONGEST_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.8));
  if (!blob) throw new Error('The photo could not be prepared. Take it again.');
  return blob;
}

/** The photo of a failed check: take one (opens the camera on a phone), or look at the saved one. */
export default function CheckPhoto({
  label,
  api,
  path,
  picked,
  required,
  disabled,
  onPick,
}: {
  /** The check, for screen readers. */
  label: string;
  api: VehicleServiceApi;
  /** The saved photo. */
  path: string | null | undefined;
  /** A photo taken now and not saved yet. */
  picked: Blob | null;
  required?: boolean;
  disabled?: boolean;
  /** Missing = view only. */
  onPick?: (photo: Blob) => unknown;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [saved, setSaved] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setSaved(null), [path]);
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
    <div className="flex flex-col gap-2">
      {required && !picked && !path && <p className="text-sm text-genie-text-secondary">Take a photo of the problem</p>}
      {url && <img src={url} alt={`Photo: ${label}`} className="max-h-72 w-full rounded-genie-md border border-genie-border object-contain" />}
      <ErrorBox message={error} />
      <div className="flex flex-wrap gap-2">
        {onPick && (
          <>
            <input
              ref={input}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              aria-label={`Photo: ${label}`}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) work(async () => onPick(await smallPhoto(file)));
              }}
            />
            <button type="button" className="genie-btn-secondary px-4" disabled={disabled || busy} onClick={() => input.current?.click()}>
              {busy ? 'One moment…' : picked || path ? 'Take again' : 'Take photo'}
            </button>
          </>
        )}
        {path && !shown && (
          <button type="button" className="genie-btn-secondary px-4" disabled={busy} onClick={() => work(async () => setSaved(await api.getCheckPhoto(path)))}>
            View photo
          </button>
        )}
      </div>
    </div>
  );
}
