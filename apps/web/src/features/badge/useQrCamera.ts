import { useEffect, useRef } from 'react';

import { badgeTokenFrom, createQrDetector } from './badgeToken.js';

/**
 * Stage 28.4: reads badge codes from the camera while `active` is true (the page «Бейдж и QR»). Where the browser cannot read codes
 * or the camera is refused, `onProblem` says so and the person types the code or uses a scanner instead.
 */
export function useQrCamera(active: boolean, onToken: (token: string) => void, onProblem: (reason: 'unsupported' | 'camera') => void, scanMs = 400) {
  const video = useRef<HTMLVideoElement>(null);
  const handlers = useRef({ onToken, onProblem });
  handlers.current = { onToken, onProblem };

  useEffect(() => {
    if (!active) return undefined;
    const detector = createQrDetector();
    if (!detector || !navigator.mediaDevices?.getUserMedia) { handlers.current.onProblem('unsupported'); return undefined; }
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;
    let stopped = false;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then(async (opened) => {
      if (stopped) { opened.getTracks().forEach((track) => track.stop()); return; }
      stream = opened;
      if (video.current) { video.current.srcObject = opened; await video.current.play().catch(() => undefined); }
      timer = setInterval(() => {
        if (!video.current) return;
        void detector.detect(video.current).then((codes) => {
          const found = codes.map((code) => badgeTokenFrom(code.rawValue)).find(Boolean);
          if (found && !stopped) handlers.current.onToken(found);
        }).catch(() => undefined);
      }, scanMs);
    }).catch(() => { if (!stopped) handlers.current.onProblem('camera'); });
    return () => { stopped = true; if (timer) clearInterval(timer); stream?.getTracks().forEach((track) => track.stop()); };
  }, [active, scanMs]);

  return video;
}
