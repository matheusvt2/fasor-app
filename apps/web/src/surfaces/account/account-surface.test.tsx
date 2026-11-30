import 'fake-indexeddb/auto';
import { entityKey, PRODUTO, type UserRow } from '@app/domain';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from '../../test-axe.ts';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toRecord } from '../../db/commit.ts';
import { CAMERA_APP_PREF } from '../../db/prefs.ts';
import { GEOLOCATION_DENIED_PREF, openDatabase } from '../../db/schema.ts';
import { ThemeProvider } from '../../state/theme.tsx';
import { ToastProvider } from '../../state/toast.tsx';
import type { SessionState } from '../../state/session.tsx';
import { SyncContext, type SyncState } from '../../state/sync.tsx';
import { makeSyncState } from '../../test/sync-state.ts';
import { AccountSurface, SIGN_OUT_FLUSH_WAIT_MS } from './account-surface.tsx';

/*
 * The "Sign out with pending work" row of the Story 1.5 matrix: the "Sair" reason and the
 * Confirm dialog carry the kernel's pending summary, and with nothing pending the Story
 * 1.3 wording is back. The session is mocked at the module (its context is private), the
 * sync state through its exported context.
 */

const signedIn: SessionState = {
  status: 'signed-in',
  user: {
    id: '0a000000-0000-7000-8000-0000000000a1',
    name: 'Ana Alves',
    email: 'a@teste.local',
    companyId: '0a000000-0000-7000-8000-00000000000a',
    companyName: 'Empresa A de Teste',
    council: 'crea',
    registrationNumber: 'SP 1000000001',
    title: 'Eng. Eletricista',
  },
  online: true,
  reAuthRequired: false,
  aiFeatures: true,
  database: null,
  signIn: vi.fn(),
  signOut: vi.fn(async () => {}),
  saveRegistration: vi.fn(async () => {}),
  savePhotoLocation: vi.fn(async () => {}),
  recoveryNeeded: false,
  settled: true,
  dismissRecovery: vi.fn(),
};

/** The session the surface reads; a test that needs another one builds its own object. */
let session: SessionState = signedIn;

vi.mock('../../state/session.tsx', () => ({ useSession: () => session }));

/** Story 20.11: how many photo originals the device has not uploaded (the uploader's own query, stubbed). */
let uploadsWaiting = 0;
vi.mock('../../db/file-store.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../db/file-store.ts')>()),
  pendingUploads: async () => {
    if (uploadsWaiting < 0) throw new Error('the device refused the read');
    return Array.from({ length: uploadsWaiting }, (_, i) => ({ id: `photo-${i}` }));
  },
}));

const syncState = (pendingText: string, pendingCount: number): SyncState =>
  makeSyncState({
    counts: { pending: pendingCount, sheets_pending: pendingCount },
    badgeState: pendingCount > 0 ? 'pending' : 'ok',
    pendingText,
    pendingCount,
  });

const renderAccount = (sync: SyncState) =>
  render(
    <MemoryRouter>
      <SyncContext value={sync}>
        <ThemeProvider>
          {/* Story 29.1: the surface says a changed password in a Toast. */}
          <ToastProvider>
            <AccountSurface />
          </ToastProvider>
        </ThemeProvider>
      </SyncContext>
    </MemoryRouter>,
  );

/** Replaces `navigator.storage` for one test; returns the undo. */
function stubStorage(estimate: (() => Promise<StorageEstimate>) | null): () => void {
  const original = Object.getOwnPropertyDescriptor(navigator, 'storage');
  Object.defineProperty(navigator, 'storage', {
    configurable: true,
    value: estimate === null ? undefined : { estimate },
  });
  return () => {
    if (original === undefined) Reflect.deleteProperty(navigator, 'storage');
    else Object.defineProperty(navigator, 'storage', original);
  };
}

afterEach(() => {
  document.documentElement.removeAttribute('data-theme');
});

