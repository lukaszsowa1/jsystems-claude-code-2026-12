// @vitest-environment jsdom
// Component tests for the new case form (PRD 9.1, ADR-003 3.2). `fetch` is stubbed ONLY for our own
// /api/orders and /api/cases endpoints; the JSON bodies are verbatim captures from `npm run dev`
// (2026-12-04, GET /api/orders/{1,2,999999}, POST /api/cases validation failure). No model calls here.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CaseForm, type FormMeta } from '@/components/case-form/CaseForm';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const META: FormMeta = {
  businessDate: '2026-07-01',
  categories: [
    { value: 'laptop', label: 'Laptop' },
    { value: 'smartphone', label: 'Smartfon' },
    { value: 'tablet', label: 'Tablet' },
    { value: 'monitor', label: 'Monitor' },
    { value: 'headphones', label: 'Słuchawki' },
    { value: 'smartwatch', label: 'Smartwatch' },
    { value: 'router', label: 'Router' },
  ],
  reasonCategories: {
    complaint: [
      { value: 'battery issue', label: 'Problem z baterią' },
      { value: 'connectivity issues', label: 'Problemy z łącznością' },
      { value: 'damaged in transport', label: 'Uszkodzenie w transporcie' },
      { value: 'manufacturing defect', label: 'Wada fabryczna' },
      { value: 'performance issues', label: 'Problemy z wydajnością' },
      { value: 'screen defect', label: 'Wada ekranu' },
    ],
    return: [
      { value: 'changed mind', label: 'Zmiana decyzji' },
      { value: 'does not meet expectations', label: 'Nie spełnia oczekiwań' },
      { value: 'wrong item delivered', label: 'Dostarczono niewłaściwy produkt' },
    ],
  },
  maxUploadBytes: 10485760,
  acceptedTypes: ['image/jpeg', 'image/png', 'image/webp'],
};

const ORDER_1 = { orderId: 1, orderDate: '2024-07-12', status: 'completed', customer: { id: 681, name: 'Tomasz Larsen' }, items: [{ productId: 37, name: 'Pixelon Edge 27', category: 'smartphone', quantity: 1 }] };
const ORDER_2 = { orderId: 2, orderDate: '2024-07-25', status: 'completed', customer: { id: 410, name: 'Sofie Schmidt' }, items: [{ productId: 7, name: 'Nexon Tab S8', category: 'tablet', quantity: 1 }, { productId: 33, name: 'Iberia Go 3', category: 'headphones', quantity: 1 }] };
const NOT_FOUND = { error: { code: 'ORDER_NOT_FOUND', message: 'Nie znaleziono zamówienia 999999' } };
const VALIDATION_400 = { error: { code: 'VALIDATION_FAILED', message: 'Formularz zawiera błędy', fields: { purchaseDate: 'Data zakupu nie może być późniejsza niż data bieżąca (2026-07-01)', description: 'Opis jest wymagany dla reklamacji', photo: 'Dodaj zdjęcie' } } };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

let fetchMock: ReturnType<typeof vi.fn>;
function stubFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => Promise.resolve(handler(String(input), init)));
  vi.stubGlobal('fetch', fetchMock);
}
const ordersHandler = (url: string) => {
  if (url.endsWith('/api/orders/1')) return json(ORDER_1);
  if (url.endsWith('/api/orders/2')) return json(ORDER_2);
  return json(NOT_FOUND, 404);
};
const isPost = ([, init]: unknown[]) => (init as RequestInit | undefined)?.method === 'POST';

const png = (name = 'laptop-1.png', size = 100, type = 'image/png') => new File([new Uint8Array(size)], name, { type });
const typeInto = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

