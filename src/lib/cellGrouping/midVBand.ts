/**
 * Mid_V band (KAN-221, KAN-223, KAN-224). NMC cells are matched for packs by grade + 3Mid_V band.
 * Since KAN-223 the published NMC rules put the band in the group code itself as a 3rd character
 * (AG1 = AG with 3Mid_V 3670 - 3684.99; fixed 15 mV bands). Owner, 23 Dec 2026 (KAN-224): no
 * separate band column anywhere, only the Category. Runs saved in between (KAN-221) have a
 * "Mid_V band" column in their report; it is dropped when such a report is rerun.
 */
import type { Frame } from './types.ts';

/** Column KAN-221 added beside the group (only in reports saved on 23 Dec 2026). */
export const MID_V_BAND_COLUMN = 'Mid_V band';

/** The frame without the KAN-221 band column; unchanged when it has none. */
export function withoutMidVBand(frame: Frame): Frame {
  if (!frame.columns.includes(MID_V_BAND_COLUMN)) return frame;
  const data = { ...frame.data };
  delete data[MID_V_BAND_COLUMN];
  const kinds = { ...frame.kinds };
  delete kinds[MID_V_BAND_COLUMN];
  return { ...frame, columns: frame.columns.filter((c) => c !== MID_V_BAND_COLUMN), data, kinds };
}
