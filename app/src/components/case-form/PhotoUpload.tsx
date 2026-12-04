'use client';

import { useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { FieldError } from './FieldError';

export function PhotoUpload({
  file,
  previewUrl,
  error,
  accept,
  onSelect,
  onRemove,
}: {
  file: File | null;
  previewUrl: string | null;
  error?: string;
  accept: string;
  onSelect: (file: File) => void;
  onRemove: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  return (
    <div>
      <label htmlFor="photo" className="mb-1 block text-sm font-semibold text-text-strong">
        Zdjęcie urządzenia <span className="text-brand-error">*</span>
      </label>
      <input
        ref={inputRef}
        id="photo"
        type="file"
        accept={accept}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? 'error-photo' : undefined}
        className="sr-only"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          if (picked) onSelect(picked);
          e.target.value = '';
        }}
      />
      {file && previewUrl ? (
        <div className="flex items-center gap-4 rounded-sm border border-border-default p-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- blob: preview, not optimisable */}
          <img src={previewUrl} alt="Podgląd zdjęcia" className="size-24 rounded-xs object-cover" />
          <div className="min-w-0 flex-1 text-sm text-text-secondary">
            <p className="truncate font-semibold">{file.name}</p>
            <p>{(file.size / 1024 / 1024).toFixed(2)} MB</p>
          </div>
          <Button variant="outline" onClick={onRemove}>
            Usuń zdjęcie
          </Button>
        </div>
      ) : (
        <div
          data-testid="photo-dropzone"
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) onSelect(dropped);
          }}
          className={`flex flex-col items-center gap-3 rounded-sm border-2 border-dashed px-6 py-8 text-center text-md text-text-secondary ${
            dragging ? 'border-brand-primary bg-background-primary-subtle' : error ? 'border-brand-error' : 'border-border-brand-subtle'
          }`}
        >
          <p>Przeciągnij zdjęcie tutaj lub</p>
          <Button variant="outline" onClick={() => inputRef.current?.click()}>
            Wybierz plik
          </Button>
          <p className="text-sm text-text-muted">JPEG, PNG lub WebP, do 10 MB</p>
        </div>
      )}
      <FieldError id="error-photo" message={error} />
    </div>
  );
}
