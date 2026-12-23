import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { environment } from '../../../environments/environment';
import { AudioService, BulkAudioResult } from '../../api/audio.service';
import { UserService } from '../../api/user.service';
import { AudioFilesComponent } from './audio-files.component';

const PREVIEW: BulkAudioResult = {
  token: 'a'.repeat(32),
  summary: { new: 1, replace: 1, error: 1 },
  entries: [
    { name: 'AL-001/AL-001_80a.mp3', size: 2048, sample: 'AL-001', kind: 'phrase', ref: '80a', target: 'AL-001_80a.mp3', action: 'new' },
    { name: 'AL-001_SEG_3.mp3', size: 4096, sample: 'AL-001', kind: 'segment', ref: '3', target: 'AL-001_SEG_3.mp3', action: 'replace' },
    { name: 'notes.txt', size: 2, sample: null, kind: null, ref: null, target: null, action: 'error', reason: 'Not an .mp3 file name.' },
  ],
};

describe('AudioService bulk', () => {
  let service: AudioService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AudioService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('builds zip links with the project, for chosen samples or all', () => {
    expect(service.zipUrl()).toBe(`${environment.apiUrl}/audio/zip/?project=rlb`);
    expect(service.zipUrl(['AL-001', 'AL-002'])).toBe(`${environment.apiUrl}/audio/zip/?project=rlb&samples=AL-001%2CAL-002`);
  });

  it('applies with token and replace flag, and refreshes written files', () => {
    service.bulkApply('t', true).subscribe();
    const req = http.expectOne(`${environment.apiUrl}/audio/bulk/`);
    const body = req.request.body as FormData;
    expect(body.get('token')).toBe('t');
    expect(body.get('replace')).toBe('true');
    req.flush({ ...PREVIEW, entries: [{ ...PREVIEW.entries[1], written: true }] });
    expect(service.fileUrl('AL-001', 'segment', 3)).toMatch(/\?v=\d+$/);
    expect(service.fileUrl('AL-001', 'phrase', '80a')).not.toContain('?v=');
  });
});

