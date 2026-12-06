import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, tap, throwError } from 'rxjs';
import { findDemoUser } from './demo-users';
import { PanelApi } from './panel-api.service';
import { PanelUser } from './panel.models';
import { SessionStore } from './session.store';
import { serverUnavailable } from './auth.interceptor';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(PanelApi);
  private readonly session = inject(SessionStore);

  login(usuario: string, contrasena: string): Observable<PanelUser> {
    return this.api.login(usuario.trim(), contrasena).pipe(
      tap((response) => this.session.set({ token: response.token, usuario: response.usuario })),
      map((response) => response.usuario),
      catchError((error: unknown) => {
        if (!serverUnavailable(error)) {
          return throwError(() => error);
        }
        const demo = findDemoUser(usuario, contrasena);
        if (!demo) {
          return throwError(() => new HttpErrorResponse({ status: 401 }));
        }
        this.session.set({ token: 'demo', usuario: demo });
        return of(demo);
      }),
    );
  }

  logout(): void {
    this.session.clear();
  }
}

