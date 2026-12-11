import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';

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

  /** Fetch the visible projects. If the current one isn't among them (gone,
   *  or not visible to this user), fall back to the default project. */
  load(): void {
    this.http.get<Project[]>(`${environment.apiUrl}/projects/`).subscribe({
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
