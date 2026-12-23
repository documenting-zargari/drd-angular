import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpEventType } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { AudioService, BulkAudioEntry, BulkAudioResult, describeZip } from '../../api/audio.service';
import { DataService } from '../../api/data.service';
import { UserService } from '../../api/user.service';
import { SampleFilterBarComponent } from '../../shared/sample-filter-bar/sample-filter-bar.component';
import {
  EMPTY_SAMPLE_FILTERS, SampleFilters, hasSampleFilters, sampleMatchesFilters,
} from '../../shared/sample-filters';

interface SampleOption { ref: string; label: string; sample: any; }

/**
 * Download recordings as a zip (anyone) and upload many at once from a zip
 * (editors). Upload is checked first: the server says per file whether it is
 * new, replaces a recording, or can't be used, and nothing is written until
 * the editor confirms. Replaced files are kept in the server's trash.
 */
@Component({
  selector: 'app-audio-files',
  imports: [FormsModule, RouterLink, SampleFilterBarComponent],
  templateUrl: './audio-files.component.html',
  styles: [`
    .sample-list { max-height: 20rem; overflow-y: auto; overflow-x: hidden; display: grid;
                   grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr)); column-gap: 2rem; align-content: start; }
    .sample-option { min-width: 0; }
    .sample-option .form-check-label { min-width: 0; }
    .sample-ref { flex: 0 0 5.5rem; white-space: nowrap; }
  `],
})
export class AudioFilesComponent implements OnInit {
  private readonly audio = inject(AudioService);
  private readonly data = inject(DataService);
  private readonly users = inject(UserService);

  readonly isEditor = this.users.isEditor();

  // --- download ---
  readonly samples = signal<SampleOption[]>([]);
  /** The raw sample records, for the filter bar's option lists. */
  readonly sampleRecords = computed(() => this.samples().map(s => s.sample));
  readonly selected = signal<Set<string>>(new Set());
  readonly filter = signal('');
  /** Country / contact language / dialect group filters (shared with Search). */
  readonly sampleFilters = signal<SampleFilters>(EMPTY_SAMPLE_FILTERS);
  readonly filtered = computed(() => hasSampleFilters(this.sampleFilters()) || !!this.filter().trim());
  readonly visibleSamples = computed(() => {
    const q = this.filter().trim().toLowerCase();
    const f = this.sampleFilters();
    return this.samples().filter(s =>
      sampleMatchesFilters(s.sample, f)
      && (!q || s.ref.toLowerCase().includes(q) || s.label.toLowerCase().includes(q)));
  });
  /** What the download covers: the ticked samples; with none ticked, all shown (all of the project if unfiltered). */
  readonly downloadSamples = computed(() => {
    if (this.selected().size) return [...this.selected()].sort();
    return this.filtered() ? this.visibleSamples().map(s => s.ref) : [];
  });
  /** Filtered down to no sample and none ticked: the link would otherwise mean "everything". */
  readonly nothingToDownload = computed(() => this.filtered() && !this.selected().size && !this.visibleSamples().length);
  readonly checking = signal(false);
  readonly downloadNote = signal<{ kind: 'info' | 'warning' | 'danger'; text: string } | null>(null);
  /** Ticked samples the current filters hide (they are still downloaded). */
  readonly hiddenSelected = computed(() => {
    const shown = new Set(this.visibleSamples().map(s => s.ref));
    return [...this.selected()].filter(r => !shown.has(r)).length;
  });

  // --- upload ---
  file: File | null = null;
  replace = false;
  readonly progress = signal<number | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly preview = signal<BulkAudioResult | null>(null);
  readonly done = signal<BulkAudioResult | null>(null);
  readonly problems = computed(() => (this.preview()?.entries ?? []).filter(e => e.action === 'error'));
  readonly usable = computed(() => (this.preview()?.entries ?? []).filter(e => e.action !== 'error'));

