import { AfterViewInit, Component, OnDestroy, OnInit, inject } from '@angular/core';
import * as L from 'leaflet';

// Fix Leaflet default marker icon paths broken by Angular bundler
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: '/media/marker-icon.png',
  iconRetinaUrl: '/media/marker-icon-2x.png',
  shadowUrl: '/media/marker-shadow.png',
});
import { Subscription, timer } from 'rxjs';
import { AudioService, AudioZipCheck, describeZip } from '../../api/audio.service';
import { DataService } from '../../api/data.service';
import { SearchStateService } from '../../api/search-state.service';
import { UserService } from '../../api/user.service';
import { PageTitleService } from '../../api/page-title.service';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-sample-detail',
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './sample-detail.component.html',
  styleUrl: './sample-detail.component.scss'
})
export class SampleDetailComponent implements OnInit, AfterViewInit, OnDestroy {
  sample: any = null;
  countryInfo: any = null;
  mapInitialized = false;
  errorMessage: string = '';
  showErrorModal: boolean = false;

  // Edit dialog state
  showEditModal = false;
  editData: any = {};
  editSaving = false;
  editError = '';
  editSuccess = '';
  canEdit = false;

  annotationsOpen = false;
  sourcesOpen = false;
  saveToast = false;

  private map: L.Map | undefined;
  mapHeight = 400;
  private routeSub?: Subscription;

  private readonly audio = inject(AudioService);
  /** Number of recordings the sample has (the zip link shows only if any). */
  audioFiles = 0;
  showAudioZipModal = false;

  /** What the sample's zip would hold, fetched when the dialog opens. */
  audioZip: AudioZipCheck | null = null;
  audioZipError = '';
  readonly describeZip = describeZip;

  openAudioZipModal(): void {
    this.audioZip = null;
    this.audioZipError = '';
    this.showAudioZipModal = true;
    this.audio.zipCheck([this.sample.sample_ref]).subscribe({
      next: check => this.audioZip = check,
      error: err => this.audioZipError = err?.error?.error || 'The download could not be prepared.',
    });
  }

  downloadAudioZip(): void {
    this.audio.downloadZip([this.sample.sample_ref]);
    this.showAudioZipModal = false;
  }

  constructor(
    private dataService: DataService,
    private searchStateService: SearchStateService,
    private userService: UserService,
    private route: ActivatedRoute,
    private router: Router,
    private pageTitleService: PageTitleService,
  ) { }

  goBackToSamples(): void {
    this.router.navigate(['/samples']);
  }

  ngOnInit(): void {
    this.routeSub = this.route.paramMap.subscribe(params => {
      const sampleId = params.get('id');
      if (sampleId) {
        this.dataService.getSampleById(sampleId).subscribe({
          next: (sample) => {
            this.sample = sample;
            this.canEdit = this.userService.canEditSample(sample.sample_ref);
            this.audioFiles = 0;
            this.audio.listFiles(sample.sample_ref).subscribe({
              next: res => this.audioFiles = res.files.length,
              error: () => this.audioFiles = 0,
            });
            // Update the search state service with the current sample
            this.searchStateService.setCurrentSample(sample);
            this.pageTitleService.setDetail(sample.sample_ref);
            this.getCountryInfo();
            if (!this.mapInitialized) {
              this.initMap(); // Initialize map if not already done
              this.mapInitialized = true;
            }
            this.updateMapWithSample(sample);
          },
          error: (err) => {
            console.error('Error fetching sample:', err);
            if (err.status === 404) {
              this.errorMessage = `Sample "${sampleId}" not found. It may have been removed or the reference is incorrect.`;
            } else {
              this.errorMessage = 'Failed to fetch sample data. Please try again later.';
            }
            this.showErrorModal = true;
          }
        });
      }
    });
  }

  ngAfterViewInit(): void {
    // Ensure the map is initialized if sample data is already available
    if (this.sample && !this.mapInitialized) {
      this.initMap();
      this.mapInitialized = true;
    }
  } 

  getCountryInfo() {
    this.dataService.getCountryInfo(this.sample?.country_code).subscribe((info) => {
      this.countryInfo = info;
    });
  }

  initMap() {
    this.map = L.map('map', {
      center: [48.231, 16.45],
      zoom: 13,
      zoomSnap: 1,
      zoomDelta: 1,
      wheelPxPerZoomLevel: 60,
    });
  }

  onResizeDragStart(event: MouseEvent): void {
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = this.mapHeight;

    const onMove = (e: MouseEvent) => {
      this.mapHeight = Math.max(150, startHeight + (e.clientY - startY));
      this.map?.invalidateSize();
    };
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }

