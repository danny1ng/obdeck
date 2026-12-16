import type { Inspection, InspectionInput } from '@obdeck/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/api-error';
import { Draft } from './draft';

const stored: Inspection = {
  id: '019b0000-0000-7000-8000-000000000001',
  vehicleId: '019b0000-0000-7000-8000-000000000002',
  status: 'draft',
  startedAt: '2026-12-16T10:00:00.000Z',
  mileageKm: null,
  complaint: null,
  conclusion: null,
  measurements: [],
  diagnosis: null,
  revision: 1,
  updatedAt: '2026-12-16T10:00:00.000Z',
};

/** Stands in for the API and answers each request when the test says so. */
function open() {
  const requests: {
    readonly input: InspectionInput;
    readonly answer: (revision: number) => void;
    readonly fail: (error: unknown) => void;
  }[] = [];
  const save = (input: InspectionInput) =>
    new Promise<Inspection>((resolve, reject) => {
      requests.push({
        input,
        answer: (revision) => {
          const { baseRevision: _, ...content } = input;
          resolve({ ...stored, ...content, revision });
        },
        fail: reject,
      });
    });
  const draft = new Draft(stored, save);
  return { draft, requests };
}

const settle = () => vi.advanceTimersByTimeAsync(0);
const conflictWith = (current: Inspection) =>
  new ApiError(409, { title: '', status: 409, code: 'outdated_revision', current });

describe('Draft', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('saves once, a second after the last change', async () => {
    const { draft, requests } = open();
    draft.change({ complaint: 'Star' });
    await vi.advanceTimersByTimeAsync(900);
    draft.change({ complaint: 'Starts slowly' });
    expect(draft.status()).toBe('unsaved');
    await vi.advanceTimersByTimeAsync(900);
    expect(requests).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(100);
    expect(requests).toHaveLength(1);
    expect(requests[0]!.input).toMatchObject({
      complaint: 'Starts slowly',
      baseRevision: 1,
    });
    expect(draft.status()).toBe('saving');
    requests[0]!.answer(2);
    await settle();
    expect(draft.status()).toBe('saved');
  });

  it('never sends two requests at once and bases the next one on the answer', async () => {
    const { draft, requests } = open();
    draft.change({ mileageKm: 1 });
    draft.flush();
    draft.change({ mileageKm: 2 });
    draft.flush();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(requests).toHaveLength(1);

    requests[0]!.answer(2);
    await settle();
    expect(draft.status()).toBe('saving');
    expect(requests[1]!.input).toMatchObject({ mileageKm: 2, baseRevision: 2 });
    requests[1]!.answer(3);
    await settle();
    expect(draft.status()).toBe('saved');
    expect(requests).toHaveLength(2);
  });

  it.each([new ApiError(0), new ApiError(503), new ApiError(429)])(
    'tries again after a temporary failure: %s',
    async (error) => {
      const { draft, requests } = open();
      draft.change({ mileageKm: 1 });
      draft.flush();
      requests[0]!.fail(error);
      await settle();
      expect(draft.status()).toBe('retrying');

      await vi.advanceTimersByTimeAsync(5_000);
      expect(requests[1]!.input).toEqual(requests[0]!.input);
      requests[1]!.answer(2);
      await settle();
      expect(draft.status()).toBe('saved');
    },
  );

  it('stops at a conflict until one version is chosen', async () => {
    const { draft, requests } = open();
    draft.change({ conclusion: 'Mine' });
    draft.flush();
    requests[0]!.fail(conflictWith({ ...stored, conclusion: 'Theirs', revision: 7 }));
    await settle();
    expect(draft.status()).toBe('conflict');
    expect(draft.theirs()?.conclusion).toBe('Theirs');

    draft.change({ mileageKm: 5 });
    draft.flush();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(requests).toHaveLength(1);

    draft.keepMine();
    expect(requests[1]!.input).toMatchObject({
      conclusion: 'Mine',
      mileageKm: 5,
      baseRevision: 7,
    });
  });

  it('can continue with the other version', async () => {
    const { draft, requests } = open();
    draft.change({ conclusion: 'Mine' });
    draft.flush();
    requests[0]!.fail(conflictWith({ ...stored, conclusion: 'Theirs', revision: 7 }));
    await settle();
    draft.takeTheirs();
    expect(draft.content().conclusion).toBe('Theirs');
    expect(draft.status()).toBe('saved');

    draft.change({ mileageKm: 5 });
    draft.flush();
    expect(requests[1]!.input).toMatchObject({ conclusion: 'Theirs', baseRevision: 7 });
  });

  it('keeps changes while signed out and continues afterwards', async () => {
    const { draft, requests } = open();
    draft.change({ mileageKm: 1 });
    draft.flush();
    requests[0]!.fail(new ApiError(401));
    await settle();
    expect(draft.status()).toBe('signedOut');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(requests).toHaveLength(1);

    draft.flush();
    expect(requests[1]!.input).toEqual(requests[0]!.input);
  });

  it('gives up when the request is refused', async () => {
    const { draft, requests } = open();
    draft.change({ mileageKm: 1 });
    draft.flush();
    requests[0]!.fail(new ApiError(404));
    await settle();
    expect(draft.status()).toBe('refused');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(requests).toHaveLength(1);
  });
});
