import { PRODUTO } from '@app/domain';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from '../../test-axe.ts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SignInResult } from '../../api/auth-client.ts';
import type { SessionState } from '../../state/session.tsx';
import { LoginSurface, validateLogin } from './login-surface.tsx';

/*
 * Retro U4: Login says what failed. Field checks run on the device before any request;
 * "E-mail ou senha incorretos." is only the server rejecting the pair; a server that does not answer
 * has its own sentence and marks no field; only a device without a network says "Sem
 * conexão". The session is mocked at the module, as the Account test does.
 */

const signIn = vi.fn<(email: string, password: string) => Promise<SignInResult>>();

let session: Partial<SessionState> = {};

vi.mock('../../state/session.tsx', () => ({ useSession: () => session }));

beforeEach(() => {
  signIn.mockReset();
  session = { status: 'signed-out', user: null, online: true, reAuthRequired: false, signIn };
});

async function fillAndSubmit(email: string, password: string) {
  if (email !== '') await userEvent.type(screen.getByLabelText('E-mail'), email);
  if (password !== '') await userEvent.type(screen.getByLabelText('Senha'), password);
  await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
}

describe('validateLogin', () => {
  it('asks for both fields and an e-mail with a shape', () => {
    expect(validateLogin('', '')).toEqual({ email: 'Informe o e-mail', password: 'Informe a senha' });
    expect(validateLogin('nao-e-email', 'x')).toEqual({ email: 'E-mail inválido', password: null });
    expect(validateLogin('a@teste', 'x')).toEqual({ email: 'E-mail inválido', password: null });
    expect(validateLogin(' a@teste.local ', 'x')).toEqual({ email: null, password: null });
  });
});

