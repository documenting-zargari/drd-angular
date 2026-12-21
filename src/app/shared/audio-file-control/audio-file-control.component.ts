import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { AudioKind, AudioService } from '../../api/audio.service';

/**
 * Upload / replace / delete one audio recording (a phrase, a segment or a
 * sample's whole connected-speech recording). Shown only to editors; the
 * server checks the permission again.
 *
 * Emits `changed` with whether the recording now exists, so the parent can
 * update its row (e.g. a phrase's has_recording flag).
 */
@Component({
  selector: 'app-audio-file-control',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="d-flex align-items-center flex-wrap gap-2">
      <input #fileInput type="file" accept=".mp3,audio/mpeg" class="d-none"
             (change)="onFileChosen(fileInput)">
      <ng-container *ngIf="!confirmingDelete">
        <button type="button" class="btn btn-outline-secondary btn-sm" [disabled]="busy"
                (click)="fileInput.click()" [title]="hasRecording ? 'Replace the audio file' : 'Upload an MP3 file'">
          <span *ngIf="busy" class="spinner-border spinner-border-sm me-1" role="status"></span>
          <i *ngIf="!busy" class="bi bi-upload me-1"></i>{{ hasRecording ? 'Replace audio' : 'Upload audio' }}
        </button>
        <button *ngIf="hasRecording" type="button" class="btn btn-outline-danger btn-sm" [disabled]="busy"
                (click)="confirmingDelete = true" title="Delete the audio file">
          <i class="bi bi-trash"></i>
        </button>
      </ng-container>
      <ng-container *ngIf="confirmingDelete">
        <span class="text-danger small">Delete this audio file?</span>
        <button type="button" class="btn btn-outline-secondary btn-sm" [disabled]="busy"
                (click)="confirmingDelete = false">Cancel</button>
        <button type="button" class="btn btn-danger btn-sm" [disabled]="busy" (click)="remove()">
          <span *ngIf="busy" class="spinner-border spinner-border-sm me-1" role="status"></span>Yes, delete
        </button>
      </ng-container>
      <span *ngIf="message" class="small text-success">{{ message }}</span>
      <span *ngIf="error" class="small text-danger">{{ error }}</span>
    </div>
  `,
})
export class AudioFileControlComponent {
  private readonly audio = inject(AudioService);

  @Input({ required: true }) sample!: string;
  @Input({ required: true }) kind!: AudioKind;
  /** phrase_ref or segment_no; leave out for the whole recording. */
  @Input() ref: string | number | null = null;
  @Input() hasRecording = false;
  @Output() changed = new EventEmitter<boolean>();

  busy = false;
  confirmingDelete = false;
  message = '';
  error = '';

  onFileChosen(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';  // choosing the same file again still fires (change)
    if (!file) return;
    this.start();
    this.audio.upload(this.sample, this.kind, this.ref, file).subscribe({
      next: () => this.done(true, this.hasRecording ? 'Audio replaced.' : 'Audio uploaded.'),
      error: (err) => this.fail(err, 'Upload failed.'),
    });
  }

  remove(): void {
    this.start();
    this.audio.delete(this.sample, this.kind, this.ref).subscribe({
      next: () => this.done(false, 'Audio deleted.'),
      error: (err) => {
        // Already gone on the server: the flag has been cleared there too.
        if (err?.status === 404) this.done(false, 'Audio was already gone.');
        else this.fail(err, 'Delete failed.');
      },
    });
  }

  private start(): void {
    this.busy = true;
    this.message = '';
    this.error = '';
  }

  private done(exists: boolean, message: string): void {
    this.busy = false;
    this.confirmingDelete = false;
    this.hasRecording = exists;
    this.message = message;
    this.changed.emit(exists);
  }

  private fail(err: any, fallback: string): void {
    this.busy = false;
    this.confirmingDelete = false;
    this.error = err?.error?.error || (err?.status === 413 ? 'File is too large.' : fallback);
  }
}
