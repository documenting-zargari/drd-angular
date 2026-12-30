import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { HttpClient } from '@angular/common/http';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

import { environment } from '../../environments/environment';
import { authInterceptor } from './auth.interceptor';
import { DEFAULT_PROJECT, Project, ProjectService, initialProjectSlug } from './project.service';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
}

const project = (slug: string, name = slug): Project =>
  ({ slug, name, glottocode: '', family: '', latitude: null, longitude: null, description: '', is_public: true });

describe('initialProjectSlug', () => {
  it('defaults to the Romani project', () => {
    expect(initialProjectSlug('', memoryStorage())).toBe(DEFAULT_PROJECT);
    expect(initialProjectSlug('', null)).toBe(DEFAULT_PROJECT);
  });

  it('takes ?project= from the URL and remembers it', () => {
    const storage = memoryStorage();
    expect(initialProjectSlug('?sample=X&project=Kurdish', storage)).toBe('kurdish');
    expect(storage.data['project']).toBe('kurdish');
    expect(initialProjectSlug('', storage)).toBe('kurdish');
  });

  it('ignores malformed slugs', () => {
    expect(initialProjectSlug('?project=../x', memoryStorage({ project: 'arabic' }))).toBe('arabic');
    expect(initialProjectSlug('', memoryStorage({ project: '<b>' }))).toBe(DEFAULT_PROJECT);
  });
});

describe('ProjectService', () => {
  let http: HttpTestingController;
  let service: ProjectService;
  let reloads: string[];

  function setUp(slug: string) {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(ProjectService);
    (service as any).slug = slug;
    reloads = [];
    (service as any).reload = (url: string) => reloads.push(url);
  }
  afterEach(() => {
    http.verify();
    localStorage.removeItem('project');
  });

  it('sends the current project with every request unless the request names one', () => {
    setUp('kurdish');
    const client = TestBed.inject(HttpClient);
    client.get(`${environment.apiUrl}/a/`).subscribe();
    client.get(`${environment.apiUrl}/b/`, { headers: { 'X-Project': 'arabic' } }).subscribe();
    expect(http.expectOne(`${environment.apiUrl}/a/`).request.headers.get('X-Project')).toBe('kurdish');
    expect(http.expectOne(`${environment.apiUrl}/b/`).request.headers.get('X-Project')).toBe('arabic');
  });

  it('lists the visible projects and knows the current one', () => {
    setUp('kurdish');
    service.load();
    http.expectOne(`${environment.apiUrl}/projects/`).flush([project('rlb', 'Romani'), project('kurdish', 'Kurdish')]);
    expect(service.current()?.name).toBe('Kurdish');
    expect(reloads).toEqual([]);
  });

  it('falls back to the default project when the current one is not visible', () => {
    setUp('kurdish');
    service.load();
    http.expectOne(`${environment.apiUrl}/projects/`).flush([project('rlb')]);
    expect(reloads).toEqual(['/home']);
  });

  it('falls back when the server does not know the project', () => {
    setUp('gone');
    service.load();
    http.expectOne(`${environment.apiUrl}/projects/`).flush({ error: 'Unknown project' }, { status: 404, statusText: 'Not Found' });
    expect(reloads).toEqual(['/home']);
  });

  it('switching reloads the app on Home; staying is a no-op', () => {
    setUp('rlb');
    service.switchTo('rlb');
    expect(reloads).toEqual([]);
    service.switchTo('arabic');
    expect(reloads).toEqual(['/home']);
  });

  it('every API request carries the project slug', () => {
    setUp('kurdish');
    TestBed.inject(HttpClient).get(`${environment.apiUrl}/samples/`).subscribe();
    const req = http.expectOne(`${environment.apiUrl}/samples/`);
    expect(req.request.headers.get('X-Project')).toBe('kurdish');
    req.flush([]);
  });
});
