/**
 * Raw microphone capture for live voice typing (KAN-152): calls onPcm with 16 kHz 16-bit PCM
 * pieces of about 100 ms. Uses an AudioWorklet, or the older ScriptProcessor where there is none.
 */
import { Chunker, toPcm16 } from './stream.ts';

const WORKLET = `
class GeniePcm extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch && ch.length) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor('genie-pcm', GeniePcm);
`;

export interface PcmCapture {
  /** Stops capture; sends what is left as a last short piece. */
  stop(): void;
}

/**
 * Makes the audio engine. Call it straight from the tap (before any await): phones, iPhone in
 * particular, only let sound start from a tap.
 */
export function newAudioContext(): AudioContext | null {
  try {
    const Ctx = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) as typeof AudioContext | undefined;
    if (!Ctx) return null;
    const ctx = new Ctx();
    void ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

export async function startPcm(ctx: AudioContext, stream: MediaStream, onPcm: (pcm: Int16Array) => void): Promise<PcmCapture> {
  if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
  const source = ctx.createMediaStreamSource(stream);
  const chunker = new Chunker();
  const rate = ctx.sampleRate;
  const take = (samples: Float32Array) => {
    for (const piece of chunker.push(toPcm16(samples, rate))) onPcm(piece);
  };
  let node: AudioNode;
  let stopNode: () => void;
  // A muted gain keeps the graph running without playing the voice back.
  const mute = ctx.createGain();
  mute.gain.value = 0;
  mute.connect(ctx.destination);

  if (ctx.audioWorklet && typeof AudioWorkletNode === 'function') {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
    try {
      await ctx.audioWorklet.addModule(url);
    } finally {
      URL.revokeObjectURL(url);
    }
    const w = new AudioWorkletNode(ctx, 'genie-pcm');
    w.port.onmessage = (e) => take(e.data as Float32Array);
    node = w;
    stopNode = () => {
      w.port.onmessage = null;
    };
  } else {
    const p = ctx.createScriptProcessor(4096, 1, 1);
    p.onaudioprocess = (e) => take(e.inputBuffer.getChannelData(0));
    node = p;
    stopNode = () => {
      p.onaudioprocess = null;
    };
  }
  source.connect(node);
  node.connect(mute);

  let stopped = false;
  return {
    stop() {
      if (stopped) return;
      stopped = true;
      stopNode();
      try {
        source.disconnect();
        node.disconnect();
        mute.disconnect();
      } catch {
        /* already disconnected */
      }
      const rest = chunker.flush();
      if (rest) onPcm(rest);
      void ctx.close().catch(() => {});
    },
  };
}