describe('Login surface', () => {
  it('an empty form sends nothing and names both fields, focusing the first', async () => {
    render(<LoginSurface />);
    await fillAndSubmit('', '');
    expect(signIn).not.toHaveBeenCalled();
    const email = screen.getByLabelText('E-mail');
    const password = screen.getByLabelText('Senha');
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveAccessibleDescription('Informe o e-mail');
    expect(password).toHaveAttribute('aria-invalid', 'true');
    expect(password).toHaveAccessibleDescription('Informe a senha');
    expect(screen.getAllByRole('alert').map((node) => node.textContent)).toEqual(['Informe o e-mail', 'Informe a senha']);
    expect(email).toHaveFocus();
  });

  it('a malformed e-mail sends nothing and is named on the e-mail field only', async () => {
    render(<LoginSurface />);
    await fillAndSubmit('nao-e-email', 'segredo');
    expect(signIn).not.toHaveBeenCalled();
    expect(screen.getByLabelText('E-mail')).toHaveAccessibleDescription('E-mail inválido');
    expect(screen.getByLabelText('Senha')).not.toHaveAttribute('aria-invalid');
  });

  it('a wrong pair is "E-mail ou senha incorretos." under the password, as before', async () => {
    signIn.mockResolvedValue({ ok: false, reason: 'credentials', message: 'E-mail ou senha incorretos.' });
    render(<LoginSurface />);
    await fillAndSubmit('a@teste.local', 'errada');
    expect(signIn).toHaveBeenCalledWith('a@teste.local', 'errada');
    const password = screen.getByLabelText('Senha');
    expect(password).toHaveAttribute('aria-invalid', 'true');
    expect(password).toHaveAccessibleDescription('E-mail ou senha incorretos.');
  });

  it('L10: too many attempts (429) has its own sentence, marks no field and never says "E-mail ou senha incorretos."', async () => {
    signIn.mockResolvedValue({ ok: false, reason: 'rate-limited', message: 'Muitas tentativas. Tente novamente em alguns minutos.' });
    const { container } = render(<LoginSurface />);
    await fillAndSubmit('a@teste.local', 'certa');
    expect(await screen.findByRole('alert')).toHaveTextContent('Muitas tentativas. Tente novamente em alguns minutos.');
    expect(screen.getByLabelText('Senha')).not.toHaveAttribute('aria-invalid');
    expect(container).not.toHaveTextContent('E-mail ou senha incorretos.');
  });

  it('F-23: after an expired session the e-mail of that account is already typed', () => {
    session = { ...session, status: 'signed-in', reAuthRequired: true, user: { id: 'u', name: 'Ana', email: 'ana@teste.local', companyId: 'c', companyName: 'E', council: null, registrationNumber: null, title: null } };
    render(<LoginSurface />);
    expect(screen.getByLabelText('E-mail')).toHaveValue('ana@teste.local');
  });

  it('F-23: with no user in the session, the e-mail of the last session on this device is typed', () => {
    window.localStorage.setItem(
      'releng.last-session',
      JSON.stringify({ id: '0a000000-0000-7000-8000-0000000000a1', name: 'Bento', email: 'bento@teste.local', companyId: '0a000000-0000-7000-8000-00000000000a', companyName: 'E', council: null, registrationNumber: null, title: null }),
    );
    try {
      render(<LoginSurface />);
      expect(screen.getByLabelText('E-mail')).toHaveValue('bento@teste.local');
    } finally {
      window.localStorage.removeItem('releng.last-session');
    }
  });

  it('a server that does not answer has its own sentence and marks no field', async () => {
    signIn.mockResolvedValue({
      ok: false,
      reason: 'server',
      message: 'Não foi possível falar com o servidor. Tente de novo em instantes.',
    });
    const { container } = render(<LoginSurface />);
    await fillAndSubmit('a@teste.local', 'certa');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível falar com o servidor. Tente de novo em instantes.',
    );
    expect(screen.getByLabelText('Senha')).not.toHaveAttribute('aria-invalid');
    expect(screen.getByLabelText('E-mail')).not.toHaveAttribute('aria-invalid');
    expect(container).not.toHaveTextContent('E-mail ou senha incorretos.');
    expect(container).not.toHaveTextContent('Sem conexão');
    // A retry is allowed at once.
    signIn.mockResolvedValue({ ok: false, reason: 'credentials', message: 'E-mail ou senha incorretos.' });
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(signIn).toHaveBeenCalledTimes(2);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('offline keeps the offline sentence and a disabled Entrar that sends nothing', async () => {
    session = { ...session, online: false };
    render(<LoginSurface />);
    expect(screen.getByRole('status')).toHaveTextContent(/^Sem conexão/);
    // e20f (QA N5): a sign-out deletes the device's relatórios, so the sentence promises only the ones still kept.
    expect(screen.getByRole('status')).toHaveTextContent('os relatórios ainda guardados neste aparelho continuam disponíveis após o login.');
    const button = screen.getByRole('button', { name: 'Entrar' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription('Entrar precisa de conexão');
    await fillAndSubmit('a@teste.local', 'certa');
    expect(signIn).not.toHaveBeenCalled();
  });

  it('going offline after "E-mail ou senha incorretos." shows the offline sentence alone', async () => {
    signIn.mockResolvedValue({ ok: false, reason: 'credentials', message: 'E-mail ou senha incorretos.' });
    const { container, rerender } = render(<LoginSurface />);
    await fillAndSubmit('a@teste.local', 'errada');
    expect(screen.getByLabelText('Senha')).toHaveAccessibleDescription('E-mail ou senha incorretos.');

    session = { ...session, online: false };
    rerender(<LoginSurface />);
    expect(screen.getByRole('status')).toHaveTextContent(/^Sem conexão/);
    expect(container).not.toHaveTextContent('E-mail ou senha incorretos.');
    expect(screen.getByLabelText('Senha')).not.toHaveAttribute('aria-invalid');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('the page title is the product name', () => {
    render(<LoginSurface />);
    expect(document.title).toBe(PRODUTO);
  });
});

describe('26.11 Login: a paused or removed account (frame 12-login-pausada.html)', () => {
  it('reads "Conta pausada. Fale com o administrador." under the password, marks no field, keeps both values', async () => {
    signIn.mockResolvedValue({ ok: false, reason: 'inactive', message: 'Conta pausada. Fale com o administrador.' });
    const { container } = render(<LoginSurface />);
    await fillAndSubmit('diego@teste.local', 'a-senha-dele');
    const password = screen.getByLabelText('Senha');
    expect(await screen.findByRole('alert')).toHaveTextContent('Conta pausada. Fale com o administrador.');
    expect(password).toHaveAccessibleDescription('Conta pausada. Fale com o administrador.');
    expect(password).not.toHaveAttribute('aria-invalid');
    expect(screen.getByLabelText('E-mail')).not.toHaveAttribute('aria-invalid');
    expect(container.querySelector('.input.is-invalid')).toBeNull();
    expect(screen.getByLabelText('E-mail')).toHaveValue('diego@teste.local');
    expect(password).toHaveValue('a-senha-dele');
    expect(container).not.toHaveTextContent('E-mail ou senha incorretos.');
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('26.6 Login: "Esqueci minha senha" and the set-password notice', () => {
  it('the Text button under "Entrar" hands the typed e-mail to the route', async () => {
    const onForgot = vi.fn();
    render(<LoginSurface onForgot={onForgot} />);
    await userEvent.type(screen.getByLabelText('E-mail'), ' ana@teste.local ');
    const forgot = screen.getByRole('button', { name: 'Esqueci minha senha' });
    expect(forgot).toHaveClass('btn', 'btn-text', 'login-forgot');
    await userEvent.click(forgot);
    expect(onForgot).toHaveBeenCalledWith('ana@teste.local');
    expect(signIn).not.toHaveBeenCalled();
  });

  it('the line a set-password page carries is a status line on Login', () => {
    render(<LoginSurface notice="Senha criada. Entre com o seu e-mail e a senha nova." />);
    expect(screen.getByRole('status')).toHaveTextContent('Senha criada. Entre com o seu e-mail e a senha nova.');
  });

  it('e26s-UNIT the line goes once a sign-in fails, so it never stands above "E-mail ou senha incorretos."', async () => {
    signIn.mockResolvedValue({ ok: false, reason: 'credentials', message: 'E-mail ou senha incorretos.' });
    render(<LoginSurface notice="Senha criada. Entre com o seu e-mail e a senha nova." />);
    expect(screen.getByText('Senha criada. Entre com o seu e-mail e a senha nova.')).toBeInTheDocument();
    await fillAndSubmit('ana@teste.local', 'errada');
    expect(await screen.findByText('E-mail ou senha incorretos.')).toBeInTheDocument();
    expect(screen.queryByText('Senha criada. Entre com o seu e-mail e a senha nova.')).toBeNull();
  });
});

/* Story 33.1 (`10-login.html`, `12-login-pausada.html`): the version the device runs, under the foot line. */
describe('33.1-COMP the version line of Login', () => {
  /** The last element of the form, right after the foot line, and no control. */
  function expectLine(container: HTMLElement) {
    const line = container.querySelector('.login-form > .app-version');
    expect(line).toHaveTextContent('Conforme · dev');
    expect(line?.tagName).toBe('P');
    expect(line?.previousElementSibling).toHaveTextContent('Acesso fornecido pela sua empresa. Sem cadastro por aqui.');
    expect(line?.nextElementSibling).toBeNull();
  }

  it('follows the foot line, online and offline, with no axe violation', async () => {
    const online = render(<LoginSurface />);
    expectLine(online.container);
    expect(await axe(online.container)).toHaveNoViolations();
    online.unmount();
    session = { ...session, online: false };
    expectLine(render(<LoginSurface />).container);
  });

  it.each([
    ['credentials', 'E-mail ou senha incorretos.'],
    ['inactive', 'Conta pausada. Fale com o administrador.'],
  ] as const)('stays after a sign-in refused as %s', async (reason, message) => {
    signIn.mockResolvedValue({ ok: false, reason, message });
    const { container } = render(<LoginSurface />);
    await fillAndSubmit('a@teste.local', 'errada');
    expect(await screen.findByText(message)).toBeInTheDocument();
    expectLine(container);
  });
});
