import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, ValidatorFn } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import {
  ColumnDataInfo,
  ForeignKeyInfo,
  HONUWARE_CRUD_ACCESS,
  HONUWARE_VIDEO_ACCESS,
  ManagedVideo,
  VideoInput,
  VideoStatus,
  VideoVisibility,
} from '@honuware/ui/access';
import { FkPickerComponent } from '@honuware/ui/controls';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

import { VIDEO_URL_HELP, parseVideoUrl } from '../video-url';
import { WHO_CAN_WATCH } from '../who-can-watch';

const MAX_TITLE_LENGTH = 200;
const MAX_DESCRIPTION_LENGTH = 5000;
const NO_PERMISSION = 'Choose at least one permission that can watch.';

/** An error as soon as something has been typed, not only once the field is left. */
class AsYouType implements ErrorStateMatcher {
  isErrorState(control: AbstractControl | null): boolean {
    return !!control && control.invalid && (control.dirty || control.touched);
  }
}

/**
 * Adds a video, or changes the one it is given. Everything typed stays when the
 * server refuses it, with what it said beside the field it is about.
 */
@Component({
  selector: 'hw-video-form',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReactiveFormsModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatSlideToggleModule,
    MatButtonModule, FkPickerComponent,
  ],
  templateUrl: './video-form.component.html',
  styleUrls: ['./video-form.component.scss'],
})
export class HwVideoFormComponent implements OnInit {
  /** The video to change, or null to add one. Read once, when the form opens. */
  readonly video = input<ManagedVideo | null>(null);
  /** The saved video's ID. */
  readonly saved = output<number>();
  readonly cancelled = output<void>();

  protected readonly choices = WHO_CAN_WATCH;
  protected readonly linkHelp = VIDEO_URL_HELP;
  protected readonly asYouType = new AsYouType();

  protected readonly form = new FormGroup({
    title: new FormControl('', { nonNullable: true, validators: [checked(problemWithTitle)] }),
    link: new FormControl('', { nonNullable: true, validators: [checked(problemWithLink)] }),
    description: new FormControl('', { nonNullable: true, validators: [checked(problemWithDescription)] }),
    showOnSite: new FormControl(false, { nonNullable: true }),
    // Nobody but managers until somebody says otherwise.
    visibility: new FormControl<VideoVisibility>('private', { nonNullable: true }),
  });

  protected readonly permissionIds = signal<readonly number[]>([]);
  private readonly permissionNames = signal<Readonly<Record<string, string>>>({});
  protected readonly permissions = computed(() => this.permissionIds().map((id) => ({
    id, name: this.permissionNames()[id] ?? `Permission ${id}`,
  })));
  protected readonly permissionProblem = signal('');
  // The picker holds one choice, and a new one in its place is how it empties.
  protected readonly pickers = signal([0]);
  protected readonly permissionColumn: ColumnDataInfo = {
    column_name: 'permission_id', type: 'bigint', primary_key: false, unique: false, nullable: false,
    label: 'Permissions',
  };
  protected readonly permissionTable: ForeignKeyInfo = {
    column_name: 'permission_id', parent_column_name: 'id', parent_table_name: 'permissions',
  };

  protected readonly saving = signal(false);
  protected readonly saveError = signal('');

  private readonly access = inject(HONUWARE_VIDEO_ACCESS);
  private readonly crud = inject(HONUWARE_CRUD_ACCESS);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  ngOnInit(): void {
    const video = this.video();
    if (video) {
      this.form.setValue({
        title: video.title,
        link: video.source_url,
        description: video.description,
        showOnSite: video.status === 'ready',
        visibility: video.visibility,
      });
      this.permissionIds.set(video.permission_ids);
      this.nameNewPermissions();
    }
  }

  protected problem(name: 'title' | 'link' | 'description' | 'visibility'): string {
    return this.form.controls[name].errors?.['problem'] ?? '';
  }

  protected addPermission(value: string): void {
    const id = Number(value);
    if (!this.permissionIds().includes(id)) {
      this.permissionIds.update((ids) => [...ids, id]);
      this.nameNewPermissions();
    }
    this.permissionProblem.set('');
    this.pickers.update(([picker]) => [picker + 1]);
    // The picker that had the focus is gone.
    this.focusAfterRender(`[data-permission="${id}"]`);
  }

