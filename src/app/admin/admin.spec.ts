import { TestBed } from '@angular/core/testing';

import { ProjectService } from '../api/project.service';
import { UserService } from '../api/user.service';
import { routes } from '../app.routes';
import { commonTestProviders } from '../testing/test-providers';
import { slugify } from './projects-admin.component';

describe('slugify', () => {
  it('follows the server slug rule', () => {
    expect(slugify('Kurdish Dialects')).toBe('kurdish-dialects');
    expect(slugify('  Árabe (Levant)  ')).toBe('arabe-levant');
    expect(slugify('1st project')).toBe('st-project');
    expect(slugify('x'.repeat(40)).length).toBe(30);
  });
});

describe('Admin routes', () => {
  it('nests users, projects and import under /admin and redirects old /users links', () => {
    const admin = routes.find(r => r.path === 'admin')!;
    expect(admin.data?.['requiredRole']).toBe('admin');
    expect(admin.children!.map(c => c.path)).toEqual(['', 'users', 'users/:id', 'projects', 'import']);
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
