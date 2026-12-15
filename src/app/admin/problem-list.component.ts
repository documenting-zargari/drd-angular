import { Component, input } from '@angular/core';

import { ProblemGroup } from '../api/project.service';

/** Problems found in an uploaded file: one block per kind of problem, with
 *  the spreadsheet rows where it occurs (header = row 1). */
@Component({
  selector: 'app-problem-list',
  template: `
    @for (g of groups(); track g.code) {
      <div class="alert py-2 mb-2" [class.alert-danger]="severity() === 'error'"
           [class.alert-warning]="severity() === 'warning'">
        <div>
          <i class="bi me-1" [class.bi-x-circle-fill]="severity() === 'error'"
             [class.bi-exclamation-triangle-fill]="severity() === 'warning'"></i>
          {{ g.message }}
          @if (g.count > 1) { <span class="badge text-bg-light border ms-1">{{ g.count }}×</span> }
        </div>
        @if (g.items.length) {
          <details class="mt-1" [open]="severity() === 'error'">
            <summary class="small">{{ g.items.length === 1 ? 'Where' : 'Where (' + g.count + ')' }}</summary>
            <table class="table table-sm table-borderless small mb-0 mt-1 problem-table">
              <thead><tr><th>Row</th><th>Column</th><th>Value</th><th></th></tr></thead>
              <tbody>
                @for (i of g.items; track $index) {
                  <tr>
                    <td class="text-nowrap">{{ i.row ?? '' }}</td>
                    <td><code>{{ i.column ?? '' }}</code></td>
                    <td class="text-break">{{ i.value === '' ? '(empty)' : (i.value ?? '') }}</td>
                    <td class="text-muted">{{ i.note ?? '' }}</td>
                  </tr>
                }
              </tbody>
            </table>
            @if (g.more) {
              <div class="small text-muted">… and {{ g.more }} more {{ g.more === 1 ? 'row' : 'rows' }} with the same problem.</div>
            }
          </details>
        }
      </div>
    }
  `,
  styles: [`.problem-table { background: transparent; } .problem-table td, .problem-table th { background: transparent; }`],
})
export class ProblemListComponent {
  readonly groups = input.required<ProblemGroup[]>();
  readonly severity = input<'error' | 'warning'>('error');
}