describe('AudioFilesComponent', () => {
  let http: HttpTestingController;

  function create(editor: boolean) {
    TestBed.configureTestingModule({
      imports: [AudioFilesComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: UserService, useValue: { isEditor: () => editor } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(AudioFilesComponent);
    fixture.detectChanges();
    http.expectOne(r => r.url.endsWith('/samples/')).flush([
      { sample_ref: 'AL-002', dialect_name: 'Two' }, { sample_ref: 'AL-001', dialect_name: 'One', location: 'Tirana' },
    ]);
    fixture.detectChanges();
    return fixture;
  }

  afterEach(() => http.verify());

  function downloadButton(el: HTMLElement): HTMLButtonElement {
    return [...el.querySelectorAll('button')].find(b => /Download|No samples shown/.test(b.textContent ?? ''))!;
  }

  it('lists samples and downloads the selection after checking it has recordings', () => {
    const fixture = create(false);
    const el: HTMLElement = fixture.nativeElement;
    const audio = TestBed.inject(AudioService);
    const download = spyOn(audio, 'downloadZip');
    expect(el.textContent).toContain('One, Tirana');
    expect(downloadButton(el).textContent).toContain('Download all recordings');
    fixture.componentInstance.toggle('AL-002', true);
    fixture.detectChanges();
    expect(downloadButton(el).textContent).toContain('1 sample');

    downloadButton(el).click();
    http.expectOne(r => r.url.includes('/audio/zip/') && r.url.includes('samples=AL-002') && r.url.includes('check=1'))
      .flush({ files: 3, samples: 1, bytes: 3 * 1024 * 1024 });
    fixture.detectChanges();
    expect(download).toHaveBeenCalledWith(['AL-002']);
    expect(el.textContent).toContain('Downloading 3 recordings (3.0 MB) from 1 sample');
    // Upload is for editors only.
    expect(el.textContent).not.toContain('Upload a zip');
  });

  // Regression: an empty selection used to send the browser to the API's
  // 404 page; now the user is told there is nothing to download.
  it('says so instead of downloading when there are no recordings', () => {
    const fixture = create(false);
    const el: HTMLElement = fixture.nativeElement;
    const download = spyOn(TestBed.inject(AudioService), 'downloadZip');
    fixture.componentInstance.toggle('AL-001', true);
    fixture.detectChanges();
    downloadButton(el).click();
    http.expectOne(r => r.url.includes('check=1')).flush({ files: 0, samples: 0, bytes: 0 });
    fixture.detectChanges();
    expect(download).not.toHaveBeenCalled();
    expect(el.querySelector('.alert-warning')?.textContent).toContain('Sample AL-001 has no recordings.');
  });

  it('filters by dialect group and downloads all samples shown when none is ticked', () => {
    const fixture = create(false);
    const c = fixture.componentInstance;
    const el: HTMLElement = fixture.nativeElement;
    // The test samples have no dialect group; give one a group to filter by.
    c.samples.update(list => list.map(s => s.ref === 'AL-002' ? { ...s, sample: { ...s.sample, dialect_group_name: 'Vlax' } } : s));
    c.sampleFilters.set({ countries: [], l2: [], groups: ['Vlax'], source: null, migrant: 'all' });
    fixture.detectChanges();
    expect(c.visibleSamples().map(s => s.ref)).toEqual(['AL-002']);
    expect(c.downloadSamples()).toEqual(['AL-002']);
    expect(downloadButton(el).textContent).toContain('1 sample');

    c.sampleFilters.set({ countries: [], l2: [], groups: ['Nope'], source: null, migrant: 'all' });
    fixture.detectChanges();
    expect(downloadButton(el).textContent).toContain('No samples shown');
    expect(downloadButton(el).disabled).toBeTrue();
  });

  it('copes with a project whose samples have no group, country or contact languages', () => {
    const fixture = create(false);
    const labels = Array.from(fixture.nativeElement.querySelectorAll('button[data-bs-toggle="modal"]'))
      .map((b: any) => b.textContent.trim());
    expect(labels).toEqual(['Countries']);
    expect(fixture.componentInstance.visibleSamples().length).toBe(2);
  });

  it('checks a zip, then writes only new files unless replace is ticked', () => {
    const fixture = create(true);
    const c = fixture.componentInstance;
    c.file = new File([new Uint8Array([80, 75])], 'a.zip');
    c.check();
    http.expectOne(`${environment.apiUrl}/audio/bulk/`).flush(PREVIEW);
    fixture.detectChanges();
    const text = () => fixture.nativeElement.textContent as string;
    expect(text()).toContain('Not an .mp3 file name.');
    expect(text()).toContain('Write 1 file');

    c.replace = true;
    fixture.detectChanges();
    expect(text()).toContain('Write 2 files');

    c.apply();
    const req = http.expectOne(`${environment.apiUrl}/audio/bulk/`);
    expect((req.request.body as FormData).get('replace')).toBe('true');
    req.flush({ ...PREVIEW, written: 2, entries: PREVIEW.entries.map(e => ({ ...e, written: e.action !== 'error' })) });
    fixture.detectChanges();
    expect(text()).toContain('2 files written');
  });

  it('cancelling drops the staged zip on the server', () => {
    const fixture = create(true);
    const c = fixture.componentInstance;
    c.file = new File([new Uint8Array([80, 75])], 'a.zip');
    c.check();
    http.expectOne(`${environment.apiUrl}/audio/bulk/`).flush(PREVIEW);
    c.discard();
    http.expectOne(r => r.method === 'DELETE' && r.url.includes(`token=${PREVIEW.token}`)).flush(null);
    expect(c.preview()).toBeNull();
  });
});
