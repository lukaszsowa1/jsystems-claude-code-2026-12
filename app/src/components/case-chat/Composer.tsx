'use client';

// Message composer in the style of the brand search bar: white, 14 px radius, strong shadow, maroon pill (ADR-003 3.7).
import type { KeyboardEvent } from 'react';
import { Button } from '@/components/ui/Button';

export function Composer({
  value,
  onChange,
  onSubmit,
  onStop,
  disabled,
  streaming,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  disabled: boolean;
  streaming: boolean;
  placeholder: string;
}) {
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      onSubmit();
    }
  };

  return (
    <form
      className="flex items-end gap-3 rounded-(--radius-input) bg-background-default p-3 shadow-search"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <textarea
        aria-label="Wiadomość do asystenta"
        rows={2}
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        className="max-h-40 min-h-12 flex-1 resize-none bg-transparent px-2 py-1 text-md outline-none disabled:cursor-not-allowed disabled:text-text-muted"
      />
      {streaming ? (
        <Button variant="outline" onClick={onStop}>
          Zatrzymaj
        </Button>
      ) : (
        <Button type="submit" disabled={disabled || value.trim() === ""}>
          Wyślij
        </Button>
      )}
    </form>
  );
}
