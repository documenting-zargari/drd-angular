import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../environments/environment';

/** One category as the editor sees it (GET /category-edits/tree/). */
export interface EditorNode {
  id: number;
  name: string;
  parent_id: number | null;
  is_leaf: boolean | null;
  order: number | null;
  aliases: string[] | null;
  view_slug: string | null;
}

export interface EditorTree {
  revision: string;
  root_id: number;
  /** The project can be viewed but not edited (Romani, for now). */
  locked: boolean;
  nodes: EditorNode[];
}

/** What hangs on a category and its subtree. */
export interface CategorySummary {
  id: number;
  path: string;
  groups: number;
  questions: number;
  /** Documents linked to this category itself: decides delete / type change. */
  direct_links: number;
  master_phrases: number;
  phrases: number;
  samples: number;
  transcriptions: number;
  answers: number;
}

export interface PlanChange {
  kind: 'set' | 'insert' | 'remove';
  collection: string;
  doc_id: number | null;
  field: string | null;
  before: any;
  after: any;
}

export interface CategoryEdit {
  _key: string;
  op: string;
  summary: string;
  actor: string | null;
  timestamp: string;
  target_id: number | null;
  undoes?: string | null;
  undone_by?: string | null;
  changes: PlanChange[];
}

/** Changes an outline upload would make (or made). */
export interface OutlineReport {
  stale: boolean;
  created: { row: number; name: string }[];
  renamed: { id: number; from: string; to: string }[];
  moved: { id: number; name: string; from: string; to: string }[];
  retyped: { id: number; name: string; to: string }[];
  reordered: number;
  deleted: { id: number; name: string; path: string }[];
  missing: { id: number; name: string; path: string; links: number; deletable: boolean }[];
}

export interface EditResult {
  plan: { op: string; summary: string; changes: PlanChange[] };
  applied: boolean;
  edit: CategoryEdit | null;
  revision: string;
  report?: OutlineReport;
}

export interface IntegrityProblem {
  code: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  count: number;
  items: { id: number | null; name: string | null; note: string }[];
  more: number;
}

/** An automatic table: sections of rows, each row a research question
 *  labelled with its path below the section. */
export interface TablePreview {
  slug: string;
  title: string;
  spec: { sections: { heading: string | null; tables: { rows: { labels: string[]; questionId: number }[] }[] }[] };
}

export type EditOp =
  | { op: 'rename'; id: number; name: string }
  | { op: 'create'; parent_id: number; name: string; is_leaf?: boolean; position?: number }
  | { op: 'reorder'; id: number; position: number }
  | { op: 'move'; id: number; parent_id: number; position?: number }
  | { op: 'delete'; id: number }
  | { op: 'set_type'; id: number; is_leaf: boolean }
  | { op: 'set_table'; id: number; on: boolean }
  | { op: 'suggest_tables' };

/** The category editor API (/category-edits/) of one project. Every call
 *  names the project explicitly: the editor works on the project being
 *  administered, which needn't be the one the app is showing. */
@Injectable({ providedIn: 'root' })
export class CategoryEditorService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/category-edits`;

  private opts(slug: string) {
    return { headers: new HttpHeaders({ 'X-Project': slug }) };
  }

  tree(slug: string): Observable<EditorTree> {
    return this.http.get<EditorTree>(`${this.base}/tree/`, this.opts(slug));
  }

  /** The automatic table of a category (whether it is marked as a table or not). */
  tablePreview(slug: string, id: number): Observable<TablePreview> {
    return this.http.get<TablePreview>(`${this.base}/table-preview/?id=${id}`, this.opts(slug));
  }

  summary(slug: string, id: number): Observable<CategorySummary> {
    return this.http.get<CategorySummary>(`${this.base}/summary/?id=${id}`, this.opts(slug));
  }

  edit(slug: string, op: EditOp, revision?: string, dryRun = false): Observable<EditResult> {
    return this.http.post<EditResult>(`${this.base}/`, { ...op, revision, dry_run: dryRun }, this.opts(slug));
  }

  history(slug: string, limit = 50): Observable<CategoryEdit[]> {
    return this.http.get<CategoryEdit[]>(`${this.base}/?limit=${limit}`, this.opts(slug));
  }

  undo(slug: string, key: string): Observable<EditResult> {
    return this.http.post<EditResult>(`${this.base}/${key}/undo/`, {}, this.opts(slug));
  }

  integrity(slug: string): Observable<{ errors: number; problems: IntegrityProblem[] }> {
    return this.http.get<{ errors: number; problems: IntegrityProblem[] }>(`${this.base}/integrity/`, this.opts(slug));
  }

  downloadOutline(slug: string): Observable<string> {
    return this.http.get(`${this.base}/outline/`, { ...this.opts(slug), responseType: 'text' });
  }

  uploadOutline(slug: string, text: string, dryRun: boolean, deleteMissing: boolean): Observable<EditResult> {
    return this.http.post<EditResult>(`${this.base}/outline/`,
      { text, dry_run: dryRun, delete_missing: deleteMissing }, this.opts(slug));
  }
}
