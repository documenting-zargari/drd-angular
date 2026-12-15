import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { Project, ProjectService } from '../api/project.service';
import { apiError } from './api-error';
import { ProjectDetailsFormComponent } from './project-details-form.component';

/** Admin › Projects › New: step 1 (details). Step 2, the data upload, is on the
 *  project's edit page, which opens right after. */
@Component({
  selector: 'app-project-new',
  imports: [RouterLink, ProjectDetailsFormComponent],
  template: `
    <nav class="mb-3"><a routerLink="..">&larr; All projects</a></nav>
    <h4>New project</h4>
    <ol class="text-muted small">
      <li><strong>Describe the project</strong> below. This creates it with an empty database.</li>
      <li>Upload its data (samples, phrases, categories) on the next page.</li>
      <li>Check the project, then give testers a role on it under <em>Users</em> or make it public.</li>
    </ol>
    @if (error()) { <div class="alert alert-danger">{{ error() }}</div> }
    <div class="card border-0 shadow-sm" style="max-width: 760px">
      <div class="card-body">
        <app-project-details-form [draft]="draft" [isNew]="true" [busy]="busy()"
                                  submitLabel="Create project" (save)="create($event)" />
      </div>
    </div>
  `,
})
export class ProjectNewComponent {
  private readonly service = inject(ProjectService);
  private readonly router = inject(Router);

  readonly draft: Partial<Project> = { name: '', slug: '', glottocode: '', family: '', description: '', is_public: false };
  readonly busy = signal(false);
  readonly error = signal('');

  create(project: Partial<Project>): void {
    this.busy.set(true);
    this.error.set('');
    this.service.create(project).subscribe({
      next: created => this.router.navigate(['/admin/projects', created.slug], { queryParams: { created: 1 } }),
      error: err => { this.error.set(apiError(err)); this.busy.set(false); },
    });
  }
}
