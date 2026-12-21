import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../../environments/environment';
import { AudioService } from '../../api/audio.service';
import { AudioFileControlComponent } from './audio-file-control.component';

describe('AudioService file URLs', () => {
  let service: AudioService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(AudioService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('names files the way the server stores them', () => {
    expect(service.fileUrl('AL-001', 'phrase', '80a')).toBe(`${environment.audioUrl}/AL-001/AL-001_80a.mp3`);
    expect(service.fileUrl('AL-001', 'segment', 3)).toBe(`${environment.audioUrl}/AL-001/AL-001_SEG_3.mp3`);
    expect(service.fileUrl('AL-001', 'transcription')).toBe(`${environment.audioUrl}/AL-001/AL-001_TRANS.mp3`);
  });

  it('adds a version to a URL after its file changed, so the new file is fetched', () => {
    service.delete('AL-001', 'phrase', '80a').subscribe();
    http.expectOne(r => r.method === 'DELETE' && r.url.includes('/audio/?sample=AL-001&kind=phrase&ref=80a'))
      .flush(null, { status: 204, statusText: 'No Content' });
    expect(service.fileUrl('AL-001', 'phrase', '80a')).toMatch(/AL-001_80a\.mp3\?v=\d+$/);
    expect(service.fileUrl('AL-001', 'phrase', '81')).not.toContain('?v=');
  });

  it('uploads a multipart form', () => {
    const file = new File([new Uint8Array([0x49, 0x44, 0x33])], 'a.mp3', { type: 'audio/mpeg' });
    service.upload('AL-001', 'segment', 3, file).subscribe();
    const req = http.expectOne(`${environment.apiUrl}/audio/`);
    const body = req.request.body as FormData;
    expect(req.request.method).toBe('POST');
    expect(body.get('sample')).toBe('AL-001');
    expect(body.get('kind')).toBe('segment');
    expect(body.get('ref')).toBe('3');
    expect(body.get('file')).toEqual(jasmine.any(File));
    req.flush({});
  });
});

describe('AudioFileControlComponent', () => {
  let http: HttpTestingController;

  function create(hasRecording: boolean) {
    TestBed.configureTestingModule({
      imports: [AudioFileControlComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(AudioFileControlComponent);
    Object.assign(fixture.componentInstance, { sample: 'AL-001', kind: 'phrase', ref: '80a', hasRecording });
    fixture.detectChanges();
    return fixture;
  }

  afterEach(() => http.verify());

  it('offers upload only when there is no recording', () => {
    const el: HTMLElement = create(false).nativeElement;
    expect(el.textContent).toContain('Upload audio');
    expect(el.querySelector('.btn-outline-danger')).toBeNull();
  });

  it('deletes after an inline confirm and reports the recording gone', () => {
    const fixture = create(true);
    const comp = fixture.componentInstance;
    const emitted: boolean[] = [];
    comp.changed.subscribe(v => emitted.push(v));
    (fixture.nativeElement.querySelector('.btn-outline-danger') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Delete this audio file?');
    comp.remove();
    http.expectOne(r => r.method === 'DELETE').flush(null, { status: 204, statusText: 'No Content' });
    expect(emitted).toEqual([false]);
    expect(comp.hasRecording).toBeFalse();
  });

  it('shows the server error when an upload is refused', () => {
    const fixture = create(false);
    const comp = fixture.componentInstance;
    const input = document.createElement('input');
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'a.wav')] });
    comp.onFileChosen(input);
    http.expectOne(`${environment.apiUrl}/audio/`)
      .flush({ error: 'File is not an MP3.' }, { status: 400, statusText: 'Bad Request' });
    expect(comp.error).toBe('File is not an MP3.');
    expect(comp.hasRecording).toBeFalse();
  });
});
