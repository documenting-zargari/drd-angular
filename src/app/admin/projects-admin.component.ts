import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { DEFAULT_PROJECT, Project, ProjectService } from '../api/project.service';
import { apiError } from './api-error';

const EMPTY: Partial<Project> = { name: '', slug: '', glottocode: '', family: '', description: '', is_public: false };

/** Admin › Projects: list, create (with its database) and delete language projects. */
@Component({
  selector: 'app-projects-admin',
  imports: [FormsModule, RouterLink],
  templateUrl: './projects-admin.component.html',
})
export class ProjectsAdminComponent {
  readonly service = inject(ProjectService);
  readonly DEFAULT_PROJECT = DEFAULT_PROJECT;

  draft: Partial<Project> = { ...EMPTY };
  slugEdited = false;
  readonly busy = signal(false);
  readonly error = signal('');
  readonly created = signal<{ project: Project; log: string[] } | null>(null);

  /** Slug of the project whose delete is being confirmed, and what was typed. */
  deleting: string | null = null;
  deleteTyped = '';

  constructor() {
    this.service.load();
  }

  onNameChange(name: string): void {
    if (!this.slugEdited) this.draft.slug = slugify(name);
  }

  createProject(): void {
    this.busy.set(true);
    this.error.set('');
    this.created.set(null);
    this.service.create(this.draft).subscribe({
      next: ({ log, ...project }) => {
        this.created.set({ project, log });
        this.draft = { ...EMPTY };
        this.slugEdited = false;
        this.busy.set(false);
      },
      error: err => { this.error.set(apiError(err)); this.busy.set(false); },
    });
  }

  togglePublic(p: Project): void {
    this.service.update(p.slug, { is_public: !p.is_public }).subscribe({
      error: err => this.error.set(apiError(err)),
    });
  }

  startDelete(slug: string): void {
    this.deleting = slug;
    this.deleteTyped = '';
  }

  confirmDelete(): void {
    const slug = this.deleting!;
    this.busy.set(true);
    this.error.set('');
    this.service.delete(slug, this.deleteTyped).subscribe({
      next: () => {
        this.deleting = null;
        this.busy.set(false);
        if (this.created()?.project.slug === slug) this.created.set(null);
        // The app itself is showing the deleted project: go back to Romani.
        if (slug === this.service.slug) this.service.switchTo(DEFAULT_PROJECT);
      },
      error: err => { this.error.set(apiError(err)); this.busy.set(false); },
    });
  }
}

/** "Kurdish Dialects" -> "kurdish-dialects" (the server's slug rule). */
export function slugify(name: string): string {
  return name
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^[^a-z]+/, '')
    .replace(/-+$/, '')
    .slice(0, 30)
    .replace(/-+$/, '');
}
