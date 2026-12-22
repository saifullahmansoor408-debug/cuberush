import { useCallback, useEffect, useRef, useState } from 'react';
import { cubeAudio } from './audio';

export interface RecordedClip {
  url: string;
  filename: string;
  mimeType: string;
  durationSec: number;
  width: number;
  height: number;
}

export interface UseCubeRecorderOptions {
  getCanvas: () => HTMLCanvasElement | null;
  onPrepareRecording?: () => void;
  onStartIntro?: () => void;
  onStartOutro?: (onComplete: () => void) => void;
  onFinishRecording?: () => void;
}

function pickSupportedMimeType(hasAudio: boolean): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  const candidates = hasAudio
    ? [
        'video/webm;codecs=vp8,opus',
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8',
        'video/webm;codecs=vp9',
        'video/webm',
        'video/mp4',
      ]
    : [
        'video/webm;codecs=vp8',
        'video/webm;codecs=vp9',
        'video/webm',
        'video/mp4',
      ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // ignore unsupported query
    }
  }
  return undefined;
}

function triggerBlobDownload(url: string, filename: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    if (link.parentNode) {
      link.parentNode.removeChild(link);
    }
  }, 150);
}

function buildClipFilename(mimeType: string): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours()
  )}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const ext = mimeType.toLowerCase().includes('mp4') ? 'mp4' : 'webm';
  return `cuberush-hd-${stamp}.${ext}`;
}

