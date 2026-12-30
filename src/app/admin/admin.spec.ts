import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';

import { ProjectService } from '../api/project.service';
import { UserService } from '../api/user.service';
import { routes } from '../app.routes';
import { commonTestProviders } from '../testing/test-providers';
import { slugify } from './project-details-form.component';
import { DatasetUploadComponent } from './dataset-upload.component';
import { ProjectEditComponent } from './project-edit.component';

describe('slugify', () => {
  it('follows the server slug rule', () => {
    expect(slugify('Kurdish Dialects')).toBe('kurdish-dialects');
    expect(slugify('  Árabe (Levant)  ')).toBe('arabe-levant');
    expect(slugify('1st project')).toBe('st-project');
    expect(slugify('x'.repeat(40)).length).toBe(30);
  });
});

describe('Admin routes', () => {
  it('nests users and projects under /admin and redirects old /users links', () => {
    const admin = routes.find(r => r.path === 'admin')!;
    expect(admin.data?.['requiredRole']).toBe('admin');
    expect(admin.children!.map(c => c.path)).toEqual(['', 'users', 'users/:id', 'projects', 'projects/new', 'projects/:slug', 'projects/:slug/categories']);
    expect(routes.find(r => r.path === 'users')?.redirectTo).toBe('admin/users');
    // The own profile stays reachable for every logged-in user.
    const me = routes.find(r => r.path === 'users/me')!;
    expect(me.data?.['requiredRole']).toBeUndefined();
    expect(routes.indexOf(me)).toBeLessThan(routes.findIndex(r => r.path === 'users/:id'));
  });
});

// Regression: role checks were hard-wired to the Romani project ('rlb'), so an
// admin or editor of another project had no rights while the app showed it.
describe('UserService role checks follow the current project', () => {
  afterEach(() => localStorage.removeItem('userInfo'));

  function serviceFor(slug: string): UserService {
    TestBed.configureTestingModule({
      providers: [...commonTestProviders(), { provide: ProjectService, useValue: { slug } }],
    });
    localStorage.setItem('userInfo', JSON.stringify({
      user_id: 2, username: 'k', is_global_admin: false,
      project_roles: [{ project: 'kurdish', role: 'admin', allowed_samples: [] }],
    }));
    return TestBed.inject(UserService);
  }

  it('uses the shown project by default', () => {
    const service = serviceFor('kurdish');
    expect(service.isAdmin()).toBeTrue();
    expect(service.isEditor()).toBeTrue();
    expect(service.isAdmin('rlb')).toBeFalse();
  });

  it('gives no rights in a project without a role', () => {
    const service = serviceFor('rlb');
    expect(service.isAdmin()).toBeFalse();
    expect(service.isAdmin('kurdish')).toBeTrue();
  });
});

describe('ProjectEditComponent delete safeguards', () => {
  const summary = { counts: { Samples: 3, SamplePhrases: 9, MasterPhrases: 3, Categories: 2 }, has_data: true, users: ['ed'] };

  async function setup(slug: string, globalAdmin = true) {
    const service = {
      slug: 'rlb',
      get: jasmine.createSpy('get').and.returnValue(of({ slug, name: slug, is_public: false })),
      summary: jasmine.createSpy('summary').and.returnValue(of(summary)),
      delete: jasmine.createSpy('delete').and.returnValue(of(undefined)),
      update: jasmine.createSpy('update'),
      switchTo: jasmine.createSpy('switchTo'),
      projects: () => [],
    };
    TestBed.configureTestingModule({
      imports: [ProjectEditComponent],
      providers: [
        ...commonTestProviders(),
        { provide: ProjectService, useValue: service },
        { provide: UserService, useValue: { isGlobalAdmin: () => globalAdmin } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ slug }), queryParamMap: convertToParamMap({}) } } },
      ],
    });
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const fixture = TestBed.createComponent(ProjectEditComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, service };
  }

  it('needs both acknowledgements and the typed slug', async () => {
    const { component, service } = await setup('kurdish');
    component.deleteOpen = true;
    component.deleteTyped = 'kurdish';
    expect(component.canDelete).toBeFalse();
    component.ackPermanent = true;
    expect(component.canDelete).toBeFalse();
    component.ackUsers = true;
    component.deleteTyped = 'kurd';
    expect(component.canDelete).toBeFalse();
    component.deleteProject();
    expect(service.delete).not.toHaveBeenCalled();
    component.deleteTyped = 'kurdish';
    expect(component.canDelete).toBeTrue();
    component.deleteProject();
    expect(service.delete).toHaveBeenCalledWith('kurdish', 'kurdish');
  });

  const text = (f: any) => (f.nativeElement as HTMLElement).textContent ?? '';

  it('offers delete to global admins', async () => {
    expect(text((await setup('kurdish')).fixture)).toContain('Delete this project');
  });

  it('hides delete from project admins', async () => {
    expect(text((await setup('kurdish', false)).fixture)).not.toContain('Delete this project');
  });

  it('never offers delete for Romani', async () => {
    expect(text((await setup('rlb')).fixture)).not.toContain('Delete this project');
  });
});

describe('DatasetUploadComponent problem display', () => {
  const group = (code: string, message: string, rows: number[], more = 0) => ({
    code, message, count: rows.length + more, more,
    items: rows.map(row => ({ row, column: 'lat', value: 'abc', note: 'not a number' })),
  });

  let service: { importDataset: jasmine.Spy; switchTo: () => void };

  async function upload(response: any) {
    service = {
      importDataset: jasmine.createSpy('importDataset').and.returnValue(throwError(() => ({ status: 400, error: response }))),
      switchTo: () => {},
    };
    TestBed.configureTestingModule({
      imports: [DatasetUploadComponent],
      providers: [...commonTestProviders(), { provide: ProjectService, useValue: service }],
    });
    const fixture = TestBed.createComponent(DatasetUploadComponent);
    fixture.componentRef.setInput('slug', 'kurdish');
    fixture.componentInstance.file = new File(['x'], 'k.csv');
    fixture.componentInstance.run(true);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('lists each error with row, column and value, and says how many more', async () => {
    const el = await upload({
      errors: [group('coord_number', "The coordinate isn't a decimal number.", [5, 9], 30)],
      warnings: [group('answer_empty', 'These rows have no answer.', [12])],
    });
    expect(el.textContent).toContain("can't be imported yet");
    expect(el.textContent).toContain("The coordinate isn't a decimal number.");
    const firstRow = el.querySelector('.alert-danger tbody tr')!;
    expect(Array.from(firstRow.querySelectorAll('td')).map(td => td.textContent!.trim()))
      .toEqual(['5', 'lat', 'abc', 'not a number']);
    expect(el.textContent).toContain('and 30 more rows');
    // Warnings are shown too, so everything can be fixed in one pass.
    expect(el.querySelector('.alert-warning')?.textContent).toContain('These rows have no answer.');
  });

  it('sends "every separator starts a new level" (ticked by default)', async () => {
    await upload({ error: 'x' });
    expect(service.importDataset.calls.mostRecent().args[2]).toEqual(jasmine.objectContaining({ everyLevel: true }));
  });

  it('shows a plain message for other failures', async () => {
    const el = await upload({ error: 'Project admin access required' });
    expect(el.querySelector('.alert-danger')?.textContent).toContain('Project admin access required');
  });
});
