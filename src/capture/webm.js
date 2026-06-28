// src/capture/webm.js
// Record the live p5 canvas to a WebM blob via MediaRecorder.
// For seekable modes the caller can drive engine.seek per frame and call
// requestFrame(); for real-time modes we just record wall-clock duration.

export function webmSupported() {
  return typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function';
}

function pickMime() {
  const candidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';
}

// canvas: the HTMLCanvasElement to record (engine main canvas).
// opts: { fps, durationMs, onProgress(0..1), driveFrame?(frameIndex), totalFrames? }
// If driveFrame is provided the capture is deterministic frame-by-frame.
export async function recordWebM(canvas, opts) {
  const { fps = 30, durationMs = 4000, onProgress } = opts;
  const stream = canvas.captureStream(opts.driveFrame ? 0 : fps);
  const recorder = new MediaRecorder(stream, { mimeType: pickMime() });
  const chunks = [];
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };

  const done = new Promise((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
  });

  recorder.start();

  if (opts.driveFrame) {
    const track = stream.getVideoTracks()[0];
    const total = opts.totalFrames;
    for (let i = 0; i < total; i++) {
      opts.driveFrame(i);
      if (track.requestFrame) track.requestFrame();
      onProgress?.(i / total);
      await new Promise((r) => requestAnimationFrame(r));
    }
  } else {
    const start = performance.now();
    while (performance.now() - start < durationMs) {
      onProgress?.((performance.now() - start) / durationMs);
      await new Promise((r) => requestAnimationFrame(r));
    }
  }

  recorder.stop();
  onProgress?.(1);
  return done;
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
