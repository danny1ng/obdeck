import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { Subject, tap } from 'rxjs';

/** Kept apart from the account, so the start page does not load the code of the workshop. */
@Service()
export class SessionEnd {
  /** The server refused a request because nobody is signed in. */
  readonly detected = new Subject<void>();
}

/** Any request may find out that the session has ended. */
export const detectSessionEnd: HttpInterceptorFn = (request, next) => {
  if (request.url.startsWith('/api/auth/')) return next(request);
  const { detected } = inject(SessionEnd);
  return next(request).pipe(
    tap({
      error: (error: unknown) => {
        if (error instanceof HttpErrorResponse && error.status === 401) detected.next();
      },
    }),
  );
};