beforeEach(() => {
  push.mockReset();
  stubFetch(ordersHandler);
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('CaseForm', () => {
  it('renders the PRD 9.1 fields in a single column with Polish labels', () => {
    render(<CaseForm meta={META} />);
    for (const label of ['Numer zamówienia', 'Powód zgłoszenia', 'Kategoria sprzętu', 'Model', 'Data zakupu', 'Opis', 'Zdjęcie urządzenia']) {
      expect(screen.getByLabelText(new RegExp(label))).toBeInTheDocument();
    }
    expect(screen.getByRole('radio', { name: 'Reklamacja' })).toBeChecked();
    expect(screen.getByText('Podaj numer zamówienia, aby wczytać dane (opcjonalnie)')).toBeInTheDocument();
    expect(screen.getByLabelText(/Data zakupu/)).toHaveAttribute('max', '2026-07-01');
    expect(screen.getByLabelText(/Zdjęcie urządzenia/)).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp');
    expect(screen.getByText('wymagane')).toBeInTheDocument();
    expect(screen.getByText('0/2000')).toBeInTheDocument();
  });

  it('clears an incompatible reason when switching Reklamacja to Zwrot and shows 3 return options', () => {
    render(<CaseForm meta={META} />);
    const reason = screen.getByLabelText(/Powód zgłoszenia/) as HTMLSelectElement;
    typeInto(reason, 'battery issue');
    expect(reason.value).toBe('battery issue');
    fireEvent.click(screen.getByRole('radio', { name: 'Zwrot' }));
    expect(reason.value).toBe('');
    expect(within(reason).getAllByRole('option').filter((o) => (o as HTMLOptionElement).value !== '')).toHaveLength(3);
    expect(screen.queryByText('wymagane')).not.toBeInTheDocument();
  });

  it('complaint description of 9 spaces + 1 char shows the required message; a return without description is valid', async () => {
    render(<CaseForm meta={META} />);
    const description = screen.getByLabelText(/Opis/);
    typeInto(description, `${' '.repeat(9)}x`);
    fireEvent.blur(description);
    expect(await screen.findByText('Opis jest wymagany dla reklamacji')).toBeInTheDocument();
    expect(description).toHaveAttribute('aria-invalid', 'true');
    fireEvent.click(screen.getByRole('radio', { name: 'Zwrot' }));
    typeInto(description, '');
    fireEvent.blur(description);
    expect(screen.queryByText('Opis jest wymagany dla reklamacji')).not.toBeInTheDocument();
  });

  it('counts description characters as n/2000', () => {
    render(<CaseForm meta={META} />);
    typeInto(screen.getByLabelText(/Opis/), 'Bateria nie trzyma');
    expect(screen.getByText('18/2000')).toBeInTheDocument();
  });

  it('future purchase date shows the AC-04 text with the business date', () => {
    render(<CaseForm meta={META} />);
    const date = screen.getByLabelText(/Data zakupu/);
    typeInto(date, '2026-07-02');
    fireEvent.blur(date);
    expect(screen.getByText('Data zakupu nie może być późniejsza niż data bieżąca (2026-07-01)')).toBeInTheDocument();
    typeInto(date, '2026-07-01');
    fireEvent.blur(date);
    expect(screen.queryByText(/nie może być późniejsza/)).not.toBeInTheDocument();
  });

  it('ignores non-digit input in the order number and shows the schema message', () => {
    render(<CaseForm meta={META} />);
    const order = screen.getByLabelText(/Numer zamówienia/) as HTMLInputElement;
    typeInto(order, '12a');
    expect(order.value).toBe('');
    expect(screen.getByText('Numer zamówienia może mieć od 1 do 9 cyfr')).toBeInTheDocument();
    typeInto(order, '12');
    expect(order.value).toBe('12');
    expect(screen.queryByText('Numer zamówienia może mieć od 1 do 9 cyfr')).not.toBeInTheDocument();
  });

  describe('photo', () => {
    it('rejects .gif with the format error and keeps no file', () => {
      render(<CaseForm meta={META} />);
      fireEvent.change(screen.getByLabelText(/Zdjęcie urządzenia/), { target: { files: [png('anim.gif', 100, 'image/gif')] } });
      expect(screen.getByText('Dozwolone formaty: JPEG, PNG, WebP')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Usuń zdjęcie' })).not.toBeInTheDocument();
    });

    it('rejects 10 MB + 1 byte with the size error', () => {
      render(<CaseForm meta={META} />);
      fireEvent.change(screen.getByLabelText(/Zdjęcie urządzenia/), { target: { files: [png('big.png', 10 * 1024 * 1024 + 1)] } });
      expect(screen.getByText('Plik przekracza limit 10 MB')).toBeInTheDocument();
    });

    it('accepts laptop-1.png, previews it and revokes the object URL on remove', () => {
      render(<CaseForm meta={META} />);
      fireEvent.change(screen.getByLabelText(/Zdjęcie urządzenia/), { target: { files: [png('laptop-1.png', 10 * 1024 * 1024)] } });
      expect(screen.getByRole('img', { name: 'Podgląd zdjęcia' })).toHaveAttribute('src', 'blob:preview');
      fireEvent.click(screen.getByRole('button', { name: 'Usuń zdjęcie' }));
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview');
      expect(screen.queryByRole('img', { name: 'Podgląd zdjęcia' })).not.toBeInTheDocument();
    });

    it('accepts a dropped file', () => {
      render(<CaseForm meta={META} />);
      fireEvent.drop(screen.getByTestId('photo-dropzone'), { dataTransfer: { files: [png('laptop-1.png')] } });
      expect(screen.getByRole('img', { name: 'Podgląd zdjęcia' })).toBeInTheDocument();
    });
  });

  describe('order lookup', () => {
    it('shows the summary card (date, Polish status, customer, products) on blur', async () => {
      render(<CaseForm meta={META} />);
      const order = screen.getByLabelText(/Numer zamówienia/);
      typeInto(order, '1');
      fireEvent.blur(order);
      expect(await screen.findByText(/Tomasz Larsen/)).toBeInTheDocument();
      expect(screen.getByText(/2024-07-12/, { selector: 'dd' })).toBeInTheDocument();
      expect(screen.getByText(/zrealizowane/)).toBeInTheDocument();
      expect(screen.getByText(/Pixelon Edge 27/, { selector: 'li' })).toBeInTheDocument();
      expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/orders/1');
    });

    it('looks up on Enter without submitting the form', async () => {
      render(<CaseForm meta={META} />);
      const order = screen.getByLabelText(/Numer zamówienia/);
      typeInto(order, '1');
      fireEvent.keyDown(order, { key: 'Enter' });
      expect(await screen.findByText(/Tomasz Larsen/)).toBeInTheDocument();
      expect(fetchMock.mock.calls.some(isPost)).toBe(false);
    });

    it('shows "Nie znaleziono zamówienia <n>" for a missing order', async () => {
      render(<CaseForm meta={META} />);
      const order = screen.getByLabelText(/Numer zamówienia/);
      typeInto(order, '999999');
      fireEvent.blur(order);
      expect(await screen.findByText('Nie znaleziono zamówienia 999999')).toBeInTheDocument();
    });

    it('prefills only EMPTY category/model/date and warns on a differing filled field without overwriting', async () => {
      render(<CaseForm meta={META} />);
      typeInto(screen.getByLabelText(/Kategoria sprzętu/), 'laptop');
      const order = screen.getByLabelText(/Numer zamówienia/);
      typeInto(order, '1');
      fireEvent.blur(order);
      await screen.findByText(/Tomasz Larsen/);
      expect((screen.getByLabelText(/Kategoria sprzętu/) as HTMLSelectElement).value).toBe('laptop');
      expect((screen.getByLabelText(/^Model/) as HTMLInputElement).value).toBe('Pixelon Edge 27');
      expect((screen.getByLabelText(/Data zakupu/) as HTMLInputElement).value).toBe('2024-07-12');
      expect(screen.getByText('Kategoria: formularz „Laptop”, zamówienie „Smartfon” — zostaną użyte dane z zamówienia')).toBeInTheDocument();
    });

    it('clears stale "required" errors on fields the prefill just filled', async () => {
      render(<CaseForm meta={META} />);
      fireEvent.blur(screen.getByLabelText(/^Model/));
      expect(screen.getByText('Podaj nazwę modelu')).toBeInTheDocument();
      const order = screen.getByLabelText(/Numer zamówienia/);
      typeInto(order, '1');
      fireEvent.blur(order);
      await screen.findByText(/Tomasz Larsen/);
      expect(screen.queryByText('Podaj nazwę modelu')).not.toBeInTheDocument();
    });

    it('multi-product order shows a required radio list and prefills after a choice', async () => {
      render(<CaseForm meta={META} />);
      const order = screen.getByLabelText(/Numer zamówienia/);
      typeInto(order, '2');
      fireEvent.blur(order);
      const group = await screen.findByRole('group', { name: /Produkt z zamówienia/ });
      expect(within(group).getAllByRole('radio')).toHaveLength(2);
      fireEvent.click(within(group).getByRole('radio', { name: /Iberia Go 3/ }));
      expect((screen.getByLabelText(/^Model/) as HTMLInputElement).value).toBe('Iberia Go 3');
      expect((screen.getByLabelText(/Kategoria sprzętu/) as HTMLSelectElement).value).toBe('headphones');
    });

    it('multi-product order blocks submit until a product is chosen', async () => {
      render(<CaseForm meta={META} />);
      const order = screen.getByLabelText(/Numer zamówienia/);
      typeInto(order, '2');
      fireEvent.blur(order);
      await screen.findByRole('group', { name: /Produkt z zamówienia/ });
      fireEvent.click(screen.getByRole('button', { name: 'Przeanalizuj zgłoszenie' }));
      expect(await screen.findByText('Wybierz produkt z zamówienia')).toBeInTheDocument();
      expect(fetchMock.mock.calls.some(isPost)).toBe(false);
    });

    it('aborts the previous lookup when a new one starts', async () => {
      const signals: AbortSignal[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn((url: string, init?: RequestInit) => {
          signals.push(init!.signal!);
          return new Promise<Response>((resolve, reject) => {
            init!.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
            if (url.endsWith('/2')) resolve(json(ORDER_2));
          });
        }),
      );
      render(<CaseForm meta={META} />);
      const order = screen.getByLabelText(/Numer zamówienia/);
      typeInto(order, '1');
      fireEvent.blur(order);
      typeInto(order, '2');
      fireEvent.blur(order);
      expect(signals[0]!.aborted).toBe(true);
      expect(await screen.findByRole('group', { name: /Produkt z zamówienia/ })).toBeInTheDocument();
    });
  });

  describe('submit', () => {
    function fillValid() {
      typeInto(screen.getByLabelText(/Powód zgłoszenia/), 'battery issue');
      typeInto(screen.getByLabelText(/Kategoria sprzętu/), 'laptop');
      typeInto(screen.getByLabelText(/^Model/), 'Zephyr 14');
      typeInto(screen.getByLabelText(/Data zakupu/), '2025-01-10');
      typeInto(screen.getByLabelText(/Opis/), 'Bateria rozładowuje się w godzinę');
      fireEvent.change(screen.getByLabelText(/Zdjęcie urządzenia/), { target: { files: [png()] } });
    }

    it('shows all required-field errors and does not send when empty (photo error text included)', async () => {
      render(<CaseForm meta={META} />);
      fireEvent.click(screen.getByRole('button', { name: 'Przeanalizuj zgłoszenie' }));
      expect(await screen.findByText('Wybierz powód zgłoszenia')).toBeInTheDocument();
      expect(screen.getByText('Wybierz kategorię sprzętu')).toBeInTheDocument();
      expect(screen.getByText('Podaj nazwę modelu')).toBeInTheDocument();
      expect(screen.getByText('Podaj datę zakupu')).toBeInTheDocument();
      expect(screen.getByText('Opis jest wymagany dla reklamacji')).toBeInTheDocument();
      expect(screen.getByText('Dodaj zdjęcie urządzenia')).toBeInTheDocument();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('sends multipart form data, disables the button while pending and navigates on success', async () => {
      let resolvePost!: (r: Response) => void;
      stubFetch((url, init) => (init?.method === 'POST' ? (new Promise<Response>((r) => (resolvePost = r)) as unknown as Response) : ordersHandler(url)));
      render(<CaseForm meta={META} />);
      fillValid();
      const submit = screen.getByRole('button', { name: 'Przeanalizuj zgłoszenie' });
      fireEvent.click(submit);
      await waitFor(() => expect(submit).toBeDisabled());
      fireEvent.click(submit);
      const posts = fetchMock.mock.calls.filter(isPost);
      expect(posts).toHaveLength(1);
      expect(posts[0]![0]).toBe('/api/cases');
      const body = (posts[0]![1] as RequestInit).body as FormData;
      expect(body).toBeInstanceOf(FormData);
      expect(body.get('type')).toBe('complaint');
      expect(body.get('reasonCategory')).toBe('battery issue');
      expect(body.get('category')).toBe('laptop');
      expect(body.get('model')).toBe('Zephyr 14');
      expect(body.get('purchaseDate')).toBe('2025-01-10');
      expect(body.get('photo')).toBeInstanceOf(File);
      resolvePost(json({ caseId: 42, caseNumber: 'C-0042', ruleResults: {}, orderWarnings: [], panelWarning: null }, 201));
      await waitFor(() => expect(push).toHaveBeenCalledWith('/cases/42'));
    });

    it('maps server 400 field errors under the fields and keeps the values', async () => {
      stubFetch((url, init) => (init?.method === 'POST' ? json(VALIDATION_400, 400) : ordersHandler(url)));
      render(<CaseForm meta={META} />);
      fillValid();
      fireEvent.click(screen.getByRole('button', { name: 'Przeanalizuj zgłoszenie' }));
      expect(await screen.findByText('Dodaj zdjęcie')).toBeInTheDocument();
      expect(screen.getByText('Opis jest wymagany dla reklamacji')).toBeInTheDocument();
      expect(screen.getByText(/Data zakupu nie może być późniejsza/)).toBeInTheDocument();
      expect((screen.getByLabelText(/^Model/) as HTMLInputElement).value).toBe('Zephyr 14');
      expect(screen.getByRole('button', { name: 'Przeanalizuj zgłoszenie' })).toBeEnabled();
      expect(push).not.toHaveBeenCalled();
    });

    it('shows other errors in an alert at the top', async () => {
      stubFetch((url, init) =>
        init?.method === 'POST' ? json({ error: { code: 'INTERNAL_ERROR', message: 'Wystąpił nieoczekiwany błąd. Spróbuj ponownie.' } }, 500) : ordersHandler(url),
      );
      render(<CaseForm meta={META} />);
      fillValid();
      fireEvent.click(screen.getByRole('button', { name: 'Przeanalizuj zgłoszenie' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Wystąpił nieoczekiwany błąd. Spróbuj ponownie.');
      expect(screen.getByRole('button', { name: 'Przeanalizuj zgłoszenie' })).toBeEnabled();
    });
  });
});
