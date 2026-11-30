import {
  avatarInitial,
  defaultTitleForCouncil,
  registrationOfUserRow,
  KEEP_SCREEN_ON_DEFAULT,
  keepScreenOnSubText,
  pausedSignOutNoteText,
  pausedSignOutText,
  registrationRowText,
  signOutUnsentText,
  storageLine,
  PRODUTO,
  type Registration,
  type ThemePreference,
} from '@app/domain';
import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router';
import { APP_VERSION_TEXT } from '../../app-version.ts';
import { Button, ConfirmDialog, LoadingNote, SegmentedControl, TextButton, Toggle } from '../../components/index.ts';
import { copy } from '../../copy/pt-br.ts';
import { pendingUploads } from '../../db/file-store.ts';
import { relatorioRows, originalFileCount } from '../../db/home-store.ts';
import type { AppDatabase } from '../../db/schema.ts';
import { useLiveQuery } from '../../db/live.ts';
import { clearGeolocationDenied, useGeolocationDenied, writeGeolocationDenied } from '../../db/photo-store.ts';
import { localUser } from '../../db/sync-store.ts';
import { writeCameraApp, writeKeepScreenOn } from '../../db/prefs.ts';
import { estimateStorageUsage } from '../../device/storage-estimate.ts';
import { useCameraApp } from '../../input/use-camera-app.ts';
import { setKeepScreenOn, useKeepScreenOn } from '../../input/use-screen-wake-lock.ts';
import { useSession } from '../../state/session.tsx';
import { useSync } from '../../state/sync.tsx';
import { useTheme } from '../../state/theme.tsx';
import { useToast } from '../../state/toast.tsx';
import { ChangePasswordDialog } from './change-password-dialog.tsx';
import { RegistrationDialog } from './registration-dialog.tsx';
import './account.css';

/**
 * Account (UX-DR22, UX-DR65) from `mockups/key-account.html`: identity rows, the
 * "Registro profissional" settings row with its Form dialog, the "Localização nas fotos"
 * Toggle row (Story 11.5, FR-8, `90-account.html` `#acc-loc-row`), the "Aguardando envio"
 * row that opens Sync status, and the destructive "Sair" with its Confirm dialog.
 *
 * Story 20.11: "Sair" deletes this account's data from the device. The press first runs one
 * sync round ("Saindo…"), then counts what is still unsent (outbox ops not acknowledged and
 * photo originals not uploaded) and opens the Confirm dialog: with nothing unsent, "Sair desta
 * conta?"; otherwise "Sair com envios pendentes?" with the kernel's count sentence.
 *
 * There is no "Instalar na tela inicial" row: `source-deltas.md` removed it (web only,
 * no install), even though the mock still draws it. "Leituras por IA" is marked out of
 * the slice in the mock and is not built here either.
 *
 * "Localização nas fotos" writes the user's own `photo_location_enabled` (default on; off,
 * the next photos carry date and time only). When the browser refused the position (the
 * device-local `geolocation_denied` pref the capture records, or a Permissions API state of
 * `denied`), the denied line replaces the "on" helper and the switch stays on, so a later
 * permission works again at once. A switch is its own inverse: no undo toast.
 *
 * Review 2026-10-08 (FLD-1): "Manter a tela ligada" (device-local, on by default) lets the app
 * hold the screen awake while a ficha, the camera or a reading wait is shown.
 *
 * Story 17.2: "Câmera do aparelho" (device-local, on by default where the device has touch
 * points) makes every camera opener take the device's camera app, one photo per tap; off, the
 * in-app viewfinder opens. Story 17.7: the note under it says where a gallery copy comes from.
 */

const THEME_OPTIONS: ReadonlyArray<{ value: ThemePreference; label: string }> = [
  { value: 'system', label: copy.account.themeSystem },
  { value: 'light', label: copy.account.themeLight },
  { value: 'dark', label: copy.account.themeDark },
];
/**
 * Story 20.11: what a sign-out would delete unsent, once the flush ran: every outbox op the
 * server has not acknowledged (pending, sent or refused) plus every photo original not
 * uploaded. A photo whose create op and bytes both wait counts twice.
 */
/**
 * Story 20.11 (review): how long "Saindo…" waits for the sync round before the Confirm dialog
 * opens with whatever is still unsent; a round that never settles must not hold "Sair".
 */
export const SIGN_OUT_FLUSH_WAIT_MS = 15_000;