  private updateMapWithSample(sample: any) {
    const lat = sample.coordinates.latitude;
    const lon = sample.coordinates.longitude;
    this.map?.setView([lat, lon], 10);
    const tiles = L.tileLayer(
      'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        maxZoom: 18,
        minZoom: 3,
        attribution: '',
      }
    );
    tiles.addTo(this.map!);
    const marker = L.marker([lat, lon]).addTo(this.map!);
    marker.bindPopup(`${sample.dialect_name}`);
    this.map!.invalidateSize(); // Ensure the map updates correctly
  }

  recenter() {
    if (this.map) {
      this.map.flyTo([this.sample.coordinates.latitude, this.sample.coordinates.longitude]);
    }
  }

  closeErrorModal() {
    this.showErrorModal = false;
  }

  goBackFromError() {
    this.showErrorModal = false;
    this.goBackToSamples();
  }

  ngOnDestroy(): void {
    this.routeSub?.unsubscribe();
    // Tear down Leaflet explicitly: without this the map instance keeps
    // document/window event listeners bound to a now-detached container,
    // and a fresh visit re-runs initMap() against a new #map div while the
    // orphaned map lingers.
    this.map?.remove();
    this.map = undefined;
    this.mapInitialized = false;
  }

  getSourceFields(source: any): {key: string, value: any, restricted: boolean, displayName: string}[] {
    if (!source) return [];

    const fields = Object.keys(source)
      .filter(key => source[key] !== null && source[key] !== undefined && source[key] !== '')
      .map(key => ({
        key,
        value: String(source[key]).startsWith('ENC:') ? null : source[key],
        restricted: String(source[key]).startsWith('ENC:'),
        displayName: this.formatFieldName(key)
      }));
    
    // Separate ID fields (ending with "_id") from other fields
    const idFields = fields.filter(field => field.key.endsWith('_id'));
    const nonIdFields = fields.filter(field => !field.key.endsWith('_id'));
    
    // Return non-ID fields first, then ID fields at the end
    return [...nonIdFields, ...idFields];
  }

  formatFieldName(fieldName: string): string {
    // Convert snake_case or camelCase to proper display names
    return fieldName
      .replace(/_/g, ' ')
      .replace(/([A-Z])/g, ' $1')
      .replace(/^./, str => str.toUpperCase())
      .trim();
  }

  openEditModal(): void {
    // Re-fetch rather than seeding the form from whatever this.sample already
    // holds: this page is only loaded once per visit (ngOnInit), so a tab
    // left open across a server-side change (e.g. someone else's edit) would
    // otherwise silently resubmit the stale value for every field the save
    // always sends — see conversation 2026-09-16, where this is exactly how
    // Samples/TR-001.visible got flipped back after being fixed server-side.
    const sampleRef = this.sample.sample_ref;
    this.dataService.getSampleById(sampleRef).subscribe({
      next: (fresh) => {
        this.sample = fresh;
        this.seedEditData();
        this.showEditModal = true;
      },
      error: () => {
        // Refresh failed (offline, etc.) — fall back to what we already have
        // rather than blocking editing entirely.
        this.seedEditData();
        this.showEditModal = true;
      },
    });
  }

  private seedEditData(): void {
    const annotations = this.sample.annotations || {};
    this.editData = {
      dialect_name: this.sample.dialect_name || '',
      self_attrib_name: this.sample.self_attrib_name || '',
      dialect_group_name: this.sample.dialect_group_name || '',
      location: this.sample.location || '',
      country_code: this.sample.country_code || '',
      latitude: this.sample.coordinates?.latitude ?? '',
      longitude: this.sample.coordinates?.longitude ?? '',
      visible: this.sample.visible === 'Yes',
      migrant: this.sample.migrant === 'Yes',
      contact_languages: this.sample.contact_languages
        ? JSON.parse(JSON.stringify(this.sample.contact_languages))
        : [],
      annotations: Object.entries(annotations).map(([key, value]) => ({ key, value: String(value) })),
    };
    this.editError = '';
    this.editSuccess = '';
  }

  closeEditModal(): void {
    this.showEditModal = false;
  }

  addContactLanguage(): void {
    this.editData.contact_languages.push({ level: '', language: '' });
  }

  removeContactLanguage(index: number): void {
    this.editData.contact_languages.splice(index, 1);
  }

  addAnnotation(): void {
    this.editData.annotations.push({ key: '', value: '' });
  }

  removeAnnotation(index: number): void {
    this.editData.annotations.splice(index, 1);
  }

  formatAnnotationKey(key: string): string {
    return key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  }

  annotationEntries(annotations: any): { key: string; label: string; value: string }[] {
    if (!annotations || typeof annotations !== 'object') return [];
    return Object.entries(annotations).map(([key, value]) => ({
      key,
      label: this.formatAnnotationKey(key),
      value: String(value),
    }));
  }

  saveEdit(): void {
    this.editSaving = true;
    this.editError = '';
    this.editSuccess = '';

    const sanitizedKeys = (this.editData.annotations as { key: string; value: string }[])
      .map(a => a.key.trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, ''))
      .filter(k => k.length > 0);
    if (sanitizedKeys.length !== new Set(sanitizedKeys).size) {
      this.editError = 'Annotation keys must be unique.';
      this.editSaving = false;
      return;
    }

    const annotations: Record<string, string> = {};
    for (const a of this.editData.annotations as { key: string; value: string }[]) {
      const key = a.key.trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');
      if (key) annotations[key] = a.value;
    }

    const payload: Record<string, any> = {
      dialect_name: this.editData.dialect_name,
      self_attrib_name: this.editData.self_attrib_name,
      dialect_group_name: this.editData.dialect_group_name,
      location: this.editData.location,
      country_code: this.editData.country_code,
      visible: this.editData.visible ? 'Yes' : 'No',
      migrant: this.editData.migrant ? 'Yes' : 'No',
      contact_languages: this.editData.contact_languages,
      annotations,
    };

    if (this.editData.latitude !== '' && this.editData.longitude !== '') {
      payload['coordinates'] = {
        latitude: parseFloat(this.editData.latitude),
        longitude: parseFloat(this.editData.longitude),
      };
    }

    this.dataService.updateSample(this.sample.sample_ref, payload).subscribe({
      next: (updated) => {
        this.sample = updated;
        this.editSaving = false;
        this.closeEditModal();
        this.getCountryInfo();
        this.updateMapWithSample(updated);
        this.searchStateService.clearSamplesCache();
        this.saveToast = true;
        setTimeout(() => this.saveToast = false, 2500);
      },
      error: (err) => {
        this.editSaving = false;
        this.editError = err.error?.error || err.error?.detail || 'Failed to save changes.';
      },
    });
  }
}
