import { SlicePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';

import {
  CategoryEdit, CategoryEditorService, CategorySummary, EditOp, EditResult, EditorNode, EditorTree,
  IntegrityProblem, OutlineReport, TablePreview,
} from '../api/category-editor.service';
import { ProjectService } from '../api/project.service';
import { InfoTipComponent } from '../shared/info-tip/info-tip.component';
import { apiError } from './api-error';

/** One visible line of the tree. */
export interface TreeRow {
  node: EditorNode;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
}

/** Children lists by parent id, in sibling order (the server sends the
 *  nodes sorted by order, then id). */
export function childrenByParent(nodes: EditorNode[]): Map<number | null, EditorNode[]> {
  const map = new Map<number | null, EditorNode[]>();
  for (const n of nodes) {
    const list = map.get(n.parent_id) ?? [];
    list.push(n);
    map.set(n.parent_id, list);
  }
  return map;
}

/** The lines to show: everything under `rootId` that is expanded, or, with a
 *  filter, every match plus its ancestors (opened). */
export function visibleRows(nodes: EditorNode[], rootId: number, expanded: Set<number>, filter: string): TreeRow[] {
  const kids = childrenByParent(nodes);
  const needle = filter.trim().toLocaleLowerCase();
  let keep: Set<number> | null = null;
  if (needle) {
    const byId = new Map(nodes.map(n => [n.id, n]));
    keep = new Set<number>();
    for (const n of nodes) {
      if (n.id === rootId || !(n.name ?? '').toLocaleLowerCase().includes(needle)) continue;
      for (let cur: EditorNode | undefined = n; cur && cur.id !== rootId && !keep.has(cur.id);
           cur = byId.get(cur.parent_id ?? -1)) {
        keep.add(cur.id);
      }
    }
  }
  const rows: TreeRow[] = [];
  const walk = (parentId: number, depth: number) => {
    for (const n of kids.get(parentId) ?? []) {
      if (keep && !keep.has(n.id)) continue;
      const hasChildren = (kids.get(n.id) ?? []).length > 0;
      const open = keep ? true : expanded.has(n.id);
      rows.push({ node: n, depth, hasChildren, expanded: open });
      if (hasChildren && open) walk(n.id, depth + 1);
    }
  };
  walk(rootId, 0);
  return rows;
}

type Panel = 'none' | 'upload' | 'history' | 'integrity';

/** Admin › Projects › <project> › Categories: view and edit the category tree. */
@Component({
  selector: 'app-category-editor',
  imports: [FormsModule, RouterLink, SlicePipe, InfoTipComponent],
  templateUrl: './category-editor.component.html',
  styles: [`
    .tree { max-height: 70vh; overflow-y: auto; }
    .tree-row { cursor: pointer; border-radius: .25rem; padding: .1rem .25rem; white-space: nowrap; }
    .tree-row:hover { background: var(--bs-tertiary-bg); }
    .tree-row.selected { background: var(--bs-primary-bg-subtle); }
    .twisty { display: inline-block; width: 1.1rem; color: var(--bs-secondary-color); }
    .outline-text { font-family: var(--bs-font-monospace); font-size: .85rem; }
    .table-preview { max-height: 22rem; overflow-y: auto; }
    pre.example { background: var(--bs-tertiary-bg); padding: .5rem .75rem; border-radius: .375rem; }
  `],
})
export class CategoryEditorComponent {
  private readonly api = inject(CategoryEditorService);
  private readonly projects = inject(ProjectService);
  readonly slug = inject(ActivatedRoute).snapshot.paramMap.get('slug')!;

  readonly projectName = signal(this.slug);
  readonly tree = signal<EditorTree | null>(null);
  readonly expanded = signal(new Set<number>());
  readonly filter = signal('');
  readonly selectedId = signal<number | null>(null);
  readonly summary = signal<CategorySummary | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  /** The latest edit made here, offered for undo. */
  readonly lastEdit = signal<CategoryEdit | null>(null);
  readonly panel = signal<Panel>('none');
  readonly preview = signal<TablePreview | null>(null);

  // Details form
  nameDraft = '';
  newName = '';
  newIsLeaf = false;
  newWhere: 'child' | 'sibling' = 'child';
  moveTarget: number | null = null;
  confirmDelete = false;

  // Panels
  readonly history = signal<CategoryEdit[]>([]);
  readonly integrity = signal<IntegrityProblem[] | null>(null);
  outlineText = '';
  deleteMissing = false;
  readonly outlineReport = signal<OutlineReport | null>(null);
  readonly outlineSummary = signal('');
  readonly outlineProblems = signal<{ row: number; message: string }[]>([]);
  readonly outlineApplied = signal(false);

  readonly locked = computed(() => this.tree()?.locked ?? true);
  readonly nodes = computed(() => this.tree()?.nodes ?? []);
  readonly byId = computed(() => new Map(this.nodes().map(n => [n.id, n])));
  readonly kids = computed(() => childrenByParent(this.nodes()));
  readonly rows = computed(() => {
    const t = this.tree();
    return t ? visibleRows(t.nodes, t.root_id, this.expanded(), this.filter()) : [];
  });
  readonly selected = computed(() => this.byId().get(this.selectedId() ?? -1) ?? null);
  readonly siblings = computed(() => {
    const s = this.selected();
    return s ? this.kids().get(s.parent_id) ?? [] : [];
  });
  readonly siblingIndex = computed(() => this.siblings().findIndex(n => n.id === this.selectedId()));
  readonly counts = computed(() => {
    const ns = this.nodes().filter(n => n.id !== this.tree()?.root_id);
    return { all: ns.length, questions: ns.filter(n => n.is_leaf).length };
  });
  /** Where the selected category may be moved: any group outside its own subtree. */
  readonly moveTargets = computed(() => {
    const s = this.selected();
    const t = this.tree();
    if (!s || !t) return [];
    const inside = new Set<number>();
    const stack = [s.id];
    while (stack.length) {
      const id = stack.pop()!;
      inside.add(id);
      for (const c of this.kids().get(id) ?? []) stack.push(c.id);
    }
    const targets = [{ id: t.root_id, label: '(top level)' }];
    for (const row of visibleRows(t.nodes, t.root_id, new Set(t.nodes.map(n => n.id)), '')) {
      if (!inside.has(row.node.id) && row.node.id !== s.parent_id) {
        targets.push({ id: row.node.id, label: this.path(row.node.id) });
      }
    }
    return targets;
  });

  /** The table the selected category belongs to (itself or an ancestor). */
  readonly table = computed((): EditorNode | null => {
    const root = this.tree()?.root_id;
    for (let n: EditorNode | undefined | null = this.selected(); n && n.id !== root;
         n = this.byId().get(n.parent_id ?? -1)) {
      if (n.view_slug) return n;
    }
    return null;
  });
  /** A table below the selected category (then it can't be one itself). */
  readonly tableBelow = computed((): EditorNode | null => {
    const s = this.selected();
    if (!s) return null;
    const stack = [...(this.kids().get(s.id) ?? [])];
    while (stack.length) {
      const n = stack.pop()!;
      if (n.view_slug) return n;
      stack.push(...(this.kids().get(n.id) ?? []));
    }
    return null;
  });
  readonly tableCount = computed(() => this.nodes().filter(n => n.view_slug).length);

  /** Query parameters that open a table on the Tables page, in this project. */
  tableLink(node: EditorNode): Record<string, string | number> {
    return { view: node.view_slug!, cat: node.id, project: this.slug };
  }

  isAutoTable(node: EditorNode | null): boolean {
    return !!node?.view_slug?.startsWith('auto-');
  }

  constructor() {
    this.projects.get(this.slug).subscribe({ next: p => this.projectName.set(p.name), error: () => {} });
    this.load(true);
  }

  load(first = false): void {
    this.api.tree(this.slug).subscribe({
      next: t => {
        this.tree.set(t);
        if (first) {
          // Small trees open fully; big ones show the top level.
          const open = t.nodes.length <= 150 ? t.nodes.map(n => n.id) : [];
          this.expanded.set(new Set(open));
        }
        if (this.selectedId() !== null && !t.nodes.some(n => n.id === this.selectedId())) this.select(null);
      },
      error: err => this.error.set(apiError(err)),
    });
  }

  path(id: number | null): string {
    const names: string[] = [];
    const root = this.tree()?.root_id;
    for (let n = this.byId().get(id ?? -1); n && n.id !== root; n = this.byId().get(n.parent_id ?? -1)) {
      names.unshift(n.name);
    }
    return names.join(' › ');
  }

  toggle(row: TreeRow, event: Event): void {
    event.stopPropagation();
    const next = new Set(this.expanded());
    if (next.has(row.node.id)) next.delete(row.node.id); else next.add(row.node.id);
    this.expanded.set(next);
  }

  setAllExpanded(open: boolean): void {
    this.expanded.set(new Set(open ? this.nodes().map(n => n.id) : []));
  }

  select(id: number | null): void {
    this.selectedId.set(id);
    this.summary.set(null);
    this.confirmDelete = false;
    this.moveTarget = null;
    this.newName = '';
    this.preview.set(null);
    const node = this.byId().get(id ?? -1);
    this.nameDraft = node?.name ?? '';
    if (id !== null) {
      this.api.summary(this.slug, id).subscribe({ next: s => this.summary.set(s), error: () => {} });
    }
  }

  /** Apply one edit; reload the tree and keep `selectAfter` (or the new category) selected. */
  private run(op: EditOp, selectAfter?: number | null): void {
    this.busy.set(true);
    this.error.set('');
    this.api.edit(this.slug, op, this.tree()?.revision).subscribe({
      next: res => this.afterEdit(res, selectAfter === undefined ? res.edit?.target_id ?? null : selectAfter),
      error: err => { this.busy.set(false); this.error.set(apiError(err)); },
    });
  }

  private afterEdit(res: EditResult, selectAfter: number | null): void {
    this.busy.set(false);
    if (res.edit) this.lastEdit.set(res.edit);
    this.api.tree(this.slug).subscribe(t => {
      this.tree.set(t);
      const sel = selectAfter ?? this.selectedId();
      if (sel !== null && t.nodes.some(n => n.id === sel)) {
        // Make the selection visible.
        const open = new Set(this.expanded());
        for (let n = t.nodes.find(x => x.id === sel); n; n = t.nodes.find(x => x.id === n!.parent_id)) {
          if (n.parent_id !== null) open.add(n.parent_id);
        }
        this.expanded.set(open);
        this.select(sel);
      } else {
        this.select(null);
      }
      if (this.panel() === 'history') this.openHistory();
    });
  }

  setTable(on: boolean): void {
    const s = this.selected();
    if (s) this.run({ op: 'set_table', id: s.id, on }, s.id);
  }

  suggestTables(): void {
    this.run({ op: 'suggest_tables' }, this.selectedId());
  }

  /** Show what the selected category's automatic table looks like. */
  showPreview(): void {
    const s = this.selected();
    if (!s) return;
    this.api.tablePreview(this.slug, s.id).subscribe({
      next: p => { if (this.selectedId() === s.id) this.preview.set(p); },
      error: err => this.error.set(apiError(err)),
    });
  }

  rename(): void {
    const s = this.selected();
    if (s && this.nameDraft.trim() && this.nameDraft.trim() !== s.name) {
      this.run({ op: 'rename', id: s.id, name: this.nameDraft }, s.id);
    }
  }

  setType(isLeaf: boolean): void {
    const s = this.selected();
    if (s && !!s.is_leaf !== isLeaf) this.run({ op: 'set_type', id: s.id, is_leaf: isLeaf }, s.id);
  }

  add(): void {
    const s = this.selected();
    const t = this.tree();
    if (!t || !this.newName.trim()) return;
    const op: EditOp = !s
      ? { op: 'create', parent_id: t.root_id, name: this.newName, is_leaf: this.newIsLeaf }
      : this.newWhere === 'child'
        ? { op: 'create', parent_id: s.id, name: this.newName, is_leaf: this.newIsLeaf }
        : { op: 'create', parent_id: s.parent_id!, name: this.newName, is_leaf: this.newIsLeaf,
            position: this.siblingIndex() + 1 };
    this.run(op);
  }

  shift(delta: number): void {
    const s = this.selected();
    if (s) this.run({ op: 'reorder', id: s.id, position: this.siblingIndex() + delta }, s.id);
  }

  move(): void {
    const s = this.selected();
    if (s && this.moveTarget !== null) this.run({ op: 'move', id: s.id, parent_id: this.moveTarget }, s.id);
  }

  remove(): void {
    const s = this.selected();
    if (s) this.run({ op: 'delete', id: s.id }, s.parent_id === this.tree()?.root_id ? null : s.parent_id);
  }

  undo(edit: CategoryEdit): void {
    this.busy.set(true);
    this.error.set('');
    this.api.undo(this.slug, edit._key).subscribe({
      next: res => {
        if (this.lastEdit()?._key === edit._key) this.lastEdit.set(null);
        this.afterEdit({ ...res, edit: null }, this.selectedId());
      },
      error: err => { this.busy.set(false); this.error.set(apiError(err)); },
    });
  }

  // --- panels ---

  show(panel: Panel): void {
    this.panel.set(this.panel() === panel ? 'none' : panel);
    if (this.panel() === 'history') this.openHistory();
    if (this.panel() === 'integrity') this.runIntegrity();
  }

  openHistory(): void {
    this.api.history(this.slug).subscribe({ next: h => this.history.set(h), error: err => this.error.set(apiError(err)) });
  }

  runIntegrity(): void {
    this.integrity.set(null);
    this.api.integrity(this.slug).subscribe({
      next: r => this.integrity.set(r.problems),
      error: err => this.error.set(apiError(err)),
    });
  }

  download(): void {
    this.api.downloadOutline(this.slug).subscribe({
      next: text => {
        const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = `categories-${this.slug}.txt`;
        a.click();
        URL.revokeObjectURL(url);
      },
      error: err => this.error.set(apiError(err)),
    });
  }

  /** Start editing in the box from the current tree. */
  loadCurrentIntoBox(): void {
    this.api.downloadOutline(this.slug).subscribe({
      next: text => { this.outlineText = text; this.resetOutlineResult(); },
      error: err => this.error.set(apiError(err)),
    });
  }

  readFile(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    file.text().then(text => { this.outlineText = text; this.resetOutlineResult(); });
  }

  resetOutlineResult(): void {
    this.outlineReport.set(null);
    this.outlineSummary.set('');
    this.outlineProblems.set([]);
    this.outlineApplied.set(false);
  }

  previewOutline(): void { this.sendOutline(true); }

  applyOutline(): void { this.sendOutline(false); }

  private sendOutline(dryRun: boolean): void {
    this.busy.set(true);
    this.error.set('');
    this.outlineProblems.set([]);
    const req: Observable<EditResult> = this.api.uploadOutline(this.slug, this.outlineText, dryRun, this.deleteMissing);
    req.subscribe({
      next: res => {
        this.busy.set(false);
        this.outlineReport.set(res.report ?? null);
        this.outlineSummary.set(res.plan.summary);
        this.outlineApplied.set(res.applied);
        if (res.applied) this.afterEdit(res, this.selectedId());
      },
      error: err => {
        this.busy.set(false);
        this.outlineReport.set(null);
        if (err?.status === 400 && Array.isArray(err.error?.problems)) this.outlineProblems.set(err.error.problems);
        else this.error.set(apiError(err));
      },
    });
  }

  get outlineHasChanges(): boolean {
    return !!this.outlineReport() && !this.outlineSummary().endsWith('no changes');
  }
}