/** Resolves when `work` settles or `ms` pass, whichever is first; never rejects. */
function settledWithin(work: Promise<unknown>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    work.then(
      () => {
        clearTimeout(timer);
        resolve();
      },
      () => {
        clearTimeout(timer);
        resolve();
      },
    );
  });
}

export async function unsentCount(db: AppDatabase): Promise<number> {
  const ops = await db.outbox.where('status').anyOf('pending', 'sent', 'dead').count();
  return ops + (await pendingUploads(db)).length;
}

export function AccountSurface() {
  const session = useSession();
  const sync = useSync();
  const identityHeadingId = useId();
  const registrationHeadingId = useId();
  const locationHeadingId = useId();
  const locationLabelId = useId();
  const locationHelperId = useId();
  const themeHeadingId = useId();
  const storageHeadingId = useId();
  const usageHeadingId = useId();
  const sessionHeadingId = useId();
  const signOutNoteId = useId();
  const screenHeadingId = useId();
  const screenLabelId = useId();
  const screenSubId = useId();
  const cameraHeadingId = useId();
  const cameraLabelId = useId();
  const cameraSubId = useId();
  // FLD-1: the stored switch, shown at once after a tap (the write lands a moment later).
  const storedKeepOn = useKeepScreenOn();
  const [keepOnTapped, setKeepOnTapped] = useState<boolean | null>(null);
  const keepScreenOn = keepOnTapped ?? storedKeepOn ?? KEEP_SCREEN_ON_DEFAULT;
  // Story 17.2: the stored camera switch (else the device's default), shown at once after a tap.
  const storedCameraApp = useCameraApp();
  const [cameraAppTapped, setCameraAppTapped] = useState<boolean | null>(null);
  const cameraApp = cameraAppTapped ?? storedCameraApp;

  const theme = useTheme();
  const db = session.database;
  // `undefined` is "still measuring", `null` is "this browser has no estimate": without
  // the distinction the row shows "Indisponível neste navegador" for a frame on every
  // visit, before the promise settles.
  const [usageBytes, setUsageBytes] = useState<number | null | undefined>(undefined);

  const relatorios = useLiveQuery(() => (db === null ? Promise.resolve([]) : relatorioRows(db)), [db], []);
  const photos = useLiveQuery(() => (db === null ? Promise.resolve(0) : originalFileCount(db)), [db], 0);
  // AD-1: the registration is read from this user's kernel row on the device, so a save
  // (offline or not) shows at once. Until the company pull brings the row, the profile
  // the session read from the server stands in.
  const userId = session.user?.id ?? null;
  // Undefined until the device store answers: the surface says so (Matheus, 2026-09-30).
  const loadedUserRow = useLiveQuery(() => (db === null || userId === null ? Promise.resolve(null) : localUser(db, userId)), [db, userId]);
  const userRow = loadedUserRow ?? null;
  const userRowPending = db !== null && userId !== null && loadedUserRow === undefined;
  // Story 26.11 (frame 94-conta-pausada.html): while the account is paused, what waits on the device
  // is counted for the Sessão note, since it cannot be sent before the reactivation.
  const paused = session.reAuthCause === 'paused';
  const pausedUnsent = useLiveQuery(() => (db === null || !paused ? Promise.resolve(0) : unsentCount(db).catch(() => 0)), [db, paused], 0);

  const geolocationDenied = useGeolocationDenied(db);
  const [locationError, setLocationError] = useState<string | null>(null);

  // Story 11.5: the Permissions API, where the browser has it, says at once whether the
  // position is refused or allowed again (the capture's own answer also sets and clears it).
  useEffect(() => {
    if (db === null || typeof navigator === 'undefined' || navigator.permissions?.query === undefined) return;
    let status: PermissionStatus | null = null;
    let cancelled = false;
    const apply = (state: PermissionState) => {
      if (state === 'denied') void writeGeolocationDenied(db).catch(() => undefined);
      else if (state === 'granted') void clearGeolocationDenied(db).catch(() => undefined);
    };
    const onChange = () => {
      if (status !== null) apply(status.state);
    };
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((result) => {
        if (cancelled) return;
        status = result;
        apply(result.state);
        result.addEventListener('change', onChange);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      status?.removeEventListener('change', onChange);
    };
  }, [db]);

  // One measurement per visit; `estimateStorageUsage` never throws, so a browser
  // without the API simply leaves the value null and the kernel writes the sentence.
  useEffect(() => {
    let cancelled = false;
    void estimateStorageUsage().then((bytes) => {
      if (!cancelled) setUsageBytes(bytes);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const [editing, setEditing] = useState(false);
  // Story 29.1: the "Alterar senha" dialog.
  const [changingPassword, setChangingPassword] = useState(false);
  const { showToast } = useToast();
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  /** Story 20.11: what the flush left unsent, counted when "Sair" was pressed. */
  // `null`: the count could not be read, so the dialog is the pending one (never "nothing pending").
  const [unsent, setUnsent] = useState<number | null>(0);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const user = session.user;
  if (user === null) return null;
  if (userRowPending) {
    return (
      <main className="screen">
        <div className="content">
          <LoadingNote what={copy.loadingWhat.account} />
        </div>
      </main>
    );
  }

  const storage =
    usageBytes === undefined ? null : storageLine({ usage_bytes: usageBytes, relatorios: relatorios.length, photos, photos_awaiting: sync.counts.photos_pending });
  const pending = sync.pendingText;
  const signOutNote =
    paused && pausedUnsent > 0 ? pausedSignOutNoteText(pausedUnsent) : pending === '' ? copy.account.signOutNote : copy.account.signOutNotePending(pending);
  // Story 26.11: "Sair" with unsent work while paused says the work cannot be sent now and is deleted;
  // Cancelar stays the default action (the Confirm dialog focuses it first).
  const pausedDialog = paused && unsent !== null && unsent > 0;

  const registration = userRow === null ? user : registrationOfUserRow(userRow);
  const council = registration.council ?? 'crea';
  const initial: Registration = {
    council,
    registrationNumber: registration.registrationNumber ?? '',
    title: registration.title ?? defaultTitleForCouncil(council),
  };

  const locationEnabled = userRow?.photo_location_enabled ?? true;

  async function saveLocation(enabled: boolean) {
    setLocationError(null);
    try {
      await session.savePhotoLocation(enabled);
    } catch {
      setLocationError(copy.account.locationSaveFailed);
    }
  }

  function saveKeepScreenOn(on: boolean) {
    setKeepOnTapped(on);
    setKeepScreenOn(on);
    if (db !== null) void writeKeepScreenOn(db, on).catch((error: unknown) => console.error('keep screen on not saved', error));
  }

  function saveCameraApp(on: boolean) {
    setCameraAppTapped(on);
    if (db !== null) void writeCameraApp(db, on).catch((error: unknown) => console.error('camera app not saved', error));
  }

  async function save(registration: Registration) {
    await session.saveRegistration(registration);
    setEditing(false);
  }

  /**
   * Story 20.11: one sync round first (as the Export dialog drains before a server job), then
   * the count of what is still unsent decides which Confirm dialog opens. A round that fails
   * leaves its work in the count; it never blocks the dialog, and a round that does not settle
   * within `SIGN_OUT_FLUSH_WAIT_MS` is not waited for. A count that cannot be read opens the
   * pending dialog, so unsent work is never deleted behind "nada pendente".
   */
  async function prepareSignOut() {
    if (signingOut) return;
    setSignOutError(null);
    setSigningOut(true);
    try {
      await settledWithin(sync.syncNow(), SIGN_OUT_FLUSH_WAIT_MS);
      // E20-A1 (R-4a): no open handle means the count cannot be read, never "nada pendente".
      setUnsent(db === null ? null : await unsentCount(db).catch(() => null));
      setConfirmingSignOut(true);
    } finally {
      setSigningOut(false);
    }
  }

  /** A sign-out the server never confirmed keeps the session and says so. */
  async function signOut() {
    if (signingOut) return;
    setSignOutError(null);
    setSigningOut(true);
    try {
      await session.signOut();
    } catch {
      setSignOutError(copy.account.signOutFailed);
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <main className="screen">
      <div className="content">
        <section className="section" aria-labelledby={identityHeadingId}>
          <h2 id={identityHeadingId} className="visually-hidden">
            {copy.account.identityHeading}
          </h2>
          <div className="account-name">
            <span className="avatar" aria-hidden="true">
              {avatarInitial(user.name)}
            </span>
            <div>
              <h2>{user.name}</h2>
              <p>{user.email}</p>
            </div>
          </div>
          <ul className="settings-list">
            <li className="settings-row">
              <span className="grow">
                <span className="sr-label">{copy.account.nameLabel}</span>
                <br />
                <span className="sr-value">{user.name}</span>
              </span>
              <span className="btn-reason">{copy.account.providedByCompany}</span>
            </li>
            <li className="settings-row">
              <span className="grow">
                <span className="sr-label">{copy.account.emailLabel}</span>
                <br />
                <span className="sr-value">{user.email}</span>
              </span>
              <span className="btn-reason">{copy.account.providedByCompany}</span>
            </li>
            <li className="settings-row">
              <span className="grow">
                <span className="sr-label">{copy.account.companyLabel}</span>
                <br />
                <span className="sr-value">{user.companyName}</span>
              </span>
            </li>
            {/* Story 29.1 (`90-account.html` `#acc-senha-row`): every role changes its own password; online only. */}
            <li className="settings-row">
              <span className="grow">
                <span className="sr-label">{copy.account.passwordLabel}</span>
                <br />
                <span className="sr-value">{copy.account.passwordRowNote}</span>
              </span>
              <TextButton
                isDisabled={!session.online}
                disabledReason={copy.account.changePasswordOfflineReason}
                onPress={() => setChangingPassword(true)}
              >
                {copy.account.changePassword}
              </TextButton>
            </li>
          </ul>
        </section>

        <section className="section" aria-labelledby={registrationHeadingId}>
          <div className="section-head">
            <h2 id={registrationHeadingId}>{copy.account.registrationHeading}</h2>
          </div>
          <p className="section-note">{copy.account.registrationNote}</p>
          <ul className="settings-list">
            <li className="settings-row">
              <span className="grow">
                <span className="sr-label">{copy.account.registrationHeading}</span>
                <br />
                <span className="sr-value" data-testid="registration-row-value">
                  {registrationRowText(registration)}
                </span>
              </span>
              <TextButton onPress={() => setEditing(true)}>{copy.account.edit}</TextButton>
            </li>
          </ul>
        </section>

        <section className="section" aria-labelledby={locationHeadingId}>
          <div className="section-head">
            <h2 id={locationHeadingId}>{copy.account.locationHeading}</h2>
          </div>
          <div className="location-row">
            <div className="toggle-row">
              <span>
                <span className="toggle-label" id={locationLabelId}>
                  {copy.account.locationLabel}
                </span>
                <br />
                <span className="toggle-sub">{copy.account.locationSub}</span>
              </span>
              <Toggle
                isSelected={locationEnabled}
                aria-labelledby={locationLabelId}
                aria-describedby={locationHelperId}
                onChange={(enabled) => void saveLocation(enabled)}
              />
            </div>
            {!locationEnabled ? (
              <span className="helper helper-off" id={locationHelperId}>
                {copy.account.locationHelperOff}
              </span>
            ) : geolocationDenied ? (
              <span className="helper helper-denied" id={locationHelperId} data-tone="amber">
                {copy.account.locationDenied}
              </span>
            ) : (
              <span className="helper helper-on" id={locationHelperId}>
                {copy.account.locationHelperOn}
              </span>
            )}
            {locationError === null ? null : (
              <span className="login-error" role="alert">
                {locationError}
              </span>
            )}
          </div>
        </section>

        <section className="section" aria-labelledby={cameraHeadingId}>
          <div className="section-head">
            <h2 id={cameraHeadingId}>{copy.account.cameraHeading}</h2>
          </div>
          <div className="camera-app-row">
            <div className="toggle-row">
              <span>
                <span className="toggle-label" id={cameraLabelId}>
                  {copy.account.cameraAppLabel}
                </span>
                <br />
                <span className="toggle-sub" id={cameraSubId}>
                  {copy.account.cameraAppSub}
                </span>
              </span>
              <Toggle isSelected={cameraApp} aria-labelledby={cameraLabelId} aria-describedby={cameraSubId} onChange={saveCameraApp} />
            </div>
            <span className="helper">{copy.account.cameraPhotosNote}</span>
          </div>
        </section>

        <section className="section" aria-labelledby={screenHeadingId}>
          <div className="section-head">
            <h2 id={screenHeadingId}>{copy.account.screenHeading}</h2>
          </div>
          <div className="keep-screen-row">
          <div className="toggle-row">
            <span>
              <span className="toggle-label" id={screenLabelId}>
                {copy.account.keepScreenOnLabel}
              </span>
              <br />
              <span className="toggle-sub" id={screenSubId}>
                {keepScreenOnSubText()}
              </span>
            </span>
            <Toggle isSelected={keepScreenOn} aria-labelledby={screenLabelId} aria-describedby={screenSubId} onChange={saveKeepScreenOn} />
          </div>
          </div>
        </section>

        <section className="section" aria-labelledby={themeHeadingId}>
          <div className="section-head">
            <h2 id={themeHeadingId}>{copy.account.themeHeading}</h2>
          </div>
          <p className="section-note">{copy.account.themeNote}</p>
          <div className="theme-choice">
            <SegmentedControl
              value={theme.theme}
              onChange={theme.setTheme}
              options={THEME_OPTIONS}
              aria-labelledby={themeHeadingId}
            />
          </div>
        </section>

        <section className="section" aria-labelledby={storageHeadingId}>
          <div className="section-head">
            <h2 id={storageHeadingId}>{copy.account.storageHeading}</h2>
          </div>
          <ul className="settings-list">
            <li className="settings-row">
              <span className="grow">
                <span className="sr-label">{copy.account.storageInUse}</span>
                <br />
                <span className="storage-line" data-testid="storage-value">
                  {storage === null ? null : (
                    <>
                      <span className="sr-value t-value">{storage.value}</span>
                      {storage.detail === '' ? null : <span className="sr-value">{storage.detail}</span>}
                    </>
                  )}
                </span>
                {/* F-21: the photos still waiting to go out, on a line of their own. */}
                {storage === null || storage.awaiting === '' ? null : (
                  <>
                    <br />
                    <span className="sr-value" data-testid="storage-awaiting">
                      {storage.awaiting}
                    </span>
                  </>
                )}
              </span>
            </li>
            <li className="settings-row">
              <span className="grow">
                <span className="sr-label">{copy.account.pendingLabel}</span>
                <br />
                <span className="sr-value" data-testid="account-pending-value">
                  {pending === '' ? copy.account.nothingPending : copy.sync.waiting(pending)}
                </span>
              </span>
              <Link className="btn btn-text" to="/sync">
                {copy.account.syncStatusLink}
              </Link>
            </li>
          </ul>
          <p className="section-note">{copy.account.storageNote}</p>
        </section>

        {/* Epic 18 (AD-28, Story 18.2): what this device records of its use; authored, open for Bruno. */}
        <section className="section" aria-labelledby={usageHeadingId}>
          <div className="section-head">
            <h2 id={usageHeadingId}>{copy.account.usageHeading}</h2>
          </div>
          <p className="section-note">{copy.account.usageNote(PRODUTO)}</p>
        </section>

        <section className="section" aria-labelledby={sessionHeadingId}>
          <div className="section-head">
            <h2 id={sessionHeadingId}>{copy.account.sessionHeading}</h2>
          </div>
          <div className="sign-out">
            <Button
              variant="destructive"
              // Offline, both the reason and the data-safety note are announced; the
              // component adds its own `disabledReason` node, so only the note is linked here.
              aria-describedby={signOutNoteId}
              isDisabled={!session.online}
              disabledReason={copy.account.signOutOfflineReason}
              onPress={() => void prepareSignOut()}
            >
              {signingOut ? copy.account.signingOut : copy.account.signOut}
            </Button>
            <span className="btn-reason" id={signOutNoteId}>
              {signOutNote}
            </span>
            {signOutError === null ? null : (
              <span className="login-error" role="alert">
                {signOutError}
              </span>
            )}
          </div>
        </section>

        <p className="app-version">{APP_VERSION_TEXT}</p>
      </div>

      {changingPassword ? (
        <ChangePasswordDialog
          online={session.online}
          onCancel={() => setChangingPassword(false)}
          onChanged={() => {
            setChangingPassword(false);
            showToast(copy.account.passwordChanged);
          }}
          onSignedOut={() => setChangingPassword(false)}
        />
      ) : null}

      {editing ? (
        <RegistrationDialog
          initial={initial}
          onCancel={() => setEditing(false)}
          onSave={save}
        />
      ) : null}

      {/* Confirm dialog of the destructive "Sair" (mock: `#acc-dlg-sair`). Story 20.11: with
          work still unsent after the flush it is the mock's "Sair com envios pendentes?" with
          the kernel's count sentence; with nothing unsent it says the device data of this
          account is removed. */}
      <ConfirmDialog
        isOpen={confirmingSignOut}
        onOpenChange={setConfirmingSignOut}
        title={pausedDialog ? copy.pausedAccount.signOutTitle : unsent === 0 ? copy.account.signOutDialogTitle : copy.account.signOutPendingDialogTitle}
        description={
          pausedDialog
            ? pausedSignOutText(unsent ?? 0)
            : unsent === 0
              ? copy.account.signOutDialogBody
              : unsent === null
                ? copy.account.signOutUnsentUnknown
                : signOutUnsentText(unsent)
        }
        confirmLabel={pausedDialog ? copy.pausedAccount.signOutConfirm : copy.account.signOutConfirm}
        cancelLabel={copy.account.cancel}
        isDestructive
        onConfirm={() => void signOut()}
      />
    </main>
  );
}
