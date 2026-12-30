import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';

import { environment } from '../../environments/environment';

/** A language project: one language database (Romani, Kurdish, ...). */
export interface Project {
  slug: string;
  name: string;
  glottocode: string;
  family: string;
  latitude: number | null;
  longitude: number | null;
  description: string;
  is_public: boolean;
}

export interface CategoryOutline {
  name: string;
  tag: string | null;
  /** Existing category a new branch is added under (later uploads). */
  under: string | null;
  children: CategoryOutline[];
}

/** One kind of problem in an uploaded file, with the rows where it occurs
 *  (row = spreadsheet row number, header = 1); `more` rows aren't listed. */
export interface ProblemGroup {
  code: string;
  message: string;
  count: number;
  items: { row: number | null; column: string | null; value: string | null; note: string | null }[];
  more: number;
}

/** Answer of POST /projects/<slug>/import-dataset/ (preview or result). */
export interface DatasetImportResult {
  dry_run: boolean;
  /** 'initial': the project's first data; 'add': new samples for a project that has data. */
  mode: 'initial' | 'add';
  stats: Record<string, number>;
  warnings: ProblemGroup[];
  categories: CategoryOutline[];
  samples: string[];
  master_phrases: string[];
  batch_id?: string;
}

/** GET /projects/<slug>/summary/ */
export interface ProjectSummary {
  counts: Record<string, number>;
  has_data: boolean;
  users: string[];
}

export const DEFAULT_PROJECT = 'rlb';
const STORAGE_KEY = 'project';
const SLUG_PATTERN = /^[a-z][a-z0-9-]{1,29}$/;

/** Which project the app is showing, read once at startup: a `?project=`
 *  URL parameter (remembered), else the remembered choice, else Romani. */
export function initialProjectSlug(search: string, storage: Pick<Storage, 'getItem' | 'setItem'> | null): string {
  const fromUrl = new URLSearchParams(search).get('project')?.trim().toLowerCase();
  if (fromUrl && SLUG_PATTERN.test(fromUrl)) {
    try { storage?.setItem(STORAGE_KEY, fromUrl); } catch { /* storage blocked */ }
    return fromUrl;
  }
  let stored: string | null = null;
  try { stored = storage?.getItem(STORAGE_KEY) ?? null; } catch { /* storage blocked */ }
  return stored && SLUG_PATTERN.test(stored) ? stored : DEFAULT_PROJECT;
}

function browserStorage(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}

/**
 * The current project. Every API request carries its slug (X-Project header,
 * see auth.interceptor), and the server answers from that project's database.
 * The slug is fixed for the app's lifetime: switching projects reloads the
 * app, so no page or cache can mix data from two projects.
 */
@Injectable({ providedIn: 'root' })
export class ProjectService {
  readonly slug = initialProjectSlug(window.location.search, browserStorage());

  /** Projects visible to the current user (public ones, plus the user's). */
  readonly projects = signal<Project[]>([]);
  readonly current = computed(() => this.projects().find(p => p.slug === this.slug));

  private http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/projects`;

  /** Fetch the visible projects. If the current one isn't among them (gone,
   *  or not visible to this user), fall back to the default project. */
  load(): void {
    this.http.get<Project[]>(`${this.base}/`).subscribe({
      next: list => {
        this.projects.set(list);
        if (this.slug !== DEFAULT_PROJECT && !list.some(p => p.slug === this.slug)) {
          this.switchTo(DEFAULT_PROJECT);
        }
      },
      error: err => {
        this.projects.set([]);
        // The server answers 404 to any request for an unknown project.
        if (err?.status === 404 && this.slug !== DEFAULT_PROJECT) this.switchTo(DEFAULT_PROJECT);
      },
    });
  }

  // --- Admin (global admins; the dataset import also for project admins) ---

  get(slug: string): Observable<Project> {
    return this.http.get<Project>(`${this.base}/${slug}/`);
  }

  summary(slug: string): Observable<ProjectSummary> {
    return this.http.get<ProjectSummary>(`${this.base}/${slug}/summary/`);
  }

  create(project: Partial<Project>): Observable<Project & { log: string[] }> {
    return this.http.post<Project & { log: string[] }>(`${this.base}/`, project).pipe(tap(() => this.load()));
  }

  update(slug: string, changes: Partial<Project>): Observable<Project> {
    return this.http.patch<Project>(`${this.base}/${slug}/`, changes).pipe(tap(() => this.load()));
  }

  /** Drops the project's database. `confirm` must repeat the slug. */
  delete(slug: string, confirm: string): Observable<void> {
    return this.http.delete<void>(`${this.base}/${slug}/`, { params: { confirm } }).pipe(tap(() => this.load()));
  }

  /** Preview (dryRun) or run an upload of samples into `slug` from a long-format CSV. */
  importDataset(slug: string, file: File, opts: { dryRun: boolean; separator: string; visible: boolean; everyLevel?: boolean }):
      Observable<DatasetImportResult> {
    const form = new FormData();
    form.append('file', file);
    form.append('dry_run', String(opts.dryRun));
    form.append('separator', opts.separator);
    form.append('visible', String(opts.visible));
    form.append('every_level', String(opts.everyLevel ?? true));
    return this.http.post<DatasetImportResult>(`${this.base}/${slug}/import-dataset/`, form);
  }

  switchTo(slug: string): void {
    if (slug === this.slug) return;
    try { browserStorage()?.setItem(STORAGE_KEY, slug); } catch { /* storage blocked */ }
    // Start on Home: sample refs, category ids etc. in the current URL belong
    // to the old project.
    this.reload('/home');
  }

  /** Full page load (overridden in tests). */
  protected reload(url: string): void {
    window.location.assign(url);
  }
}
