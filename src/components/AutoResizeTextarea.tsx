import React, { useLayoutEffect, useRef } from 'react';

interface AutoResizeTextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  minRows?: number;
  value: string;
}

export function AutoResizeTextarea({
  minRows = 3,
  value,
  className = '',
  onKeyDown,
  style,
  ...rest
}: AutoResizeTextareaProps) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value, minRows]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && e.shiftKey) {
      e.stopPropagation();
    }
    onKeyDown?.(e);
  };

  return (
    <textarea
      {...rest}
      ref={ref}
      rows={minRows}
      value={value}
      onKeyDown={handleKeyDown}
      className={`overflow-hidden ${className}`}
      style={style}
    />
  );
}
