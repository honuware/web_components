import { HttpContextToken } from '@angular/common/http';

/**
 * Set on a request that anybody may cause just by opening a page, where being
 * signed out is one of the answers and not the end of a session. ErrorInterceptor
 * then still tries to start a new session, but leaves the person where they are.
 */
export const SIGNED_OUT_IS_AN_ANSWER = new HttpContextToken<boolean>(() => false);
