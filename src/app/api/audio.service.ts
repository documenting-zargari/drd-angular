import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { environment } from '../../environments/environment';

/** Which recording of a sample: a phrase, one connected-speech segment, or
 *  the whole connected-speech recording. Mirrors the server's /audio/ kinds. */
export type AudioKind = 'phrase' | 'segment' | 'transcription';

/**
 * AudioService — global singleton for audio playback, the audio file URLs,
 * and uploading/deleting recordings (server: /audio/).
 *
 * Ensures only one clip plays at a time across all views.
 * Exposes `currentUrl$` so any component can highlight the
 * currently-playing item without polling.
 *
 * Designed to grow: timestamp-driven text-following, segment
 * queuing, and playback-rate control can be added here without
 * touching callers.
 */
@Injectable({ providedIn: 'root' })
export class AudioService {
  private readonly http = inject(HttpClient);
  /** Recordings changed in this session, by file URL → change time, so the
   *  browser fetches the new file instead of its cached copy. */
  private readonly changed = new Map<string, number>();
  private current: HTMLAudioElement | null = null;
  private readonly urlSubject = new BehaviorSubject<string | null>(null);
  private readonly playingSubject = new BehaviorSubject<boolean>(false);

  /** URL of the clip currently playing, or null. */
  readonly currentUrl$: Observable<string | null> = this.urlSubject.asObservable();

  /** True while audio is playing. */
  readonly isPlaying$: Observable<boolean> = this.playingSubject.asObservable();

  get currentUrl(): string | null { return this.urlSubject.value; }
  get isPlaying(): boolean { return this.playingSubject.value; }

  /** Play a URL. Stops any currently-playing clip first. */
  play(url: string): Promise<void> {
    this.stop();
    return new Promise((resolve, reject) => {
      const audio = new Audio(url);
      this.current = audio;
      this.urlSubject.next(url);

      audio.onloadstart = () => this.playingSubject.next(true);
      audio.onended = () => { this.clear(); resolve(); };
      audio.onerror = () => { this.clear(); reject(new Error('Audio failed to load')); };

      audio.play().catch(err => { this.clear(); reject(err); });
    });
  }

  /** Stop the currently-playing clip, if any. */
  stop(): void {
    if (!this.current) return;
    this.current.pause();
    this.current.currentTime = 0;
    this.current = null;
    this.clear();
  }

  private clear(): void {
    this.current = null;
    this.playingSubject.next(false);
    this.urlSubject.next(null);
  }

  // --- File URLs ---

  /** URL of one recording, as the client's nginx serves it under /mp3/. */
  fileUrl(sample: string, kind: AudioKind, ref?: string | number | null): string {
    const name = kind === 'phrase' ? `${sample}_${ref}`
      : kind === 'segment' ? `${sample}_SEG_${ref}`
      : `${sample}_TRANS`;
    const url = `${environment.audioUrl}/${sample}/${name}.mp3`;
    const version = this.changed.get(url);
    return version ? `${url}?v=${version}` : url;
  }

  // --- Upload / delete ---

  /** Names of the MP3 files a sample has. */
  listFiles(sample: string): Observable<{ sample: string; files: string[] }> {
    return this.http.get<{ sample: string; files: string[] }>(
      `${environment.apiUrl}/audio/?sample=${encodeURIComponent(sample)}`);
  }

  /** Upload (or replace) one recording. */
  upload(sample: string, kind: AudioKind, ref: string | number | null, file: File): Observable<any> {
    const form = new FormData();
    form.append('sample', sample);
    form.append('kind', kind);
    if (ref != null) form.append('ref', String(ref));
    form.append('file', file);
    return this.http.post(`${environment.apiUrl}/audio/`, form).pipe(
      tap(() => this.markChanged(sample, kind, ref)));
  }

  /** Delete one recording. */
  delete(sample: string, kind: AudioKind, ref: string | number | null): Observable<any> {
    const params = new URLSearchParams({ sample, kind });
    if (ref != null) params.set('ref', String(ref));
    return this.http.delete(`${environment.apiUrl}/audio/?${params}`).pipe(
      tap(() => this.markChanged(sample, kind, ref)));
  }

  private markChanged(sample: string, kind: AudioKind, ref: string | number | null): void {
    const url = this.fileUrl(sample, kind, ref).split('?')[0];
    if (this.current && this.urlSubject.value?.split('?')[0] === url) this.stop();
    this.changed.set(url, Date.now());
  }
}