  protected removePermission(id: number): void {
    this.permissionIds.update((ids) => ids.filter((kept) => kept !== id));
    this.focusAfterRender('hw-fk-picker input');
  }

  protected save(): void {
    if (this.saving()) {
      return;
    }
    this.saveError.set('');
    this.form.markAllAsTouched();
    const needsPermission = this.form.controls.visibility.value === 'permission' && this.permissionIds().length === 0;
    this.permissionProblem.set(needsPermission ? NO_PERMISSION : '');
    if (this.form.invalid || needsPermission) {
      this.focusFirstProblem();
      return;
    }

    this.saving.set(true);
    const video = this.video();
    const input = this.read();
    const request: Observable<number> = video
      ? this.access.updateVideo(video.id, input).pipe(map(() => video.id))
      : this.access.createVideo(input);
    request.subscribe({
      next: (id) => {
        this.saving.set(false);
        this.saved.emit(id);
      },
      error: (error) => {
        this.saving.set(false);
        this.showRefusal(error);
      },
    });
  }

  private read(): VideoInput {
    const { title, link, description, showOnSite, visibility } = this.form.getRawValue();
    const video = this.video();
    const hidden: VideoStatus = video?.status === 'archived' ? 'archived' : 'draft';
    const sameVideo = video !== null && link.trim() === video.source_url;
    return {
      title: title.trim(),
      description,
      source_url: link.trim(),
      status: showOnSite ? 'ready' : hidden,
      visibility,
      // The server refuses permissions with any other choice.
      permission_ids: visibility === 'permission' ? [...this.permissionIds()] : [],
      // An update replaces everything, so the length is sent back, unless it was another video's.
      duration_ms: sameVideo ? video.duration_ms : null,
    };
  }

  private showRefusal(error: { status?: number; error?: { field?: string; detail?: string } } | null): void {
    const detail = error?.status === 400 && typeof error.error?.detail === 'string' ? error.error.detail : '';
    const controls = this.form.controls;
    const control = {
      title: controls.title, source_url: controls.link, description: controls.description, visibility: controls.visibility,
    }[error?.error?.field ?? ''];
    if (detail && control) {
      // Gone again at the next change to the field.
      control.setErrors({ problem: detail });
      this.focusFirstProblem();
    } else if (detail && error?.error?.field === 'permission_ids' && controls.visibility.value === 'permission') {
      this.permissionProblem.set(detail);
    } else {
      this.saveError.set(error?.status === 404
        ? 'This video has been deleted, so it can\'t be saved.'
        : detail || 'The video couldn\'t be saved. Please try again.');
    }
  }

  private nameNewPermissions(): void {
    const unnamed = this.permissionIds().filter((id) => !(id in this.permissionNames())).map(String);
    if (unnamed.length === 0) {
      return;
    }
    this.crud.resolveFkDisplay('permissions', unnamed).subscribe({
      next: ({ resolved }) => this.permissionNames.update((names) => ({ ...names, ...resolved })),
      // They keep their numbers, which still save.
      error: () => undefined,
    });
  }

  private focusFirstProblem(): void {
    this.focusAfterRender('.ng-invalid[formControlName], [data-problem] input');
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(),
      { injector: this.injector },
    );
  }
}

function checked(problemWith: (value: string) => string): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const problem = problemWith(control.value);
    return problem ? { problem } : null;
  };
}

function problemWithTitle(title: string): string {
  if (!title.trim()) {
    return 'Give the video a title.';
  }
  return characterCount(title.trim()) > MAX_TITLE_LENGTH ? `The title is too long: ${MAX_TITLE_LENGTH} characters at most.` : '';
}

function problemWithLink(link: string): string {
  return parseVideoUrl(link).kind === 'invalid' ? VIDEO_URL_HELP : '';
}

function problemWithDescription(description: string): string {
  return characterCount(description) > MAX_DESCRIPTION_LENGTH
    ? `The description is too long: ${MAX_DESCRIPTION_LENGTH} characters at most.` : '';
}

// As the server counts: an emoji is one character, not two.
function characterCount(text: string): number {
  return Array.from(text).length;
}
