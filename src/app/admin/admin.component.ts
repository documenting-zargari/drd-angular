import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { ProjectService } from '../api/project.service';
import { UserService } from '../api/user.service';

/** The Admin area: one tab bar over users, language projects and imports. */
@Component({
  selector: 'app-admin',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <div class="container mt-4">
      <div class="d-flex align-items-baseline gap-3 mb-3">
        <h2 class="mb-0"><i class="bi bi-shield-lock me-2"></i>Admin</h2>
        @if (projectName) { <span class="text-muted">{{ projectName }}</span> }
      </div>
      <ul class="nav nav-tabs mb-4">
        <li class="nav-item">
          <a class="nav-link" routerLink="users" routerLinkActive="active">
            <i class="bi bi-people me-1"></i>Users</a>
        </li>
        @if (isGlobalAdmin) {
          <li class="nav-item">
            <a class="nav-link" routerLink="projects" routerLinkActive="active">
              <i class="bi bi-translate me-1"></i>Projects</a>
          </li>
        }
        <li class="nav-item">
          <a class="nav-link" routerLink="import" routerLinkActive="active">
            <i class="bi bi-upload me-1"></i>Import</a>
        </li>
      </ul>
      <router-outlet />
    </div>
  `,
})
export class AdminComponent {
  readonly isGlobalAdmin = inject(UserService).isGlobalAdmin();
  private readonly projects = inject(ProjectService);

  get projectName(): string {
    return this.projects.current()?.name ?? '';
  }
}
