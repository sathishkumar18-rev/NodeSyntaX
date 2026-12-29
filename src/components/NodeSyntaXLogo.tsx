import { useId } from 'react';

interface NodeSyntaXLogoProps {
  size?: number;
  className?: string;
  variant?: 'default' | 'black' | 'white';
}

export function NodeSyntaXLogo({
  size = 26,
  className = '',
  variant = 'default',
}: NodeSyntaXLogoProps) {
  const filterId = useId();
  const isFlat = variant === 'black' || variant === 'white';
  const strokeColor = variant === 'black' ? '#000000' : variant === 'white' ? '#ffffff' : 'var(--wf-terminal)';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {!isFlat && (
        <defs>
          <filter id={filterId} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="0.85" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
      )}
      {!isFlat && <rect width="28" height="28" fill="#000000" />}
      <g
        filter={isFlat ? undefined : `url(#${filterId})`}
        stroke={strokeColor}
        strokeWidth={isFlat ? '2.8' : '2.6'}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M10.6 14H13.6L18.3 9.43M13.6 14L18.3 18.57" />
        <circle cx="7.4" cy="14" r="3.2" fill={strokeColor} />
        <circle cx="20.6" cy="7.2" r="3.2" fill={strokeColor} />
        <circle cx="20.6" cy="20.8" r="3.2" fill={strokeColor} />
      </g>
    </svg>
  );
}
