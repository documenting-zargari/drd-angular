import { Component, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { DEFAULT_PROJECT, DatasetImportResult, ProjectService } from '../api/project.service';
import { UserService } from '../api/user.service';
import { apiError } from './api-error';

/**
 * Admin › Import. A language project's first load from one long-format CSV
 * (sample, lat, lon, location, tag, phrase_text, phrase): preview first, then
 * import. Romani samples keep their own per-sample import.
 */
@Component({
  selector: 'app-dataset-import',
  imports: [FormsModule, RouterLink, NgTemplateOutlet],
  templateUrl: './dataset-import.component.html',
})
export class DatasetImportComponent {
  readonly service = inject(ProjectService);
  private readonly users = inject(UserService);
  readonly isGlobalAdmin = this.users.isGlobalAdmin();

  /** Projects the user may load data into (never Romani). */
  readonly targets = computed(() =>
    this.service.projects().filter(p => p.slug !== DEFAULT_PROJECT && this.users.isAdmin(p.slug)));

  target = '';
  file: File | null = null;
  separator = '-';
  visible = true;

  readonly busy = signal(false);
  readonly error = signal<string[]>([]);
  readonly preview = signal<DatasetImportResult | null>(null);
  readonly done = signal<DatasetImportResult | null>(null);

  constructor() {
    const fromUrl = inject(ActivatedRoute).snapshot.queryParamMap.get('project');
    this.target = fromUrl || (this.service.slug !== DEFAULT_PROJECT ? this.service.slug : '');
    this.service.load();
  }

  get targetName(): string {
    return this.service.projects().find(p => p.slug === this.target)?.name ?? this.target;
  }

  onFile(event: Event): void {
    this.file = (event.target as HTMLInputElement).files?.[0] ?? null;
    this.reset();
  }

  reset(): void {
    this.preview.set(null);
    this.done.set(null);
    this.error.set([]);
  }

  run(dryRun: boolean): void {
    if (!this.file || !this.target) return;
    this.busy.set(true);
    this.error.set([]);
    this.service.importDataset(this.target, this.file, { dryRun, separator: this.separator, visible: this.visible })
      .subscribe({
        next: result => {
          (dryRun ? this.preview : this.done).set(result);
          if (!dryRun) this.preview.set(null);
          this.busy.set(false);
        },
        error: err => {
          this.error.set(err?.error?.errors ?? [apiError(err)]);
          if (err?.error?.stats) this.preview.set(err.error);
          this.busy.set(false);
        },
      });
  }

  statEntries(stats: Record<string, number>): { label: string; value: number }[] {
    const labels: Record<string, string> = {
      rows: 'CSV rows', samples: 'Samples', categories: 'Categories', research_questions: 'of which questions',
      master_phrases: 'Master phrases', sample_phrases: 'Sample phrases', skipped_empty: 'Empty rows skipped',
    };
    return Object.keys(labels).filter(k => k in stats).map(k => ({ label: labels[k], value: stats[k] }));
  }

  hasExisting(r: DatasetImportResult): boolean {
    return Object.keys(r.existing ?? {}).length > 0;
  }

  existingSummary(existing: Record<string, number>): string {
    return Object.entries(existing).map(([k, v]) => `${v} ${k}`).join(', ');
  }
}
