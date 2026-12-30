import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';

import { EditorNode, EditorTree } from '../api/category-editor.service';
import { ProjectService } from '../api/project.service';
import { environment } from '../../environments/environment';
import { commonTestProviders } from '../testing/test-providers';
import { CategoryEditorComponent, visibleRows } from './category-editor.component';

const node = (id: number, name: string, parent_id: number | null, is_leaf = false): EditorNode =>
  ({ id, name, parent_id, is_leaf, order: id * 1000, aliases: [], view_slug: null });

const NODES: EditorNode[] = [
  node(1, 'Kurdish', null), node(2, 'morphs', 1), node(3, 'def', 2, true), node(4, 'indef', 2, true),
  node(5, 'phon', 1), node(6, 'velar', 5, true),
];

describe('visibleRows', () => {
  it('shows only expanded branches, with depth', () => {
    const rows = visibleRows(NODES, 1, new Set([2]), '');
    expect(rows.map(r => [r.node.name, r.depth, r.hasChildren, r.expanded]))
      .toEqual([['morphs', 0, true, true], ['def', 1, false, false], ['indef', 1, false, false], ['phon', 0, true, false]]);
  });

  it('a filter shows matches with their ancestors, opened', () => {
    const rows = visibleRows(NODES, 1, new Set(), 'VEL');
    expect(rows.map(r => r.node.name)).toEqual(['phon', 'velar']);
  });
});

