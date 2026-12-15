import { Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { Project } from '../api/project.service';
import { InfoTipComponent } from '../shared/info-tip/info-tip.component';

/** "Kurdish Dialects" -> "kurdish-dialects" (the server's slug rule). */
export function slugify(name: string): string {
  return name
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^[^a-z]+/, '')
    .replace(/-+$/, '')
    .slice(0, 30)
    .replace(/-+$/, '');
}

/** The metadata form of a project, shared by "New project" and "Edit". */
@Component({
  selector: 'app-project-details-form',
  imports: [FormsModule, InfoTipComponent],
  template: `
    <form (ngSubmit)="save.emit(draft())" #f="ngForm">
      <div class="row g-3">
        <div class="col-md-7">
          <label class="form-label" for="p-name">Name</label>
          <input id="p-name" class="form-control" name="name" required [(ngModel)]="draft().name"
                 (ngModelChange)="onNameChange($event)" placeholder="e.g. Kurdish Dialects">
          <div class="form-text">Shown in the page header and the project switcher.</div>
        </div>
        <div class="col-md-5">
          <label class="form-label" for="p-slug">
            Short name (slug)
            <app-info-tip label="the slug">
              A short ID for the project, used in links and behind the scenes:
              <code>beta.romanidb.eu/?project=<strong>kurdish</strong></code>.
              Lowercase letters, digits and hyphens, starting with a letter (2–30 characters).
              It is filled in from the name; change it if you like a shorter one.
              <strong>It can't be changed once the project exists</strong>, because links and user roles use it.
            </app-info-tip>
          </label>
          <input id="p-slug" class="form-control" name="slug" required pattern="[a-z][a-z0-9-]{1,29}"
                 [readonly]="!isNew()" [(ngModel)]="draft().slug" (ngModelChange)="slugEdited = true"
                 placeholder="kurdish">
          @if (isNew()) {
            <div class="form-text">Link: <code>?project={{ draft().slug || '…' }}</code></div>
          } @else {
            <div class="form-text">Fixed once the project exists.</div>
          }
        </div>
        <div class="col-md-4">
          <label class="form-label" for="p-glotto">
            Glottocode
            <app-info-tip label="the Glottocode">
              The language's identifier in <a href="https://glottolog.org" target="_blank" rel="noopener">Glottolog</a>,
              the reference catalogue of the world's languages: four letters and four digits, e.g.
              <code>kurd1259</code> for Kurdish or <code>roma1329</code> for Romani. Search the language on
              glottolog.org and copy the code shown next to its name. Optional, but it links the project to
              other language resources.
            </app-info-tip>
          </label>
          <input id="p-glotto" class="form-control" name="glottocode" maxlength="8"
                 pattern="([a-z0-9]{4}[0-9]{4})?" [(ngModel)]="draft().glottocode" placeholder="kurd1259">
        </div>
        <div class="col-md-8">
          <label class="form-label" for="p-family">
            Language family
            <app-info-tip label="the language family">
              The top-level family as listed in Glottolog, e.g. <em>Indo-European</em> or <em>Afro-Asiatic</em>.
              For information only.
            </app-info-tip>
          </label>
          <input id="p-family" class="form-control" name="family" [(ngModel)]="draft().family"
                 placeholder="e.g. Indo-European">
        </div>
        <div class="col-12">
          <label class="form-label" for="p-desc">Description</label>
          <textarea id="p-desc" class="form-control" name="description" rows="2"
                    [(ngModel)]="draft().description" placeholder="Where the data comes from, who collected it…"></textarea>
        </div>
        <div class="col-12">
          <div class="form-check">
            <input id="p-public" class="form-check-input" type="checkbox" name="is_public"
                   [disabled]="lockPublic()" [(ngModel)]="draft().is_public">
            <label class="form-check-label" for="p-public">
              Public
              <app-info-tip label="public projects">
                <strong>Public:</strong> everyone, also without logging in, can choose this project and browse it.<br>
                <strong>Not public:</strong> only global admins and users who have a role on this project see it.
                Keep a new project non-public until its data has been checked; give testers a role under
                <em>Users</em>.
              </app-info-tip>
            </label>
          </div>
        </div>
      </div>
      <button class="btn btn-primary mt-3" type="submit" [disabled]="f.invalid || busy()">
        @if (busy()) { <span class="spinner-border spinner-border-sm me-1"></span> }
        {{ submitLabel() }}
      </button>
    </form>
  `,
})
export class ProjectDetailsFormComponent {
  readonly draft = input.required<Partial<Project>>();
  readonly isNew = input(false);
  readonly lockPublic = input(false);
  readonly busy = input(false);
  readonly submitLabel = input('Save');
  readonly save = output<Partial<Project>>();

  slugEdited = false;

  onNameChange(name: string): void {
    if (this.isNew() && !this.slugEdited) this.draft().slug = slugify(name);
  }
}
