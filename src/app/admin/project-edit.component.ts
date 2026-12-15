import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { DEFAULT_PROJECT, Project, ProjectService, ProjectSummary } from '../api/project.service';
import { UserService } from '../api/user.service';
import { apiError } from './api-error';
import { DatasetUploadComponent } from './dataset-upload.component';
import { ProjectDetailsFormComponent } from './project-details-form.component';

/** Admin › Projects › <project>: details, data upload and (global admins) delete. */
@Component({
  selector: 'app-project-edit',
  imports: [FormsModule, RouterLink, ProjectDetailsFormComponent, DatasetUploadComponent],
  templateUrl: './project-edit.component.html',
})
export class ProjectEditComponent {
  private readonly service = inject(ProjectService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly isGlobalAdmin = inject(UserService).isGlobalAdmin();

  readonly slug = this.route.snapshot.paramMap.get('slug')!;
  readonly justCreated = this.route.snapshot.queryParamMap.has('created');
  readonly isRomani = this.slug === DEFAULT_PROJECT;

  readonly project = signal<Project | null>(null);
  draft: Partial<Project> = {};
  readonly summary = signal<ProjectSummary | null>(null);
  readonly saving = signal(false);
  readonly saved = signal(false);
  readonly error = signal('');

  // Delete: three deliberate steps (open the warning, tick both boxes, type the slug).
  deleteOpen = false;
  ackPermanent = false;
  ackUsers = false;
  deleteTyped = '';
  readonly deleting = signal(false);

  constructor() {
    this.service.get(this.slug).subscribe({
      next: p => { this.project.set(p); this.draft = { ...p }; },
      error: err => this.error.set(err?.status === 404 ? `There is no project "${this.slug}".` : apiError(err)),
    });
    this.loadSummary();
  }

  loadSummary(): void {
    this.service.summary(this.slug).subscribe({ next: s => this.summary.set(s), error: () => {} });
  }

  get canDelete(): boolean {
    return this.deleteTyped === this.slug && this.ackPermanent && this.ackUsers && !this.deleting();
  }

  saveDetails(changes: Partial<Project>): void {
    this.saving.set(true);
    this.saved.set(false);
    this.error.set('');
    const { slug, ...rest } = changes;
    this.service.update(this.slug, rest).subscribe({
      next: p => { this.project.set(p); this.draft = { ...p }; this.saving.set(false); this.saved.set(true); },
      error: err => { this.error.set(apiError(err)); this.saving.set(false); },
    });
  }

  cancelDelete(): void {
    this.deleteOpen = false;
    this.ackPermanent = this.ackUsers = false;
    this.deleteTyped = '';
  }

  deleteProject(): void {
    if (!this.canDelete) return;
    this.deleting.set(true);
    this.error.set('');
    this.service.delete(this.slug, this.deleteTyped).subscribe({
      next: () => {
        // The app itself was showing this project: go back to Romani.
        if (this.slug === this.service.slug) this.service.switchTo(DEFAULT_PROJECT);
        else this.router.navigate(['/admin/projects']);
      },
      error: err => { this.error.set(apiError(err)); this.deleting.set(false); },
    });
  }
}
