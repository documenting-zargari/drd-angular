import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ProjectService } from '../api/project.service';

/** Admin › Projects: the list of language projects. */
@Component({
  selector: 'app-projects-admin',
  imports: [RouterLink],
  template: `
    <div class="d-flex justify-content-between align-items-center mb-2">
      <p class="text-muted mb-0">Each project is one language with its own samples, phrases and categories.</p>
      <a class="btn btn-primary" routerLink="new"><i class="bi bi-plus-lg me-1"></i>New project</a>
    </div>
    <table class="table align-middle">
      <thead>
        <tr><th>Name</th><th>Slug</th><th>Glottocode</th><th>Visibility</th><th></th></tr>
      </thead>
      <tbody>
        @for (p of service.projects(); track p.slug) {
          <tr>
            <td>
              {{ p.name }}
            </td>
            <td><code>{{ p.slug }}</code></td>
            <td>{{ p.glottocode }}</td>
            <td>
              @if (p.is_public) { <span class="badge text-bg-success">Public</span> }
              @else { <span class="badge text-bg-light border">Members only</span> }
            </td>
            <td class="text-end text-nowrap">
              @if (p.slug === service.slug) {
                <span class="text-muted small me-2" title="This is the project you are browsing">Currently open</span>
              } @else {
                <button class="btn btn-sm btn-outline-primary me-1" (click)="service.switchTo(p.slug)">Open</button>
              }
              <a class="btn btn-sm btn-outline-secondary" [routerLink]="p.slug">
                <i class="bi bi-pencil me-1"></i>Edit</a>
            </td>
          </tr>
        }
      </tbody>
    </table>
  `,
})
export class ProjectsAdminComponent {
  readonly service = inject(ProjectService);

  constructor() {
    this.service.load();
  }
}
