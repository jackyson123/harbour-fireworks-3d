export function BurstIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <g stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
        {Array.from({ length: 12 }).map((_, i) => {
          const a = (i / 12) * Math.PI * 2;
          const r0 = 11;
          const r1 = i % 3 === 0 ? 27 : 22;
          return (
            <line
              key={i}
              x1={32 + Math.cos(a) * r0}
              y1={32 + Math.sin(a) * r0}
              x2={32 + Math.cos(a) * r1}
              y2={32 + Math.sin(a) * r1}
            />
          );
        })}
      </g>
      <g fill="currentColor">
        {Array.from({ length: 12 }).map((_, i) => {
          const a = (i / 12) * Math.PI * 2;
          const r1 = i % 3 === 0 ? 27 : 22;
          return <circle key={i} cx={32 + Math.cos(a) * r1} cy={32 + Math.sin(a) * r1} r={i % 3 === 0 ? 2.4 : 1.7} />;
        })}
        <circle cx="32" cy="32" r="5.4" />
      </g>
    </svg>
  );
}

export function BauhiniaIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="petal" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffe6f7" />
          <stop offset="55%" stopColor="#ff8ad4" />
          <stop offset="100%" stopColor="#ff4fa8" />
        </linearGradient>
      </defs>
      <g>
        {Array.from({ length: 5 }).map((_, i) => (
          <path
            key={i}
            d="M0,-4 C13,-16 15,-38 0,-46 C-15,-38 -13,-16 0,-4 Z"
            fill="url(#petal)"
            transform={`rotate(${i * 72} 32 32) translate(32 30)`}
            opacity="0.96"
          />
        ))}
      </g>
      <circle cx="32" cy="32" r="4.6" fill="#fff6fc" />
    </svg>
  );
}

export function PauseIcon() {
  return (
    <span className="pause-bars" aria-hidden="true">
      <span />
      <span />
    </span>
  );
}

export function PlayIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M8 5.5v13l11-6.5z" />
    </svg>
  );
}

export function SoundIcon({ muted }: { muted: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
      <path d="M4 9.5h3l4.5-3.6v12.2L7 14.5H4z" fill="currentColor" stroke="none" />
      {muted ? (
        <>
          <line x1="16" y1="9" x2="21" y2="15" />
          <line x1="21" y1="9" x2="16" y2="15" />
        </>
      ) : (
        <>
          <path d="M15.5 8.6a4.6 4.6 0 0 1 0 6.8" />
          <path d="M18.2 6.2a8 8 0 0 1 0 11.6" />
        </>
      )}
    </svg>
  );
}

export function RestartIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M20 12a8 8 0 1 1-2.34-5.66" />
      <path d="M20 4v4.5h-4.5" />
    </svg>
  );
}

export function HomeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 11.2 12 4l8 7.2" />
      <path d="M6.5 10.2V20h11v-9.8" />
    </svg>
  );
}

export function SparkIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2.5l1.9 5.7 5.7 1.9-5.7 1.9L12 17.7l-1.9-5.7L4.4 10l5.7-1.9z" />
    </svg>
  );
}
