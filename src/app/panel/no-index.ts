import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class NoIndex {
  apply(title: string): void {
    if (typeof document === 'undefined') {
      return;
    }
    document.title = title;
    const meta = document.querySelector('meta[name="robots"]') ?? document.createElement('meta');
    meta.setAttribute('name', 'robots');
    meta.setAttribute('content', 'noindex, nofollow');
    if (!meta.parentElement) {
      document.head.appendChild(meta);
    }
  }
}
