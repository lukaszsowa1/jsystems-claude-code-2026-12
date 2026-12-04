/** Inline field error, linked from the control with aria-describedby. */
export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1 text-sm text-brand-error">
      {message}
    </p>
  );
}
