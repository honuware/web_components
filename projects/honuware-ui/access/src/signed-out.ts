import { HttpContextToken } from '@angular/common/http';

/**
 * Set on a request that anybody may cause just by opening a page, where being
 * signed out is one of the answers and not the end of a session. ErrorInterceptor
 * then still tries to start a new session, but leaves the person where they are.
 */
export const SIGNED_OUT_IS_AN_ANSWER = new HttpContextToken<boolean>(() => false);

/**
 * Set on a request the page sends by itself while somebody is busy with
 * something else, such as how far they got in a video. ErrorInterceptor then
 * still tries to start a new session, but when it can't, the request just fails:
 * nobody is signed out or sent anywhere until something they do needs a session.
 */
export const SIGNING_OUT_CAN_WAIT = new HttpContextToken<boolean>(() => false);
