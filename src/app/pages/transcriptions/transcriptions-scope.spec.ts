import { searchScope } from './transcriptions.component';

describe('Connected speech search scope (total shown before a search)', () => {
  const counts = new Map([['AL-001', 15], ['AT-001', 8], ['CZ-002', 3]]);

  it('counts all samples when no filter is set', () => {
    expect(searchScope(counts, [])).toEqual({ items: 26, samples: 3 });
  });

  it('counts only the filtered samples, ignoring ones without items', () => {
    expect(searchScope(counts, ['AL-001', 'CZ-002', 'RO-999'])).toEqual({ items: 18, samples: 2 });
  });

  it('is zero for a project without connected speech', () => {
    expect(searchScope(new Map(), [])).toEqual({ items: 0, samples: 0 });
  });
});
