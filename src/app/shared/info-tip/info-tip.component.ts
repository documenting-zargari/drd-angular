import { Component, ElementRef, HostListener, inject, input, signal } from '@angular/core';

/**
 * A small (i) button that opens a short explanation next to it. Click or
 * Enter/Space opens; Escape, a click outside or the button again closes.
 * The text is the projected content: <app-info-tip label="Slug">…</app-info-tip>
 */
@Component({
  selector: 'app-info-tip',
  template: `
    <button type="button" class="btn btn-link p-0 ms-1 align-baseline info-tip-btn"
            [attr.aria-label]="'About ' + label()" [attr.aria-expanded]="open()" (click)="toggle($event)">
      <i class="bi bi-info-circle"></i>
    </button>
    @if (open()) {
      <div class="info-tip-pop shadow-sm small" role="note"><ng-content /></div>
    }
  `,
  styles: [`
    :host { position: relative; display: inline-block; }
    .info-tip-btn { line-height: 1; font-size: .9em; text-decoration: none; }
    .info-tip-pop {
      position: absolute; z-index: 1050; top: 1.6em; left: -.5rem; width: min(22rem, 80vw);
      padding: .6rem .75rem; background: var(--bs-body-bg); color: var(--bs-body-color);
      border: 1px solid var(--bs-border-color); border-radius: .375rem; font-weight: normal;
    }
  `],
})
export class InfoTipComponent {
  readonly label = input('this field');
  readonly open = signal(false);
  private readonly host = inject(ElementRef<HTMLElement>);

  toggle(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.open.update(v => !v);
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.open.set(false);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.open.set(false);
  }
}
