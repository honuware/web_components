import { Injectable } from '@angular/core';
import { Observable, Subscriber } from 'rxjs';

import { CrudAccess, AddItemBody, UpdateItemBody } from './crud-access';
import { AuthAccess, LoginInfo, UserInfo, SetUserInfo, UpdateUserPasswordInfo } from './auth-access';
import { PhotoAccess } from './photo-access';
import { DataResults, DataResultsWithCount } from './DataResults';
import { DatabaseSchema } from './DatabaseSchema';
import { FilterPair, FkOptionsResponse, FkDisplayResponse } from './admin.types';
import { SourcePhotoInfo } from './photo.types';
import { CrudHttpAccess } from './crud-http-access';
import { AuthHttpAccess } from './auth-http-access';
import { PhotoHttpAccess } from './photo-http-access';
import { VideoAccess } from './video-access';
import { VideoHttpAccess } from './video-http-access';
import {
  CreatedVideoShareLink,
  ManagedVideo,
  VideoInput,
  VideoPage,
  VideoShareLink,
  WatchableVideo,
} from './video.types';

// Request-serializing façade over the default HTTP implementations. A honuware
// server allows one transaction per session and rejects concurrent requests,
// so every call is queued and run one at a time (the library twin of the app's
// ServerAccessProxy). This is the default a new consumer gets via
// provideHonuwareAccess({ mode: 'http' }); knottyyoga wires its own proxy.
@Injectable({ providedIn: 'root' })
export class HonuwareAccessProxy implements CrudAccess, AuthAccess, PhotoAccess, VideoAccess {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private queue: { factory: () => Observable<any>; subscriber: Subscriber<any> }[] = [];
  private busy = false;

  constructor(
    private crud: CrudHttpAccess,
    private auth: AuthHttpAccess,
    private photo: PhotoHttpAccess,
    private video: VideoHttpAccess,
  ) {}

  private serialize<T>(factory: () => Observable<T>): Observable<T> {
    return new Observable<T>((subscriber) => {
      this.queue.push({ factory, subscriber });
      this.pump();
    });
  }

  /**
   * Runs a call of someone else's in the same queue, so it never overlaps the
   * ones below. The call starts when its turn comes, once subscribed to.
   */
  enqueue<T>(factory: () => Observable<T>): Observable<T> {
    return this.serialize(factory);
  }

  private pump(): void {
    if (this.busy) return;
    const next = this.queue.shift();
    if (!next) return;
    this.busy = true;
    next.factory().subscribe({
      next: (value) => next.subscriber.next(value),
      error: (err) => { next.subscriber.error(err); this.busy = false; this.pump(); },
      complete: () => { next.subscriber.complete(); this.busy = false; this.pump(); },
    });
  }

  // --- CrudAccess ---
  addItem(body: AddItemBody): Observable<void> { return this.serialize(() => this.crud.addItem(body)); }
  addItemFetchPrimaryKey(body: AddItemBody): Observable<string> { return this.serialize(() => this.crud.addItemFetchPrimaryKey(body)); }
  getTableRows(tableName: string): Observable<DataResults> { return this.serialize(() => this.crud.getTableRows(tableName)); }
  getRowsByColumn(t: string, c: string, a: boolean, s: number, p: number): Observable<DataResultsWithCount> { return this.serialize(() => this.crud.getRowsByColumn(t, c, a, s, p)); }
  getFilteredTableRows(t: string, c: string, a: boolean, s: number, p: number, f: FilterPair[]): Observable<DataResultsWithCount> { return this.serialize(() => this.crud.getFilteredTableRows(t, c, a, s, p, f)); }
  getRow(t: string, c: string, v: string): Observable<DataResults> { return this.serialize(() => this.crud.getRow(t, c, v)); }
  getRowByValues(t: string, f: FilterPair[]): Observable<DataResults> { return this.serialize(() => this.crud.getRowByValues(t, f)); }
  updateItem(body: UpdateItemBody): Observable<void> { return this.serialize(() => this.crud.updateItem(body)); }
  deleteItem(t: string, c: string, v: string): Observable<void> { return this.serialize(() => this.crud.deleteItem(t, c, v)); }
  getDbSchema(): Observable<DatabaseSchema> { return this.serialize(() => this.crud.getDbSchema()); }
  getFkOptions(t: string, s: string, p: number): Observable<FkOptionsResponse> { return this.serialize(() => this.crud.getFkOptions(t, s, p)); }
  resolveFkDisplay(t: string, v: string[]): Observable<FkDisplayResponse> { return this.serialize(() => this.crud.resolveFkDisplay(t, v)); }

