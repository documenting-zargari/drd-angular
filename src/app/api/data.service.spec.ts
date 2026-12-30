import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';

import { DataService } from './data.service';
import { environment } from '../../environments/environment';
import { commonTestProviders } from '../testing/test-providers';

describe('DataService', () => {
  let service: DataService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...commonTestProviders()] });
    service = TestBed.inject(DataService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('caches stored tables but fetches automatic tables every time', () => {
    const http = TestBed.inject(HttpTestingController);
    const url = (slug: string) => `${environment.apiUrl}/views/?slug=${slug}`;
    service.getViewBySlugCached('pronouns').subscribe();
    service.getViewBySlugCached('pronouns').subscribe();
    http.expectOne(url('pronouns')).flush([]);
    service.getViewBySlugCached('auto-4').subscribe();
    http.expectOne(url('auto-4')).flush([]);
    service.getViewBySlugCached('auto-4').subscribe();
    http.expectOne(url('auto-4')).flush([]);
    http.verify();
  });
});
