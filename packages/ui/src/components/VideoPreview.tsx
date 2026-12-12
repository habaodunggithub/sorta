import {
  useId,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { Icon } from './Icon';

const SKIP_SECONDS = 5;

const clock = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** A play or pause sign cut from glass, centred on the button it sits on. */
function GlassSign({ paused }: { paused: boolean }) {
  const fill = useId();
  return (
    <svg className="playglyph" viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id={fill} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--glyph-light)' }} stopOpacity="0.92" />
          <stop offset="0.55" style={{ stopColor: 'var(--glyph-deep)' }} stopOpacity="0.82" />
          <stop offset="1" style={{ stopColor: 'var(--glyph-light)' }} stopOpacity="0.95" />
        </linearGradient>
      </defs>
      <g fill={`url(#${fill})`} stroke="#ffffff" strokeOpacity="0.95" strokeWidth="1.2">
        {paused ? (
          // Its box is a little right of centre, as a triangle's weight is on the left.
          <path d="M10 8.4c0-2 2.2-3.2 3.9-2.2l11.2 7.6c1.5 1 1.5 3.4 0 4.4l-11.2 7.6c-1.7 1-3.9-.2-3.9-2.2z" />
        ) : (
          <>
            <rect x="8.5" y="6.5" width="6" height="19" rx="2.6" />
            <rect x="17.5" y="6.5" width="6" height="19" rx="2.6" />
          </>
        )}
      </g>
    </svg>
  );
}

interface Props {
  url: string;
  /** Shown until the video is played. Android draws a grey button without one. */
  poster?: string;
  /** For zoom and pan in a dialog. */
  frame?: HTMLAttributes<HTMLDivElement>;
  /** Laid over the picture. */
  children?: ReactNode;
  onError: () => void;
  onResolution?: (resolution: string) => void;
}

/**
 * The picture in its frame, with the controls underneath so that nothing covers
 * it. Nothing starts by itself.
 */
export function VideoPreview({ url, poster, frame, children, onError, onResolution }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const started = useRef(false);
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);

  const loaded = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const element = e.currentTarget;
    // Sound without a picture: this computer cannot decode the video track.
    if (!element.videoWidth) return onError();
    setDuration(Number.isFinite(element.duration) ? element.duration : 0);
    onResolution?.(`${element.videoWidth} × ${element.videoHeight}`);
  };

  const seek = (seconds: number) => {
    const element = video.current!;
    const target = Math.max(0, Math.min(duration, seconds));
    started.current = true;
    element.currentTime = target;
    setTime(target);
  };

  const toggle = () => {
    const element = video.current!;
    if (!element.paused) return element.pause();
    // The first frame shown before playing is a little way in.
    if (!started.current || element.ended) element.currentTime = 0;
    started.current = true;
    element.muted = muted;
    // Removing the card while it starts is not a failure.
    element.play().catch((error: Error) => error.name === 'NotSupportedError' && onError());
  };

  const played = duration ? (time / duration) * 100 : 0;

  return (
    <>
      <div className="preview" {...frame}>
        <video
          ref={video}
          src={`${url}#t=0.1`}
          poster={poster}
          preload="metadata"
          muted
          playsInline
          onError={onError}
          onLoadedMetadata={loaded}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={(e) => started.current && setTime(e.currentTarget.currentTime)}
        />
        {children}
      </div>
      {/* Using the controls must never drag the card. */}
      <div className="videobar" onPointerDown={(e) => e.stopPropagation()}>
        <div className="videoseek">
          <span>{clock(time)}</span>
          <input
            type="range"
            aria-label="Seek"
            min={0}
            max={duration || 1}
            step={0.1}
            value={time}
            style={{ '--played': `${played}%` } as CSSProperties}
            onChange={(e) => seek(Number(e.target.value))}
            // Arrows go back to deciding once the mouse lets go.
            onPointerUp={(e) => e.currentTarget.blur()}
          />
          <span>{clock(duration)}</span>
          <button
            type="button"
            className="iconbtn mutebtn"
            aria-label={muted ? 'Unmute' : 'Mute'}
            title={muted ? 'Unmute' : 'Mute'}
            aria-pressed={muted}
            onClick={() => {
              setMuted(!muted);
              if (started.current) video.current!.muted = !muted;
            }}
          >
            <Icon name={muted ? 'muted' : 'sound'} />
          </button>
        </div>
        <div className="videokeys">
          <button
            type="button"
            className="iconbtn"
            aria-label="Back 5 seconds"
            title="Back 5 seconds"
            onClick={() => seek(video.current!.currentTime - SKIP_SECONDS)}
          >
            <Icon name="back5" />
          </button>
          <button
            type="button"
            className="play"
            aria-label={playing ? 'Pause video' : 'Play video'}
            onClick={toggle}
          >
            <GlassSign paused={!playing} />
          </button>
          <button
            type="button"
            className="iconbtn"
            aria-label="Forward 5 seconds"
            title="Forward 5 seconds"
            onClick={() => seek(video.current!.currentTime + SKIP_SECONDS)}
          >
            <Icon name="forward5" />
          </button>
        </div>
      </div>
    </>
  );
}