export function formatRecordDuration(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function useCubeRecorder({
  getCanvas,
  onPrepareRecording,
  onStartIntro,
  onStartOutro,
  onFinishRecording,
}: UseCubeRecorderOptions) {
  const [isRecording, setIsRecording] = useState(false);
  const [isFinishing, setIsFinishing] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [recordedClip, setRecordedClip] = useState<RecordedClip | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const ownedTracksRef = useRef<MediaStreamTrack[]>([]);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const outroFallbackRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const clipUrlRef = useRef<string | null>(null);
  const captureSizeRef = useRef<{ width: number; height: number }>({ width: 1920, height: 1080 });
  const finishingRef = useRef(false);

  const callbacksRef = useRef({
    getCanvas,
    onPrepareRecording,
    onStartIntro,
    onStartOutro,
    onFinishRecording,
  });
  callbacksRef.current = {
    getCanvas,
    onPrepareRecording,
    onStartIntro,
    onStartOutro,
    onFinishRecording,
  };

  const stopOwnedTracks = useCallback(() => {
    ownedTracksRef.current.forEach((track) => {
      try {
        track.stop();
      } catch {
        // ignore track stop error
      }
    });
    ownedTracksRef.current = [];
  }, []);

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (outroFallbackRef.current !== null) {
      window.clearTimeout(outroFallbackRef.current);
      outroFallbackRef.current = null;
    }
  }, []);

  const finalizeRecorderStop = useCallback(() => {
    clearTimers();
    finishingRef.current = false;
    setIsFinishing(false);
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        if (rec.state === 'recording' && typeof rec.requestData === 'function') {
          try {
            rec.requestData();
          } catch {
            // ignore if browser disallows requestData right before stop
          }
        }
        rec.stop();
      } catch {
        stopOwnedTracks();
        recorderRef.current = null;
        setIsRecording(false);
        callbacksRef.current.onFinishRecording?.();
      }
    } else {
      stopOwnedTracks();
      setIsRecording(false);
      callbacksRef.current.onFinishRecording?.();
    }
  }, [clearTimers, stopOwnedTracks]);

  const startRecording = useCallback(() => {
    if ((recorderRef.current && recorderRef.current.state !== 'inactive') || finishingRef.current) {
      return;
    }
    setErrorMsg(null);

    const canvas = callbacksRef.current.getCanvas();
    if (!canvas) {
      setErrorMsg('3D cube canvas is not ready yet.');
      return;
    }

    if (
      typeof MediaRecorder === 'undefined' ||
      typeof canvas.captureStream !== 'function'
    ) {
      setErrorMsg('Video recording is not supported in this browser.');
      return;
    }

    // Switch 3D canvas buffer to Full HD (1080p+) before capturing stream
    callbacksRef.current.onPrepareRecording?.();
    captureSizeRef.current = {
      width: canvas.width || 1920,
      height: canvas.height || 1080,
    };

    let videoStream: MediaStream;
    try {
      videoStream = canvas.captureStream(30);
    } catch {
      try {
        videoStream = canvas.captureStream();
      } catch {
        callbacksRef.current.onFinishRecording?.();
        setErrorMsg('Unable to capture 3D cube video stream.');
        return;
      }
    }

    const videoTracks = videoStream.getVideoTracks();
    if (videoTracks.length === 0) {
      callbacksRef.current.onFinishRecording?.();
      setErrorMsg('No video track available from the 3D cube.');
      return;
    }

    const tracksToStop: MediaStreamTrack[] = [...videoTracks];
    const combinedTracks: MediaStreamTrack[] = [...videoTracks];

    // Mix in procedural cube sound effects (with silent keep-alive so WebM never freezes)
    const audioStream = cubeAudio.getRecordingStream();
    let hasAudio = false;
    if (audioStream) {
      const audioTracks = audioStream.getAudioTracks();
      if (audioTracks.length > 0) {
        const clonedAudio = audioTracks[0].clone();
        tracksToStop.push(clonedAudio);
        combinedTracks.push(clonedAudio);
        hasAudio = true;
      }
    }

    ownedTracksRef.current = tracksToStop;
    const combinedStream = new MediaStream(combinedTracks);
    const mimeType = pickSupportedMimeType(hasAudio);

    // Smooth 10 Mbps Full HD encoding without keyframe drops or playback freezes
    const hdBits = 10_000_000;
    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(combinedStream, {
            mimeType,
            videoBitsPerSecond: hdBits,
          })
        : new MediaRecorder(combinedStream, {
            videoBitsPerSecond: hdBits,
          });
    } catch {
      try {
        recorder = mimeType
          ? new MediaRecorder(combinedStream, { mimeType })
          : new MediaRecorder(combinedStream);
      } catch {
        stopOwnedTracks();
        callbacksRef.current.onFinishRecording?.();
        setErrorMsg('Failed to start video recorder in this browser.');
        return;
      }
    }

    chunksRef.current = [];
    startedAtRef.current = Date.now();
    setElapsedSec(0);
    finishingRef.current = false;
    setIsFinishing(false);

    recorder.ondataavailable = (ev: BlobEvent) => {
      if (ev.data && ev.data.size > 0) {
        chunksRef.current.push(ev.data);
      }
    };

    recorder.onerror = () => {
      clearTimers();
      stopOwnedTracks();
      recorderRef.current = null;
      finishingRef.current = false;
      setIsFinishing(false);
      setIsRecording(false);
      callbacksRef.current.onFinishRecording?.();
      setErrorMsg('Recording interrupted by browser media encoder.');
    };

    recorder.onstop = () => {
      clearTimers();
      stopOwnedTracks();
      recorderRef.current = null;
      finishingRef.current = false;
      setIsFinishing(false);
      setIsRecording(false);
      callbacksRef.current.onFinishRecording?.();

      const durationSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
      const finalMime = recorder.mimeType || mimeType || 'video/webm';
      const blob = new Blob(chunksRef.current, { type: finalMime });
      chunksRef.current = [];

      if (blob.size === 0) {
        setErrorMsg('Recorded clip was empty. Try interacting with the cube while recording.');
        return;
      }

      if (clipUrlRef.current) {
        URL.revokeObjectURL(clipUrlRef.current);
        clipUrlRef.current = null;
      }

      const url = URL.createObjectURL(blob);
      clipUrlRef.current = url;
      const filename = buildClipFilename(finalMime);
      const { width, height } = captureSizeRef.current;
      setRecordedClip({ url, filename, mimeType: finalMime, durationSec, width, height });
      triggerBlobDownload(url, filename);
    };

    // Start piece-by-piece drop-in intro right as frame 0 starts recording
    callbacksRef.current.onStartIntro?.();

    recorderRef.current = recorder;
    try {
      recorder.start(200);
    } catch {
      stopOwnedTracks();
      recorderRef.current = null;
      callbacksRef.current.onFinishRecording?.();
      setErrorMsg('Could not begin cube recording.');
      return;
    }

    setIsRecording(true);
    timerRef.current = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAtRef.current) / 1000));
    }, 250);
  }, [clearTimers, stopOwnedTracks]);

  const stopRecording = useCallback(
    (immediate = false) => {
      const rec = recorderRef.current;
      if (!rec || rec.state === 'inactive') {
        finalizeRecorderStop();
        return;
      }

      if (immediate) {
        finalizeRecorderStop();
        return;
      }

      if (finishingRef.current) return;
      finishingRef.current = true;
      setIsFinishing(true);

      // Play automatic piece-by-piece lift-out outro before sealing the video
      if (callbacksRef.current.onStartOutro) {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          finalizeRecorderStop();
        };
        outroFallbackRef.current = window.setTimeout(done, 12000);
        callbacksRef.current.onStartOutro(done);
      } else {
        finalizeRecorderStop();
      }
    },
    [finalizeRecorderStop]
  );

  const toggleRecording = useCallback(() => {
    if (finishingRef.current) return;
    if (isRecording) {
      stopRecording(false);
    } else {
      startRecording();
    }
  }, [isRecording, startRecording, stopRecording]);

  const downloadClip = useCallback(() => {
    if (!recordedClip) return;
    triggerBlobDownload(recordedClip.url, recordedClip.filename);
  }, [recordedClip]);

  const dismissClip = useCallback(() => {
    if (clipUrlRef.current) {
      URL.revokeObjectURL(clipUrlRef.current);
      clipUrlRef.current = null;
    }
    setRecordedClip(null);
  }, []);

  const dismissError = useCallback(() => {
    setErrorMsg(null);
  }, []);

  useEffect(() => {
    return () => {
      clearTimers();
      const rec = recorderRef.current;
      if (rec && rec.state !== 'inactive') {
        try {
          rec.onstop = null;
          rec.onerror = null;
          rec.stop();
        } catch {
          // ignore
        }
      }
      stopOwnedTracks();
      if (clipUrlRef.current) {
        URL.revokeObjectURL(clipUrlRef.current);
        clipUrlRef.current = null;
      }
    };
  }, [clearTimers, stopOwnedTracks]);

  return {
    isRecording,
    isFinishing,
    elapsedSec,
    recordedClip,
    errorMsg,
    startRecording,
    stopRecording,
    toggleRecording,
    downloadClip,
    dismissClip,
    dismissError,
  };
}
