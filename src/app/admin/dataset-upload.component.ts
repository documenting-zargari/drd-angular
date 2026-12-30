import { Component, inject, input, output, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { DatasetImportResult, ProblemGroup, ProjectService } from '../api/project.service';
import { InfoTipComponent } from '../shared/info-tip/info-tip.component';
import { apiError } from './api-error';
import { ProblemListComponent } from './problem-list.component';

const STAT_LABELS: Record<string, string> = {
  samples: 'New samples',
  sample_phrases: 'Phrases',
  master_phrases: 'New master phrases',
  matched_master_phrases: 'Known master phrases',
  categories: 'New categories',
  skipped_empty: 'Empty phrases skipped',
  rows: 'Rows in file',
};

/**
 * Upload samples from one CSV into a project: preview first, then import.
 * The first upload creates the project's master phrases and categories too; later
 * uploads add new samples and reuse what exists.
 */
@Component({
  selector: 'app-dataset-upload',
  imports: [FormsModule, NgTemplateOutlet, InfoTipComponent, ProblemListComponent],
  templateUrl: './dataset-upload.component.html',
})
export class DatasetUploadComponent {
  readonly slug = input.required<string>();
  readonly projectName = input('');
  readonly hasData = input(false);
  readonly imported = output<DatasetImportResult>();

  private readonly service = inject(ProjectService);

  file: File | null = null;
  separator = '-';
  everyLevel = true;
  visible = true;
  readonly busy = signal(false);
  readonly errors = signal<ProblemGroup[]>([]);
  /** Warnings that came with errors (the file wasn't checked further). */
  readonly errorWarnings = signal<ProblemGroup[]>([]);
  readonly preview = signal<DatasetImportResult | null>(null);
  readonly done = signal<DatasetImportResult | null>(null);

  onFile(event: Event): void {
    this.file = (event.target as HTMLInputElement).files?.[0] ?? null;
    this.reset();
  }

  reset(): void {
    this.preview.set(null);
    this.done.set(null);
    this.errors.set([]);
    this.errorWarnings.set([]);
  }

  run(dryRun: boolean): void {
    if (!this.file) return;
    this.busy.set(true);
    this.errors.set([]);
    this.errorWarnings.set([]);
    this.service.importDataset(this.slug(), this.file, { dryRun, separator: this.separator, visible: this.visible,
      everyLevel: this.everyLevel })
      .subscribe({
        next: result => {
          this.busy.set(false);
          if (dryRun) {
            this.preview.set(result);
          } else {
            this.preview.set(null);
            this.done.set(result);
            this.imported.emit(result);
          }
        },
        error: err => {
          this.busy.set(false);
          this.preview.set(null);
          const body = err?.error;
          this.errors.set(Array.isArray(body?.errors) && body.errors.length
            ? body.errors
            : [{ code: 'request', message: apiError(err), count: 1, items: [], more: 0 }]);
          this.errorWarnings.set(body?.warnings ?? []);
        },
      });
  }

  stats(result: DatasetImportResult): { label: string; value: number }[] {
    return Object.keys(STAT_LABELS)
      .filter(k => k in result.stats && (k !== 'matched_master_phrases' || result.mode === 'add'))
      .map(k => ({ label: STAT_LABELS[k], value: result.stats[k] }));
  }

  rowsWithErrors(): number {
    return this.errors().reduce((n, g) => n + g.count, 0);
  }

  openProject(): void {
    this.service.switchTo(this.slug());
  }
}