  ngOnInit(): void {
    this.data.getSamples().subscribe({
      next: (list: any[]) => this.samples.set(
        (list ?? [])
          .filter(s => s?.sample_ref)
          .map(s => ({ ref: s.sample_ref, label: [s.dialect_name, s.location].filter(Boolean).join(', '), sample: s }))
          .sort((a, b) => a.ref.localeCompare(b.ref))),
    });
  }

  toggle(ref: string, on: boolean): void {
    this.downloadNote.set(null);
    const next = new Set(this.selected());
    if (on) next.add(ref); else next.delete(ref);
    this.selected.set(next);
  }

  selectVisible(on: boolean): void {
    this.downloadNote.set(null);
    const next = new Set(this.selected());
    for (const s of this.visibleSamples()) { if (on) next.add(s.ref); else next.delete(s.ref); }
    this.selected.set(next);
  }

  /** Ask the server what the zip would hold; say so if it's empty, else start the download. */
  download(): void {
    if (this.nothingToDownload() || this.checking()) return;
    const samples = this.downloadSamples();
    this.checking.set(true);
    this.downloadNote.set(null);
    this.audio.zipCheck(samples).subscribe({
      next: check => {
        this.checking.set(false);
        if (!check.files) {
          this.downloadNote.set({ kind: 'warning', text: samples.length === 1
            ? `Sample ${samples[0]} has no recordings.`
            : samples.length ? `None of the ${samples.length} samples has recordings.`
            : 'This project has no recordings.' });
          return;
        }
        this.downloadNote.set({ kind: 'info', text:
          `Downloading ${describeZip(check)} from ${check.samples} ${check.samples === 1 ? 'sample' : 'samples'}. `
          + 'Your browser saves the zip file; a large one can take a while.' });
        this.audio.downloadZip(samples);
      },
      error: err => {
        this.checking.set(false);
        this.downloadNote.set({ kind: 'danger', text: err?.error?.error || 'The download could not be prepared.' });
      },
    });
  }

  onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.discard();
    this.file = input.files?.[0] ?? null;
    this.done.set(null);
  }

  check(): void {
    if (!this.file) return;
    this.busy.set(true);
    this.error.set('');
    this.done.set(null);
    this.progress.set(0);
    this.audio.bulkPreview(this.file).subscribe({
      next: event => {
        if (event.type === HttpEventType.UploadProgress && event.total) {
          this.progress.set(Math.round(100 * event.loaded / event.total));
        } else if (event.type === HttpEventType.Response) {
          this.progress.set(null);
          this.busy.set(false);
          this.replace = false;
          this.preview.set(event.body);
        }
      },
      error: err => this.fail(err, 'The zip could not be checked.'),
    });
  }

  apply(): void {
    const token = this.preview()?.token;
    if (!token) return;
    this.busy.set(true);
    this.error.set('');
    this.audio.bulkApply(token, this.replace).subscribe({
      next: res => {
        this.busy.set(false);
        this.preview.set(null);
        this.done.set(res);
        this.file = null;
      },
      error: err => this.fail(err, 'The files could not be written.'),
    });
  }

  /** Forget the checked zip (and drop it on the server). */
  discard(): void {
    const token = this.preview()?.token;
    if (token) this.audio.bulkDiscard(token).subscribe({ error: () => {} });
    this.preview.set(null);
    this.error.set('');
  }

  toWrite(): number {
    const s = this.preview()?.summary;
    return s ? s.new + (this.replace ? s.replace : 0) : 0;
  }

  skipped(res: BulkAudioResult): BulkAudioEntry[] {
    return res.entries.filter(e => !e.written && e.action === 'replace');
  }

  failed(res: BulkAudioResult): BulkAudioEntry[] {
    return res.entries.filter(e => e.action === 'error');
  }

  size(bytes: number): string {
    return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  private fail(err: any, fallback: string): void {
    this.busy.set(false);
    this.progress.set(null);
    this.error.set(err?.error?.error || (err?.status === 413 ? 'The zip is too large.' : fallback));
  }
}