describe('CategoryEditorComponent', () => {
  const base = `${environment.apiUrl}/category-edits`;
  let http: HttpTestingController;

  function setup(tree: Partial<EditorTree> = {}) {
    TestBed.configureTestingModule({
      imports: [CategoryEditorComponent],
      providers: [
        ...commonTestProviders(),
        { provide: ProjectService, useValue: { slug: 'rlb', get: () => of({ slug: 'kurd', name: 'Kurdish' }) } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ slug: 'kurd' }) } } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(CategoryEditorComponent);
    fixture.detectChanges();
    const req = http.expectOne(`${base}/tree/`);
    // The edited project, not the one the app shows (rlb).
    expect(req.request.headers.get('X-Project')).toBe('kurd');
    req.flush({ revision: 'r1', root_id: 1, locked: false, nodes: NODES, ...tree });
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance };
  }

  beforeEach(() => { rev = 1; });
  afterEach(() => http.verify());

  it('renders the tree and selects a category with its summary', () => {
    const { fixture, component } = setup();
    expect(fixture.nativeElement.textContent).toContain('velar');
    component.select(2);
    http.expectOne(`${base}/summary/?id=2`).flush({ id: 2, path: 'morphs', groups: 0, questions: 2, direct_links: 0,
      master_phrases: 1, phrases: 4, samples: 2, transcriptions: 0, answers: 0 });
    fixture.detectChanges();
    expect(component.nameDraft).toBe('morphs');
    expect(fixture.nativeElement.textContent).toContain('4 phrases in 2 samples');
  });

  it('renames with the current revision and offers undo', () => {
    const { fixture, component } = setup();
    component.select(3);
    http.expectOne(`${base}/summary/?id=3`).flush({ direct_links: 0 });
    component.nameDraft = 'definite';
    component.rename();
    const req = http.expectOne(`${base}/`);
    expect(req.request.body).toEqual(jasmine.objectContaining({ op: 'rename', id: 3, name: 'definite', revision: 'r1' }));
    req.flush({ plan: { summary: 'Rename', changes: [] }, applied: true, revision: 'r2',
      edit: { _key: 'e1', op: 'rename', summary: 'Rename “def” to “definite”', target_id: 3, changes: [] } });
    http.expectOne(`${base}/tree/`).flush({ revision: 'r2', root_id: 1, locked: false,
      nodes: NODES.map(n => n.id === 3 ? { ...n, name: 'definite' } : n) });
    http.expectOne(`${base}/summary/?id=3`).flush({ direct_links: 0 });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Rename “def” to “definite”');
    component.undo(component.lastEdit()!);
    http.expectOne(`${base}/e1/undo/`).flush({ plan: { summary: '', changes: [] }, applied: true, edit: null, revision: 'r3' });
    http.expectOne(`${base}/tree/`).flush({ revision: 'r3', root_id: 1, locked: false, nodes: NODES });
    http.expectOne(`${base}/summary/?id=3`).flush({ direct_links: 0 });
    expect(component.lastEdit()).toBeNull();
  });

  it('shows outline problems by line', () => {
    const { fixture, component } = setup();
    component.show('upload');
    component.outlineText = 'x  #999\n';
    component.previewOutline();
    http.expectOne(`${base}/outline/`).flush({ error: 'bad', problems: [{ row: 1, message: 'There is no category #999' }] },
      { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('There is no category #999');
  });

  /** Flush the edit, then the tree reload and the summary that follow it.
   *  Each edit must carry the revision of the tree it was made on. */
  let rev = 1;
  function finishEdit(body: object, selectId: number | null, nodes = NODES) {
    const req = http.expectOne(`${base}/`);
    expect(req.request.body).toEqual(jasmine.objectContaining({ ...body, revision: `r${rev}` }));
    rev += 1;
    req.flush({ plan: { summary: 'x', changes: [] }, applied: true, revision: `r${rev}`,
      edit: { _key: `e${rev}`, op: 'x', summary: 'Done', target_id: 99, changes: [] } });
    http.expectOne(`${base}/tree/`).flush({ revision: `r${rev}`, root_id: 1, locked: false, nodes });
    if (selectId !== null) http.expectOne(`${base}/summary/?id=${selectId}`).flush({ direct_links: 0 });
  }

  function pick(component: CategoryEditorComponent, id: number) {
    component.select(id);
    http.expectOne(`${base}/summary/?id=${id}`).flush({ direct_links: 0 });
  }

  it('adds at the top level, inside and below the selection', () => {
    const { component } = setup();
    const created = [...NODES, node(99, 'new', 1)];
    component.newName = 'top';
    component.add();
    finishEdit({ op: 'create', parent_id: 1, name: 'top', is_leaf: false }, 99, created);

    pick(component, 2);
    component.newName = 'inside';
    component.newIsLeaf = true;
    component.newWhere = 'child';
    component.add();
    finishEdit({ op: 'create', parent_id: 2, name: 'inside', is_leaf: true }, 99, created);

    pick(component, 3);
    component.newName = 'below';
    component.newWhere = 'sibling';
    component.add();
    // "def" is the first child of "morphs": the new one goes right after it.
    finishEdit({ op: 'create', parent_id: 2, name: 'below', position: 1 }, 99, created);
  });

  it('moves up and down among its siblings', () => {
    const { component } = setup();
    pick(component, 4);
    component.shift(-1);
    finishEdit({ op: 'reorder', id: 4, position: 0 }, 4);
    component.shift(1);
    finishEdit({ op: 'reorder', id: 4, position: 2 }, 4);
  });

  it('offers move targets outside its own subtree and moves there', () => {
    const { component } = setup();
    pick(component, 2);
    // Not itself, its children or its current parent (the top level).
    expect(component.moveTargets().map(t => t.id)).toEqual([1, 5, 6]);
    component.moveTarget = 5;
    component.move();
    finishEdit({ op: 'move', id: 2, parent_id: 5 }, 2);
  });

  it('after deleting, selects the parent (or nothing at the top level)', () => {
    const { component } = setup();
    pick(component, 6);
    component.remove();
    finishEdit({ op: 'delete', id: 6 }, 5, NODES.filter(n => n.id !== 6));
    expect(component.selectedId()).toBe(5);
    component.remove();
    finishEdit({ op: 'delete', id: 5 }, null, NODES.filter(n => n.id < 5));
    expect(component.selectedId()).toBeNull();
  });

  it('switches the type of the selected category', () => {
    const { component } = setup();
    pick(component, 3);
    component.setType(true);           // already a question: nothing sent
    component.setType(false);
    finishEdit({ op: 'set_type', id: 3, is_leaf: false }, 3);
  });

  it('shows the server message when someone else changed the tree', () => {
    const { fixture, component } = setup();
    pick(component, 3);
    component.nameDraft = 'definite';
    component.rename();
    http.expectOne(`${base}/`).flush({ error: 'The categories were changed in the meantime. Reload and try again.' },
      { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();
    expect(component.busy()).toBeFalse();
    expect(fixture.nativeElement.textContent).toContain('changed in the meantime');
  });

  it('previews an outline, then applies it and reloads the tree', () => {
    const { fixture, component } = setup();
    component.show('upload');
    component.deleteMissing = true;
    component.outlineText = 'morphs  #2\n  new one\n';
    component.previewOutline();
    const preview = http.expectOne(`${base}/outline/`);
    expect(preview.request.body).toEqual(jasmine.objectContaining({ dry_run: true, delete_missing: true }));
    const report = { stale: false, created: [{ row: 2, name: 'new one' }], renamed: [], moved: [], retyped: [], reordered: [],
      deleted: [], missing: [] };
    preview.flush({ plan: { summary: 'Upload outline: 1 new', changes: [] }, applied: false, report, edit: null });
    fixture.detectChanges();
    expect(component.outlineHasChanges).toBeTrue();
    expect(fixture.nativeElement.textContent).toContain('new one');

    component.applyOutline();
    const apply = http.expectOne(`${base}/outline/`);
    expect(apply.request.body).toEqual(jasmine.objectContaining({ dry_run: false }));
    apply.flush({ plan: { summary: 'Upload outline: 1 new', changes: [] }, applied: true, report, revision: 'r2',
      edit: { _key: 'e5', op: 'outline', summary: 'Upload outline: 1 new', target_id: null, changes: [] } });
    http.expectOne(`${base}/tree/`).flush({ revision: 'r2', root_id: 1, locked: false, nodes: [...NODES, node(7, 'new one', 2)] });
    expect(component.outlineApplied()).toBeTrue();
    expect(component.lastEdit()?._key).toBe('e5');
    expect(component.nodes().some(n => n.name === 'new one')).toBeTrue();
  });

  it('an unchanged outline has nothing to apply', () => {
    const { component } = setup();
    component.show('upload');
    component.previewOutline();
    http.expectOne(`${base}/outline/`).flush({ plan: { summary: 'Upload outline: no changes', changes: [] },
      applied: false, edit: null, report: { stale: false, created: [], renamed: [], moved: [], retyped: [], reordered: [],
        deleted: [], missing: [] } });
    expect(component.outlineHasChanges).toBeFalse();
  });

  it('lists history and undoes an older edit from there', () => {
    const { fixture, component } = setup();
    component.show('history');
    http.expectOne(`${base}/?limit=50`).flush([{ _key: 'e1', op: 'rename', summary: 'Rename “a” to “b”', target_id: 3, changes: [] }]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Rename “a” to “b”');
    component.undo(component.history()[0]);
    http.expectOne(`${base}/e1/undo/`).flush({ plan: { summary: '', changes: [] }, applied: true, edit: null, revision: 'r2' });
    http.expectOne(`${base}/tree/`).flush({ revision: 'r2', root_id: 1, locked: false, nodes: NODES });
    http.expectOne(`${base}/?limit=50`).flush([]);   // the open history panel is refreshed
  });

  it('runs the check, and a listed category can be selected', () => {
    const { fixture, component } = setup();
    component.show('integrity');
    http.expectOne(`${base}/integrity/`).flush({ problems: [{ code: 'names.duplicate_sibling', severity: 'error',
      message: 'Two siblings share a name', count: 1, items: [{ id: 4, name: 'indef', note: '' }], more: 0 }] });
    fixture.detectChanges();
    const link = [...fixture.nativeElement.querySelectorAll('a')].find((a: HTMLElement) => a.textContent!.includes('indef #4'));
    link.click();
    http.expectOne(`${base}/summary/?id=4`).flush({ direct_links: 0 });
    expect(component.selectedId()).toBe(4);
  });

  it('marks a category as a table, and knows the table of its descendants', () => {
    const { fixture, component } = setup();
    pick(component, 2);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Not shown as a table');
    component.setTable(true);
    const tabled = NODES.map(n => n.id === 2 ? { ...n, view_slug: 'auto-2' } : n);
    finishEdit({ op: 'set_table', id: 2, on: true }, 2, tabled);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Shown as a table');
    expect(component.tableLink(component.table()!)).toEqual({ view: 'auto-2', cat: 2, project: 'kurd' });
    expect(component.tableCount()).toBe(1);
    pick(component, 3);
    fixture.detectChanges();
    expect(component.table()?.id).toBe(2);
    expect(fixture.nativeElement.textContent).toContain('Part of the table');
    pick(component, 5);
    expect(component.tableBelow()).toBeNull();
    // The root's child "morphs" holds the table: a group above it can't be one.
    expect(component.isAutoTable(component.byId().get(2)!)).toBeTrue();
  });

  it('suggests tables as one edit', () => {
    const { component } = setup();
    component.suggestTables();
    finishEdit({ op: 'suggest_tables' }, null);
  });

  it('previews the automatic table of the selection', () => {
    const { fixture, component } = setup();
    pick(component, 2);
    component.showPreview();
    http.expectOne(`${base}/table-preview/?id=2`).flush({ slug: 'auto-2', title: 'morphs',
      spec: { sections: [{ heading: null, tables: [{ rows: [{ labels: ['def'], questionId: 3 },
        { labels: ['indef'], questionId: 4 }] }] }] } });
    fixture.detectChanges();
    const cells = [...fixture.nativeElement.querySelectorAll('.table-preview td')].map((td: HTMLElement) => td.textContent);
    expect(cells).toContain('def');
    expect(cells).toContain('indef');
  });

  it('hides editing for a locked project', () => {
    const { fixture } = setup({ locked: true });
    expect(fixture.nativeElement.textContent).toContain('not edited yet');
    expect(fixture.nativeElement.textContent).not.toContain('Add at the top level');
  });
});
