export type RecorderStatus = 'idle' | 'recording' | 'paused';

export interface RecordedVideoResult {
  url: string;
  blob: Blob;
  mimeType: string;
  ext: 'mp4' | 'webm';
  durationMs: number;
  sizeBytes: number;
}

const MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

function pickSupportedMime(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  for (const m of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch {
      // ignore unsupported probe
    }
  }
  return '';
}

function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPad|iPhone|iPod|Android/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

/**
 * Records purely the WebGL 3D `<canvas>` stream (zero HTML HUD/buttons/minimap/timer).
 * Supports pause + resume seamlessly so multiple segments stitch into ONE video file.
 */
export class CanvasVideoRecorder {
  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private chunks: BlobPart[] = [];
  private status: RecorderStatus = 'idle';
  private activeStartMs = 0;
  private accumulatedMs = 0;
  private mimeType = '';
  private stopPromise: Promise<RecordedVideoResult | null> | null = null;
  private stopResolve: ((res: RecordedVideoResult | null) => void) | null = null;

  static isSupported(): boolean {
    if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return false;
    const proto = HTMLCanvasElement.prototype as unknown as { captureStream?: unknown };
    return typeof proto.captureStream === 'function';
  }

  getStatus(): RecorderStatus {
    return this.status;
  }

  getElapsedMs(): number {
    if (this.status === 'recording') {
      return this.accumulatedMs + Math.max(0, performance.now() - this.activeStartMs);
    }
    return this.accumulatedMs;
  }

  start(canvas: HTMLCanvasElement, fps = 30): { ok: true } | { ok: false; error: string } {
    if (!CanvasVideoRecorder.isSupported()) {
      return {
        ok: false,
        error: 'Trình duyệt hiện tại không hỗ trợ quay video trực tiếp từ khung 3D (hãy thử Chrome, Edge hoặc Safari mới).',
      };
    }
    if (this.status !== 'idle') {
      return { ok: true };
    }
    try {
      const stream = canvas.captureStream(fps);
      const pickedMime = pickSupportedMime();
      const bps = isMobileDevice() ? 4_000_000 : 6_000_000;
      let recorder: MediaRecorder;
      try {
        recorder = pickedMime
          ? new MediaRecorder(stream, { mimeType: pickedMime, videoBitsPerSecond: bps })
          : new MediaRecorder(stream, { videoBitsPerSecond: bps });
      } catch {
        recorder = pickedMime
          ? new MediaRecorder(stream, { mimeType: pickedMime })
          : new MediaRecorder(stream);
      }

      this.stream = stream;
      this.recorder = recorder;
      this.chunks = [];
      this.accumulatedMs = 0;
      this.mimeType = recorder.mimeType || pickedMime || 'video/webm';

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) {
          this.chunks.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const finalMs = this.accumulatedMs;
        const mime = recorder.mimeType || this.mimeType || 'video/webm';
        const ext: 'mp4' | 'webm' = mime.toLowerCase().includes('mp4') ? 'mp4' : 'webm';
        const blob = new Blob(this.chunks, { type: mime });
        this.cleanupTracks();
        this.recorder = null;
        this.status = 'idle';
        this.chunks = [];
        this.accumulatedMs = 0;
        const resolve = this.stopResolve;
        this.stopResolve = null;
        this.stopPromise = null;
        if (!resolve) return;
        if (blob.size <= 0) {
          resolve(null);
          return;
        }
        resolve({
          url: URL.createObjectURL(blob),
          blob,
          mimeType: mime,
          ext,
          durationMs: finalMs,
          sizeBytes: blob.size,
        });
      };

      recorder.start(250);
      this.activeStartMs = performance.now();
      this.status = 'recording';
      return { ok: true };
    } catch (err) {
      this.cleanupTracks();
      this.recorder = null;
      this.status = 'idle';
      const msg = err instanceof Error ? err.message : '';
      return {
        ok: false,
        error: msg
          ? `Không thể bắt đầu quay video: ${msg}`
          : 'Không thể bắt đầu quay video trên thiết bị này.',
      };
    }
  }

  pause(): boolean {
    if (!this.recorder || this.status !== 'recording') return false;
    try {
      this.recorder.pause();
      this.accumulatedMs += Math.max(0, performance.now() - this.activeStartMs);
      this.status = 'paused';
      return true;
    } catch {
      return false;
    }
  }

  resume(): boolean {
    if (!this.recorder || this.status !== 'paused') return false;
    try {
      this.recorder.resume();
      this.activeStartMs = performance.now();
      this.status = 'recording';
      return true;
    } catch {
      return false;
    }
  }

  stop(): Promise<RecordedVideoResult | null> {
    if (this.stopPromise) return this.stopPromise;
    if (!this.recorder || this.status === 'idle') {
      this.cleanupTracks();
      return Promise.resolve(null);
    }
    if (this.status === 'recording') {
      this.accumulatedMs += Math.max(0, performance.now() - this.activeStartMs);
    }
    const promise = new Promise<RecordedVideoResult | null>((resolve) => {
      this.stopResolve = resolve;
    });
    this.stopPromise = promise;
    try {
      if (this.recorder.state !== 'inactive') {
        this.recorder.stop();
      } else {
        this.cleanupTracks();
        this.status = 'idle';
        const r = this.stopResolve;
        this.stopResolve = null;
        this.stopPromise = null;
        r?.(null);
      }
    } catch {
      this.cleanupTracks();
      this.recorder = null;
      this.status = 'idle';
      const r = this.stopResolve;
      this.stopResolve = null;
      this.stopPromise = null;
      r?.(null);
    }
    return promise;
  }

  private cleanupTracks(): void {
    if (this.stream) {
      for (const t of this.stream.getTracks()) {
        try {
          t.stop();
        } catch {
          // ignore
        }
      }
      this.stream = null;
    }
  }

  dispose(): void {
    this.stopResolve = null;
    this.stopPromise = null;
    if (this.recorder) {
      try {
        this.recorder.ondataavailable = null;
        this.recorder.onstop = null;
        if (this.recorder.state !== 'inactive') this.recorder.stop();
      } catch {
        // ignore
      }
      this.recorder = null;
    }
    this.cleanupTracks();
    this.chunks = [];
    this.status = 'idle';
    this.accumulatedMs = 0;
  }
}

export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