  // --- AuthAccess ---
  register(f: string, l: string, e: string, p: string): Observable<void> { return this.serialize(() => this.auth.register(f, l, e, p)); }
  verify(email: string, secret: string): Observable<void> { return this.serialize(() => this.auth.verify(email, secret)); }
  login(loginInfo: LoginInfo): Observable<void> { return this.serialize(() => this.auth.login(loginInfo)); }
  logout(): Observable<void> { return this.serialize(() => this.auth.logout()); }
  me(): Observable<void> { return this.serialize(() => this.auth.me()); }
  remember(): Observable<void> { return this.serialize(() => this.auth.remember()); }
  getUserInfo(): Observable<UserInfo> { return this.serialize(() => this.auth.getUserInfo()); }
  setUserInfo(userInfo: SetUserInfo): Observable<void> { return this.serialize(() => this.auth.setUserInfo(userInfo)); }
  updateUserPassword(passwordInfo: UpdateUserPasswordInfo): Observable<void> { return this.serialize(() => this.auth.updateUserPassword(passwordInfo)); }
  forgotPassword(email: string): Observable<void> { return this.serialize(() => this.auth.forgotPassword(email)); }
  resetPassword(email: string, secret: string, newPassword: string): Observable<void> { return this.serialize(() => this.auth.resetPassword(email, secret, newPassword)); }

  // --- PhotoAccess ---
  uploadPhoto(t: string, id: number, data: ArrayBuffer, type: string): Observable<SourcePhotoInfo> { return this.serialize(() => this.photo.uploadPhoto(t, id, data, type)); }
  uploadUserPhoto(data: ArrayBuffer, type: string): Observable<SourcePhotoInfo> { return this.serialize(() => this.photo.uploadUserPhoto(data, type)); }
  deletePhoto(t: string, id: number): Observable<void> { return this.serialize(() => this.photo.deletePhoto(t, id)); }
  hasPhoto(t: string, id: number): Observable<{ has_photo: boolean }> { return this.serialize(() => this.photo.hasPhoto(t, id)); }

  // --- VideoAccess ---
  listVideos(page: number, pageSize: number): Observable<VideoPage> { return this.serialize(() => this.video.listVideos(page, pageSize)); }
  getVideo(id: number): Observable<WatchableVideo> { return this.serialize(() => this.video.getVideo(id)); }
  getVideoByShare(token: string): Observable<WatchableVideo> { return this.serialize(() => this.video.getVideoByShare(token)); }
  listManagedVideos(): Observable<ManagedVideo[]> { return this.serialize(() => this.video.listManagedVideos()); }
  createVideo(video: VideoInput): Observable<number> { return this.serialize(() => this.video.createVideo(video)); }
  updateVideo(id: number, video: VideoInput): Observable<void> { return this.serialize(() => this.video.updateVideo(id, video)); }
  deleteVideo(id: number): Observable<void> { return this.serialize(() => this.video.deleteVideo(id)); }
  listVideoShareLinks(videoId: number): Observable<VideoShareLink[]> { return this.serialize(() => this.video.listVideoShareLinks(videoId)); }
  createVideoShareLink(videoId: number, days: number): Observable<CreatedVideoShareLink> { return this.serialize(() => this.video.createVideoShareLink(videoId, days)); }
  revokeVideoShareLink(id: number): Observable<void> { return this.serialize(() => this.video.revokeVideoShareLink(id)); }
}
