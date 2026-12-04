// Centred note for system events such as a corrected purchase date or a new Jev run (ADR-003 3.4).
export function SystemNote({ text }: { text: string }) {
  return (
    <div role="note" className="my-3 flex justify-center">
      <p className="max-w-[80%] rounded-(--radius-full) bg-background-muted/50 px-4 py-1 text-center text-sm text-text-secondary">{text}</p>
    </div>
  );
}