describe('Account: sign out with pending work (Story 20.11)', () => {
  /** A device database holding `ops` unsent outbox rows and `photos` photo originals not uploaded. */
  async function deviceWith(ops: number, photos = 0) {
    const db = openDatabase(`account-signout-${ops}-${photos}-${Math.random()}`);
    await db.open();
    for (let i = 0; i < ops; i++) await db.outbox.put({ op_id: `op-${i}`, status: i === 0 ? 'dead' : 'pending', path: 'x/y' } as never);
    uploadsWaiting = photos;
    session = { ...signedIn, database: db, signOut: vi.fn(async () => {}) };
    return db;
  }

  afterEach(async () => {
    const db = session.database;
    session = signedIn;
    uploadsWaiting = 0;
    if (db !== null) {
      db.close();
      await db.delete();
    }
  });

  it('flushes first ("Saindo…"), then counts what is still unsent; the Confirm dialog says Sair deletes it', async () => {
    const db = await deviceWith(3);
    let finish: () => void = () => {};
    const sync = syncState('3 fichas', 3);
    const syncNow = vi.fn(() => new Promise<'ran'>((resolve) => (finish = () => resolve('ran'))));
    renderAccount({ ...sync, syncNow });

    expect(await screen.findByTestId('account-pending-value')).toHaveTextContent('3 fichas aguardando envio');
    expect(screen.getByRole('link', { name: 'Ver status de sincronização' })).toHaveAttribute('href', '/sync');

    const sair = screen.getByRole('button', { name: 'Sair' });
    expect(sair).toHaveAccessibleDescription(
      '3 fichas aguardando envio. Sair envia o que puder, pede confirmação e apaga deste aparelho os dados desta conta.',
    );
    await userEvent.click(sair);
    expect(syncNow).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('button', { name: 'Saindo…' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    finish();

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAccessibleName('Sair com envios pendentes?');
    expect(dialog).toHaveAccessibleDescription('3 alterações ainda não foram enviadas. Sair apaga-as deste aparelho.');
    expect(screen.getByRole('button', { name: 'Sair mesmo assim' })).toBeInTheDocument();

    // Cancelar keeps everything: no sign-out, the outbox as it was.
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(session.signOut).not.toHaveBeenCalled();
    expect(await db.outbox.count()).toBe(3);

    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));
    finish();
    await screen.findByRole('dialog');
    await userEvent.click(screen.getByRole('button', { name: 'Sair mesmo assim' }));
    await waitFor(() => expect(session.signOut).toHaveBeenCalledTimes(1));
  });

  it('with nothing unsent after the flush, "Sair desta conta?" says the device data of this account is removed', async () => {
    await deviceWith(0);
    renderAccount(syncState('', 0));

    expect(await screen.findByTestId('account-pending-value')).toHaveTextContent('Nada aguardando envio');

    const sair = screen.getByRole('button', { name: 'Sair' });
    expect(sair).toHaveAccessibleDescription('Sair envia o que estiver pendente e apaga deste aparelho os dados desta conta.');
    await userEvent.click(sair);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAccessibleName('Sair desta conta?');
    expect(dialog).toHaveAccessibleDescription(
      'Os dados desta conta são apagados deste aparelho. Tudo já está no servidor e volta quando você entrar de novo.',
    );
    expect(screen.getByRole('button', { name: 'Sair mesmo assim' })).toBeInTheDocument();
  });

  it('counts photo originals not uploaded too, and uses the singular sentence for one', async () => {
    await deviceWith(0, 1);
    renderAccount(syncState('1 foto', 1));
    await userEvent.click(await screen.findByRole('button', { name: 'Sair' }));
    expect(await screen.findByRole('dialog')).toHaveAccessibleDescription('1 alteração ainda não foi enviada. Sair apaga-a deste aparelho.');
  });

  it('a count that cannot be read opens the pending dialog, never the nothing-pending one', async () => {
    await deviceWith(0);
    uploadsWaiting = -1;
    renderAccount(syncState('', 0));
    await userEvent.click(await screen.findByRole('button', { name: 'Sair' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAccessibleName('Sair com envios pendentes?');
    expect(dialog).toHaveAccessibleDescription('Não foi possível conferir o que ainda não foi enviado. Sair pode apagar alterações deste aparelho.');
  });

  it('E20-A1 (R-4a): with no open database handle the count cannot be read, so the pending dialog opens, never "nada pendente"', async () => {
    uploadsWaiting = 0;
    session = { ...signedIn, database: null, signOut: vi.fn(async () => {}) };
    renderAccount(syncState('', 0));
    await userEvent.click(await screen.findByRole('button', { name: 'Sair' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAccessibleName('Sair com envios pendentes?');
    expect(dialog).toHaveAccessibleDescription('Não foi possível conferir o que ainda não foi enviado. Sair pode apagar alterações deste aparelho.');
  });

  it('a sync round that never settles is waited for at most SIGN_OUT_FLUSH_WAIT_MS, then the confirm opens with the count', async () => {
    await deviceWith(2);
    const syncNow = vi.fn(() => new Promise<'ran'>(() => {}));
    renderAccount({ ...syncState('2 fichas', 2), syncNow });
    const sair = await screen.findByRole('button', { name: 'Sair' });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      await user.click(sair);
      expect(await screen.findByRole('button', { name: 'Saindo…' })).toBeInTheDocument();
      await act(async () => {
        vi.advanceTimersByTime(SIGN_OUT_FLUSH_WAIT_MS - 1_000);
      });
      expect(screen.queryByRole('dialog')).toBeNull();
      await act(async () => {
        vi.advanceTimersByTime(1_000);
      });
      const dialog = await screen.findByRole('dialog');
      expect(dialog).toHaveAccessibleName('Sair com envios pendentes?');
      expect(dialog).toHaveAccessibleDescription('2 alterações ainda não foram enviadas. Sair apaga-as deste aparelho.');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('26.11 Account: "Sair" while the account is paused (frame 94-conta-pausada.html)', () => {
  async function pausedDeviceWith(ops: number) {
    const db = openDatabase(`account-paused-${ops}-${Math.random()}`);
    await db.open();
    for (let i = 0; i < ops; i++) await db.outbox.put({ op_id: `op-${i}`, status: i === 0 ? 'sent' : 'pending', path: 'x/y' } as never);
    uploadsWaiting = 0;
    session = { ...signedIn, database: db, reAuthRequired: true, reAuthCause: 'paused', signOut: vi.fn(async () => {}) };
    return db;
  }

  afterEach(async () => {
    const db = session.database;
    session = signedIn;
    uploadsWaiting = 0;
    if (db !== null) {
      db.close();
      await db.delete();
    }
  });

  it('the Sessão note names the five waiting; the dialog names them and what happens, Cancelar is the default and keeps them', async () => {
    const db = await pausedDeviceWith(5);
    renderAccount(syncState('5 alterações', 5));

    const sair = await screen.findByRole('button', { name: 'Sair' });
    await waitFor(() =>
      expect(sair).toHaveAccessibleDescription('5 alterações aguardando envio. Com a conta pausada, elas só podem ser enviadas depois da reativação.'),
    );
    // The storage row is still there, with what waits.
    expect(screen.getByTestId('account-pending-value')).toHaveTextContent('5 alterações aguardando envio');

    await userEvent.click(sair);
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAccessibleName('Sair e apagar o que não foi enviado?');
    expect(dialog).toHaveAccessibleDescription(
      '5 alterações ainda não foram enviadas e não podem ser enviadas agora, porque a sua conta está pausada. Se você sair, elas são apagadas deste aparelho. Se ficar, elas são enviadas quando a conta for reativada.',
    );
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Sair e apagar' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(session.signOut).not.toHaveBeenCalled();
    expect(await db.outbox.count()).toBe(5);

    // Confirming signs out (the session deletes the device data).
    await userEvent.click(screen.getByRole('button', { name: 'Sair' }));
    await screen.findByRole('dialog');
    await userEvent.click(screen.getByRole('button', { name: 'Sair e apagar' }));
    await waitFor(() => expect(session.signOut).toHaveBeenCalledTimes(1));
  });

  it('paused with nothing unsent keeps the plain dialog', async () => {
    await pausedDeviceWith(0);
    renderAccount(syncState('', 0));
    const sair = await screen.findByRole('button', { name: 'Sair' });
    expect(sair).toHaveAccessibleDescription('Sair envia o que estiver pendente e apaga deste aparelho os dados desta conta.');
    await userEvent.click(sair);
    expect(await screen.findByRole('dialog')).toHaveAccessibleName('Sair desta conta?');
  });

  it('an ended session (not a pause) keeps the Story 20.11 dialog', async () => {
    const db = await pausedDeviceWith(2);
    session = { ...session, database: db, reAuthCause: 'expired' };
    renderAccount(syncState('2 fichas', 2));
    await userEvent.click(await screen.findByRole('button', { name: 'Sair' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAccessibleName('Sair com envios pendentes?');
    expect(dialog).toHaveAccessibleDescription('2 alterações ainda não foram enviadas. Sair apaga-as deste aparelho.');
  });
});

describe('Account: Tema', () => {
  it('the visible .seg button carries aria-checked and the root element follows at once', async () => {
    const { container } = renderAccount(syncState('', 0));

    const group = screen.getByRole('radiogroup', { name: 'Tema' });
    expect(group).toHaveClass('segmented');
    expect(screen.getByRole('radio', { name: 'Sistema' })).toHaveAttribute('aria-checked', 'true');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);

    await userEvent.click(screen.getByRole('radio', { name: 'Escuro' }));
    const dark = screen.getByRole('radio', { name: 'Escuro' });
    expect(dark).toHaveClass('seg');
    // The selector `components.css` styles is `.segmented .seg[aria-checked="true"]`.
    expect(container.querySelectorAll('.segmented .seg[aria-checked="true"]')).toHaveLength(1);
    expect(dark).toHaveAttribute('aria-checked', 'true');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    await userEvent.click(screen.getByRole('radio', { name: 'Sistema' }));
    // "Sistema" removes the attribute so prefers-color-scheme decides again.
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('has no axe violations', async () => {
    const { container } = renderAccount(syncState('', 0));
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('Account: Armazenamento', () => {
  it('renders the kernel storage line when the browser has an estimate', async () => {
    const undo = stubStorage(async () => ({ usage: 1_288_490_188 }));
    try {
      renderAccount(syncState('', 0));
      await waitFor(() =>
        expect(screen.getByTestId('storage-value')).toHaveTextContent('1,2 GB· 0 relatórios · 0 fotos neste aparelho'),
      );
      expect(screen.getByTestId('storage-value').querySelector('.sr-value.t-value')).toHaveTextContent('1,2 GB');
      // F-21: no second line while no photo waits to be sent.
      expect(screen.queryByTestId('storage-awaiting')).toBeNull();
    } finally {
      undo();
    }
  });

  it('F-21: photos still in the outbox get a second line, "N fotos aguardando envio"', async () => {
    const undo = stubStorage(async () => ({ usage: 5 * 1024 ** 2 }));
    try {
      renderAccount(makeSyncState({ counts: { pending: 2, photos_pending: 2 }, badgeState: 'pending', pendingText: '2 fotos', pendingCount: 2 }));
      expect(await screen.findByTestId('storage-awaiting')).toHaveTextContent('2 fotos aguardando envio');
      expect(screen.getByTestId('storage-value')).toHaveTextContent('5,0 MB· 0 relatórios · 0 fotos neste aparelho');
    } finally {
      undo();
    }
  });

  it('says so and does not throw when navigator.storage is absent', async () => {
    const undo = stubStorage(null);
    try {
      renderAccount(syncState('', 0));
      await waitFor(() =>
        expect(screen.getByTestId('storage-value')).toHaveTextContent('Indisponível neste navegador'),
      );
      expect(screen.getByRole('link', { name: 'Ver status de sincronização' })).toHaveAttribute('href', '/sync');
    } finally {
      undo();
    }
  });

  it('survives an estimate that rejects', async () => {
    const undo = stubStorage(async () => {
      throw new Error('denied');
    });
    try {
      renderAccount(syncState('', 0));
      await waitFor(() =>
        expect(screen.getByTestId('storage-value')).toHaveTextContent('Indisponível neste navegador'),
      );
    } finally {
      undo();
    }
  });
});

describe('Account: Registro profissional reads the device (retro A2)', () => {
  it('shows the kernel user row once the company pull has brought it, and the session profile until then', async () => {
    renderAccount(syncState('', 0));
    expect(screen.getByTestId('registration-row-value')).toHaveTextContent('CREA SP 1000000001 · Eng. Eletricista');
    cleanup();

    const db = openDatabase(signedIn.user!.id);
    await db.open();
    const row: UserRow = {
      id: signedIn.user!.id,
      name: 'Ana Alves',
      email: 'a@teste.local',
      council: 'crt',
      registration_number: 'SP 7777',
      title: 'Técnico(a) em Eletrotécnica',
      photo_location_enabled: false,
    };
    await db.entities.put(toRecord(entityKey('user', row.id), row));
    session = { ...signedIn, database: db };
    try {
      renderAccount(syncState('', 0));
      await waitFor(() =>
        expect(screen.getByTestId('registration-row-value')).toHaveTextContent('CRT SP 7777 · Técnico(a) em Eletrotécnica'),
      );
      // The dialog opens on what the row shows.
      await userEvent.click(screen.getByRole('button', { name: 'Editar' }));
      expect(screen.getByLabelText('Número CRT')).toHaveValue('SP 7777');
    } finally {
      session = signedIn;
      db.close();
      await db.delete();
    }
  });
});

describe('Account: the two dialogs share one modal shell (retro F-DUP-1, F-UNVERIFIED-1)', () => {
  it('Sair: aria-modal on the dialog, focus on Cancelar, back on Sair after Cancelar and after Esc', async () => {
    const { baseElement } = renderAccount(syncState('', 0));
    const sair = screen.getByRole('button', { name: 'Sair' });

    await userEvent.click(sair);
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveClass('confirm-dialog');
    expect(dialog.closest('.dialog-modal')).not.toBeNull();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus());
    expect(await axe(baseElement)).toHaveNoViolations();

    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(sair).toHaveFocus());

    await userEvent.click(sair);
    await screen.findByRole('dialog');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(sair).toHaveFocus());
    expect(signedIn.signOut).not.toHaveBeenCalled();
  });

  it('Editar: a Form dialog whose Conselho is one Tab stop driven by arrows; focus returns to Editar', async () => {
    renderAccount(syncState('', 0));
    const editar = screen.getByRole('button', { name: 'Editar' });

    await userEvent.click(editar);
    const dialog = screen.getByRole('dialog', { name: 'Registro profissional' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveClass('form-dialog');

    // Initial focus on the first field: the checked Conselho segment, the group's only stop.
    const group = screen.getByRole('radiogroup', { name: 'Conselho' });
    const crea = screen.getByRole('radio', { name: 'CREA' });
    const crt = screen.getByRole('radio', { name: 'CRT' });
    await waitFor(() => expect(crea).toHaveFocus());
    expect(group.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
    expect(crt).toHaveAttribute('tabindex', '-1');
    await userEvent.keyboard('{ArrowRight}');
    expect(crt).toHaveFocus();
    expect(crt).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByLabelText('Título impresso')).toHaveValue('Técnico(a) em Eletrotécnica');
    // One Tab leaves the group for the number field.
    await userEvent.tab();
    expect(screen.getByLabelText('Número CRT')).toHaveFocus();

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(editar).toHaveFocus());

    await userEvent.click(editar);
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(editar).toHaveFocus());

    await userEvent.click(editar);
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(signedIn.saveRegistration).toHaveBeenCalled();
    await waitFor(() => expect(editar).toHaveFocus());
  });
});

describe('11.5 Account: "Localização nas fotos"', () => {
  async function withDevice(row: Partial<UserRow>, denied: boolean): Promise<ReturnType<typeof openDatabase>> {
    const db = openDatabase(signedIn.user!.id);
    await db.open();
    const user: UserRow = {
      id: signedIn.user!.id,
      name: 'Ana Alves',
      email: 'a@teste.local',
      council: 'crea',
      registration_number: 'SP 1000000001',
      title: 'Eng. Eletricista',
      photo_location_enabled: true,
      ...row,
    };
    await db.entities.put(toRecord(entityKey('user', user.id), user));
    if (denied) await db.local_prefs.put({ key: GEOLOCATION_DENIED_PREF, value: true });
    return db;
  }

  it('is on by default with the "on" helper; a press commits the switch through the session, with no undo toast', async () => {
    const savePhotoLocation = vi.fn(async () => {});
    session = { ...signedIn, savePhotoLocation };
    try {
      const { baseElement } = renderAccount(syncState('', 0));
      const toggle = screen.getByRole('switch', { name: 'Gravar coordenadas em cada foto' });
      expect(screen.getByRole('heading', { name: 'Localização nas fotos' })).toBeVisible();
      expect(toggle).toHaveAttribute('aria-checked', 'true');
      expect(toggle).toHaveAccessibleDescription(/O aparelho pede permissão na primeira foto/);
      expect(screen.getByText(/Impressas na seção 7 com a data e a hora/)).toBeVisible();
      await userEvent.click(toggle);
      expect(savePhotoLocation).toHaveBeenCalledWith(false);
      expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull();
      expect(await axe(baseElement)).toHaveNoViolations();
    } finally {
      session = signedIn;
    }
  });

  it('a switch the device refuses to store says so, and stays as it was', async () => {
    const savePhotoLocation = vi.fn(async () => {
      throw new Error('refused');
    });
    session = { ...signedIn, savePhotoLocation };
    try {
      renderAccount(syncState('', 0));
      const toggle = screen.getByRole('switch', { name: 'Gravar coordenadas em cada foto' });
      await userEvent.click(toggle);
      expect(savePhotoLocation).toHaveBeenCalledWith(false);
      expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível salvar. Tente de novo.');
      expect(toggle).toHaveAttribute('aria-checked', 'true');
    } finally {
      session = signedIn;
    }
  });

  it('reads the device row: off shows the "off" helper', async () => {
    const db = await withDevice({ photo_location_enabled: false }, false);
    session = { ...signedIn, database: db };
    try {
      renderAccount(syncState('', 0));
      const toggle = await screen.findByRole('switch', { name: 'Gravar coordenadas em cada foto' });
      await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'));
      expect(toggle).toHaveAccessibleDescription('Fotos sem coordenadas — a seção 7 imprime só a data e a hora de cada imagem.');
    } finally {
      session = signedIn;
      db.close();
      await db.delete();
    }
  });

  it('an OS denial shows the amber denied line in place of the "on" helper, and the switch stays on', async () => {
    const db = await withDevice({ photo_location_enabled: true }, true);
    session = { ...signedIn, database: db };
    try {
      renderAccount(syncState('', 0));
      const line = await screen.findByText(/^Permissão negada no aparelho — as fotos saem sem coordenadas\./);
      expect(line).toHaveAttribute('data-tone', 'amber');
      const toggle = screen.getByRole('switch', { name: 'Gravar coordenadas em cada foto' });
      expect(toggle).toHaveAttribute('aria-checked', 'true');
      expect(toggle).toHaveAccessibleDescription(/Permissão negada no aparelho/);
      expect(screen.queryByText(/O aparelho pede permissão na primeira foto/)).toBeNull();
    } finally {
      session = signedIn;
      db.close();
      await db.delete();
    }
  });

  it('a Permissions API state of granted clears the denial; denied records it', async () => {
    const db = await withDevice({ photo_location_enabled: true }, true);
    session = { ...signedIn, database: db };
    let state: PermissionState = 'granted';
    const original = Object.getOwnPropertyDescriptor(navigator, 'permissions');
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: { query: async () => ({ state, addEventListener: () => {}, removeEventListener: () => {} }) },
    });
    try {
      renderAccount(syncState('', 0));
      await waitFor(() => expect(screen.getByText(/O aparelho pede permissão na primeira foto/)).toBeVisible());
      expect(await db.local_prefs.get(GEOLOCATION_DENIED_PREF)).toBeUndefined();
      cleanup();
      state = 'denied';
      renderAccount(syncState('', 0));
      expect(await screen.findByText(/^Permissão negada no aparelho/)).toBeVisible();
    } finally {
      if (original === undefined) Reflect.deleteProperty(navigator, 'permissions');
      else Object.defineProperty(navigator, 'permissions', original);
      session = signedIn;
      db.close();
      await db.delete();
    }
  });
});

describe('17.2 Account: "Câmera do aparelho"', () => {
  /** Replaces `navigator.maxTouchPoints` for one test; returns the undo. */
  function stubTouchPoints(points: number): () => void {
    const original = Object.getOwnPropertyDescriptor(navigator, 'maxTouchPoints');
    Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: points });
    return () => {
      if (original === undefined) Reflect.deleteProperty(navigator, 'maxTouchPoints');
      else Object.defineProperty(navigator, 'maxTouchPoints', original);
    };
  }

  /** The device's database with this user's row (the surface waits for it before it renders). */
  async function withDatabase(): Promise<ReturnType<typeof openDatabase>> {
    const db = openDatabase(signedIn.user!.id);
    await db.delete();
    await db.open();
    const user: UserRow = {
      id: signedIn.user!.id,
      name: 'Ana Alves',
      email: 'a@teste.local',
      council: 'crea',
      registration_number: 'SP 1000000001',
      title: 'Eng. Eletricista',
      photo_location_enabled: true,
    };
    await db.entities.put(toRecord(entityKey('user', user.id), user));
    return db;
  }

  it('on a touch device it is on by default, with its sub line and the 17.7 note; a tap writes local_prefs at once and a reload keeps it', async () => {
    const undo = stubTouchPoints(5);
    const db = await withDatabase();
    session = { ...signedIn, database: db };
    try {
      const { baseElement } = renderAccount(syncState('', 0));
      expect(await screen.findByRole('heading', { name: 'Câmera' })).toBeVisible();
      const toggle = screen.getByRole('switch', { name: 'Câmera do aparelho' });
      await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'));
      expect(toggle).toHaveAccessibleDescription(
        'Cada toque abre a câmera do aparelho e tira uma foto. Desligado, a câmera abre aqui dentro, com rajada, lanterna e zoom.',
      );
      expect(screen.getByText('As fotos ficam no relatório. Para guardar uma cópia na galeria, use Salvar no aparelho na foto.')).toBeVisible();
      await userEvent.click(toggle);
      expect(toggle).toHaveAttribute('aria-checked', 'false');
      await waitFor(async () => expect(await db.local_prefs.get(CAMERA_APP_PREF)).toEqual({ key: 'camera_app', value: false }));
      expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull();
      expect(await axe(baseElement)).toHaveNoViolations();
      cleanup();
      renderAccount(syncState('', 0));
      await waitFor(async () => expect(await screen.findByRole('switch', { name: 'Câmera do aparelho' })).toHaveAttribute('aria-checked', 'false'));
    } finally {
      undo();
      session = signedIn;
      db.close();
      await db.delete();
    }
  });

  it('on a desktop (no touch points) it is off by default, and a tap turns it on', async () => {
    const undo = stubTouchPoints(0);
    const db = await withDatabase();
    session = { ...signedIn, database: db };
    try {
      renderAccount(syncState('', 0));
      const toggle = await screen.findByRole('switch', { name: 'Câmera do aparelho' });
      expect(toggle).toHaveAttribute('aria-checked', 'false');
      await userEvent.click(toggle);
      expect(toggle).toHaveAttribute('aria-checked', 'true');
      await waitFor(async () => expect((await db.local_prefs.get(CAMERA_APP_PREF))?.value).toBe(true));
    } finally {
      undo();
      session = signedIn;
      db.close();
      await db.delete();
    }
  });

  it('a write the device refuses logs it, and the row keeps the tapped state', async () => {
    const undo = stubTouchPoints(5);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const db = await withDatabase();
    const put = vi.spyOn(db.local_prefs, 'put').mockRejectedValue(new Error('refused'));
    session = { ...signedIn, database: db };
    try {
      renderAccount(syncState('', 0));
      const toggle = await screen.findByRole('switch', { name: 'Câmera do aparelho' });
      await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'));
      await userEvent.click(toggle);
      await waitFor(() => expect(errors).toHaveBeenCalledWith('camera app not saved', expect.any(Error)));
      expect(toggle).toHaveAttribute('aria-checked', 'false');
    } finally {
      put.mockRestore();
      errors.mockRestore();
      undo();
      session = signedIn;
      db.close();
      await db.delete();
    }
  });
});

describe('Account: Uso do aplicativo (Epic 18, Story 18.2)', () => {
  it('states in one sentence what the device records, for how long and why, naming the product', () => {
    renderAccount(syncState('', 0));
    const heading = screen.getByRole('heading', { level: 2, name: 'Uso do aplicativo' });
    const section = heading.closest('section');
    expect(section).not.toBeNull();
    expect(section).toHaveTextContent(
      `Este aparelho registra as telas abertas, os toques, as esperas, os erros e o tipo de tela e de conexão, nunca o que é digitado, e os guarda por 90 dias para melhorar o ${PRODUTO}.`,
    );
  });
});

/* Story 33.1 (`90-account.html`, `94-conta-pausada.html`): the version the device runs, the last line of Conta. */
describe('33.1-COMP the version line of Conta', () => {
  afterEach(() => {
    session = signedIn;
  });

  it.each([
    ['online', {}],
    ['offline', { online: false }],
    ['with the account paused', { reAuthRequired: true, reAuthCause: 'paused' as const }],
  ])('is the last line, after "Sair" and its note, %s', async (_label, change) => {
    session = { ...signedIn, ...change };
    const { container } = renderAccount(syncState('', 0));
    const line = container.querySelector('.content > .app-version');
    expect(line).toHaveTextContent('Conforme · dev');
    expect(line?.tagName).toBe('P');
    expect(line?.nextElementSibling).toBeNull();
    expect(line?.previousElementSibling?.querySelector('.sign-out')).not.toBeNull();
    expect(screen.getAllByText('Conforme · dev')).toHaveLength(1);
    expect(await axe(container)).toHaveNoViolations();
  });
});
