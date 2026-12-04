'use client';

import Image from 'next/image';
import { useState } from 'react';
import type { ImageAnalysis } from '@/domain/types';
import { Dialog } from '@/components/ui/Dialog';

const YES_NO: Record<string, string> = { yes: 'tak', no: 'nie', unsure: 'niepewne', uncertain: 'niepewne', not_visible: 'niewidoczne' };
const CONFIDENCE: Record<string, string> = { low: 'niska', medium: 'średnia', high: 'wysoka' };
const DAMAGE: Record<string, string> = {
  crack: 'pęknięcie',
  scratch: 'rysa',
  dent: 'wgniecenie',
  liquid_marks: 'ślady cieczy',
  burn: 'przypalenie',
  broken_part: 'złamana część',
  screen_defect: 'wada ekranu',
  swelling: 'spuchnięcie',
  other: 'inne',
};
const CAUSE: Record<string, string> = {
  manufacturing_defect: 'wada fabryczna',
  wear: 'zużycie',
  drop_or_impact: 'upadek lub uderzenie',
  liquid: 'zalanie',
  misuse: 'niewłaściwe użytkowanie',
  unknown: 'nieznana',
};

const bool = (v: boolean) => (v ? 'tak' : 'nie');
const text = (v: string) => (v === 'not_visible' ? 'niewidoczne' : v);

export function imageFields(analysis: ImageAnalysis): [string, string][] {
  if (analysis.kind === 'complaint') {
    const r = analysis.result;
    return [
      ['Urządzenie widoczne', bool(r.deviceVisible)],
      ['Zgodność z kategorią', YES_NO[r.deviceMatchesCategory]],
      ['Uszkodzenie widoczne', bool(r.damageVisible)],
      ['Rodzaje uszkodzeń', r.damageTypes.length ? r.damageTypes.map((d) => DAMAGE[d]).join(', ') : 'brak'],
      ['Miejsce uszkodzenia', text(r.damageLocation)],
      ['Prawdopodobna przyczyna', CAUSE[r.likelyCause]],
      ['Zdjęcie pokazuje zgłoszony problem', YES_NO[r.showsReportedProblem]],
      ['Obserwacje', r.observations],
      ['Pewność oceny', CONFIDENCE[r.assessmentConfidence]],
    ];
  }
  const r = analysis.result;
  return [
    ['Urządzenie widoczne', bool(r.deviceVisible)],
    ['Zgodność z kategorią', YES_NO[r.deviceMatchesCategory]],
    ['Ślady użytkowania', bool(r.signsOfUse)],
    ['Szczegóły śladów użytkowania', r.signsOfUseDetails || 'brak'],
    ['Uszkodzenie widoczne', bool(r.damageVisible)],
    ['Kompletność', YES_NO[r.completeness]],
    ['Oryginalne opakowanie', YES_NO[r.originalPackaging]],
    ['Stan do odsprzedaży', YES_NO[r.resaleCondition]],
    ['Obserwacje', r.observations],
    ['Pewność oceny', CONFIDENCE[r.assessmentConfidence]],
  ];
}

export function ImageSection({ caseId, analysis }: { caseId: number; analysis: ImageAnalysis | null }) {
  const [open, setOpen] = useState(false);
  const src = `/api/cases/${caseId}/image`;
  return (
    <section aria-labelledby="panel-image">
      <h3 id="panel-image" className="mb-2 text-sm font-bold uppercase tracking-badge text-text-muted">
        Zdjęcie
      </h3>
      <button type="button" aria-label="Powiększ zdjęcie" onClick={() => setOpen(true)} className="block rounded-sm border border-border-default">
        <Image src={src} alt="Miniatura zdjęcia zgłoszenia" width={160} height={120} unoptimized className="h-[120px] w-[160px] rounded-sm object-cover" />
      </button>
      {analysis ? (
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          {imageFields(analysis).map(([name, value]) => (
            <div key={name} className="contents">
              <dt className="text-text-muted">{name}</dt>
              <dd className="text-text-secondary">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-2 text-sm text-text-muted">Brak analizy zdjęcia.</p>
      )}
      {open ? (
        <Dialog title="Zdjęcie zgłoszenia" wide onClose={() => setOpen(false)}>
          <Image src={src} alt="Zdjęcie zgłoszenia" width={900} height={700} unoptimized className="mx-auto h-auto max-h-[70vh] w-auto rounded-sm" />
          <div className="mt-4 flex justify-end">
            <button type="button" className="rounded-(--radius-full) border border-border-brand-subtle px-5 py-2 text-sm font-bold text-brand-primary" onClick={() => setOpen(false)}>
              Zamknij
            </button>
          </div>
        </Dialog>
      ) : null}
    </section>
  );
}
