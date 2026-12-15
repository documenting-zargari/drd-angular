import { Component, inject, input, output, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { DatasetImportResult, ProjectService } from '../api/project.service';
import { InfoTipComponent } from '../shared/info-tip/info-tip.component';
import { apiError } from './api-error';

const STAT_LABELS: Record<string, string> = {
  samples: 'New samples',
  sample_phrases: 'Answers',
  master_phrases: 'New prompts',
  matched_master_phrases: 'Known prompts',
  categories: 'New categories',
  skipped_empty: 'Empty answers skipped',
  rows: 'Rows in file',
};

/**
 * Upload samples from one CSV into a project: preview first, then import.
 * The first upload creates the project's prompts and categories too; later
 * uploads add new samples and reuse what exists.
 */
@Component({
  selector: 'app-dataset-upload',
  imports: [FormsModule, NgTemplateOutlet, InfoTipComponent],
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
  visible = true;
  readonly busy = signal(false);
  readonly errors = signal<string[]>([]);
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
  }

  run(dryRun: boolean): void {
    if (!this.file) return;
    this.busy.set(true);
    this.errors.set([]);
    this.service.importDataset(this.slug(), this.file, { dryRun, separator: this.separator, visible: this.visible })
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
          this.errors.set(err?.error?.errors ?? [apiError(err)]);
        },
      });
  }

  stats(result: DatasetImportResult): { label: string; value: number }[] {
    return Object.keys(STAT_LABELS)
      .filter(k => k in result.stats && (k !== 'matched_master_phrases' || result.mode === 'add'))
      .map(k => ({ label: STAT_LABELS[k], value: result.stats[k] }));
  }

  openProject(): void {
    this.service.switchTo(this.slug());
  }
}
