// Pantallas previas a la app: entrar, pedir acceso, recuperar contraseña y espera de aprobación.
import { esc } from './logic.js';

const MIN_PASSWORD = 10;
const body = () => document.querySelector('#gateBody');

const MESSAGES = {
  invalid_credentials: 'El correo o la contraseña no son correctos.',
  email_not_confirmed: 'Confirma antes tu correo con el enlace que te enviamos.',
  user_already_exists: 'Ya hay una cuenta con ese correo. Entra o recupera la contraseña.',
  email_exists: 'Ya hay una cuenta con ese correo. Entra o recupera la contraseña.',
  weak_password: 'La contraseña es demasiado fácil de adivinar. Prueba con otra más larga.',
  same_password: 'La contraseña nueva tiene que ser distinta de la anterior.',
  signup_disabled: 'Ahora mismo no se admiten cuentas nuevas.',
  email_address_invalid: 'Ese correo no es válido.',
  over_email_send_rate_limit: 'Se han enviado demasiados correos. Espera una hora y vuelve a intentarlo.',
  over_request_rate_limit: 'Demasiados intentos. Espera unos minutos.',
};
const explain = (e) =>
  MESSAGES[e?.code] || 'No se ha podido completar. Comprueba la conexión y vuelve a intentarlo.';

const field = (id, label, type, attrs) =>
  `<div><label class="lab" for="${id}">${label}</label><input id="${id}" name="${id}" type="${type}" required ${attrs}></div>`;
const email = field('gEmail', 'Correo', 'email', 'autocomplete="email" maxlength="254"');
const password = (label, auto) =>
  field(
    'gPass',
    label,
    'password',
    `autocomplete="${auto}" minlength="${auto === 'new-password' ? MIN_PASSWORD : 1}" maxlength="72"`,
  );

function form(html, submitLabel, onSubmit, extra = '') {
  body().innerHTML = `<form style="display:grid;gap:16px" novalidate>${html}<p class="warn" role="alert" hidden></p><button class="btn main">${submitLabel}</button></form>${extra}`;
  const f = body().querySelector('form'),
    err = f.querySelector('.warn'),
    btn = f.querySelector('.btn');
  const fail = (t) => {
    err.textContent = t;
    err.hidden = false;
  };
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    const bad = [...f.elements].find((x) => x.willValidate && !x.validity.valid);
    if (bad) {
      bad.focus();
      return fail(
        bad.validity.tooShort
          ? `La contraseña necesita al menos ${MIN_PASSWORD} caracteres.`
          : bad.type === 'email' && bad.value
            ? 'Ese correo no es válido.'
            : 'Rellena todos los campos.',
      );
    }
    btn.disabled = true;
    try {
      const { error } = (await onSubmit(Object.fromEntries(new FormData(f)))) || {};
      if (error) fail(explain(error));
    } catch (x) {
      fail(explain(x));
    } finally {
      btn.disabled = false;
    }
  });
}
const link = (id, t) => `<button type="button" class="link" id="${id}">${t}</button>`;
const on = (id, f) =>
  body()
    .querySelector('#' + id)
    .addEventListener('click', f);
const say = (title, t, extra = '') => (body().innerHTML = `<h2>${title}</h2><p>${t}</p>${extra}`);
const here = () => location.origin + location.pathname;

export function showSetup() {
  say(
    'Falta conectar la base de datos',
    'Añade la dirección y la clave publicable de Supabase en <code>js/config.js</code>.',
  );
}

export function showLogin(client) {
  form(
    email + password('Contraseña', 'current-password'),
    'Entrar',
    (v) => client.auth.signInWithPassword({ email: v.gEmail.trim(), password: v.gPass }),
    `<div class="acts" style="justify-content:space-between">${link('toSignup', 'Pedir acceso')}${link('toForgot', 'He olvidado la contraseña')}</div>`,
  );
  on('toSignup', () => showSignup(client));
  on('toForgot', () => showForgot(client));
}

function showSignup(client) {
  form(
    `<p class="soft">Crea tu cuenta. Podrás usarla cuando quien administra la app apruebe el acceso.</p>${field('gName', 'Nombre', 'text', 'autocomplete="name" maxlength="80"')}${email}${password(`Contraseña <small>mínimo ${MIN_PASSWORD} caracteres</small>`, 'new-password')}
    <p class="soft">Quien administra ve tu nombre y tu correo. Tus entrenamientos no aparecen en su panel, aunque se guardan en su base de datos.</p>`,
    'Pedir acceso',
    async (v) => {
      const r = await client.auth.signUp({
        email: v.gEmail.trim(),
        password: v.gPass,
        options: { data: { name: v.gName.trim() }, emailRedirectTo: here() },
      });
      if (!r.error && !r.data.session)
        say(
          'Revisa tu correo',
          'Te hemos enviado un enlace para confirmar la cuenta. Después, tu solicitud quedará pendiente de aprobación.',
        );
      return r;
    },
    link('toLogin', 'Ya tengo cuenta'),
  );
  on('toLogin', () => showLogin(client));
}

function showForgot(client) {
  form(
    `<p class="soft">Te enviaremos un enlace para elegir otra contraseña. Ábrelo en este mismo navegador.</p>${email}`,
    'Enviar enlace',
    async (v) => {
      const r = await client.auth.resetPasswordForEmail(v.gEmail.trim(), { redirectTo: here() });
      if (!r.error)
        say(
          'Revisa tu correo',
          'Si hay una cuenta con esa dirección, recibirás un enlace en unos minutos. Si no llega, avisa a quien administra la app.',
        );
      return r;
    },
    link('toLogin', 'Volver'),
  );
  on('toLogin', () => showLogin(client));
}

export function showNewPassword(client, done) {
  form(password('Contraseña nueva', 'new-password'), 'Guardar contraseña', async (v) => {
    const r = await client.auth.updateUser({ password: v.gPass });
    if (!r.error) done();
    return r;
  });
}

export function showWaiting(profile, { retry, signOut }) {
  const blocked = profile?.status === 'blocked';
  say(
    blocked ? 'Sin acceso' : 'Solicitud pendiente',
    blocked
      ? 'Tu cuenta no tiene acceso a la app. Si crees que es un error, habla con quien la administra.'
      : `Tu cuenta${profile?.email ? ` (${esc(profile.email)})` : ''} está creada. Podrás entrar cuando quien administra la app la apruebe.`,
    `<div class="acts"><button type="button" class="btn main" id="retry">Comprobar de nuevo</button>${link('out', 'Cerrar sesión')}</div>`,
  );
  on('retry', retry);
  on('out', signOut);
}

export function showProblem({ retry, signOut }) {
  say(
    'No se puede conectar',
    'No hemos podido cargar tus datos. Comprueba la conexión y vuelve a intentarlo.',
    `<div class="acts"><button type="button" class="btn main" id="retry">Reintentar</button>${link('out', 'Cerrar sesión')}</div>`,
  );
  on('retry', retry);
  on('out', signOut);
}
