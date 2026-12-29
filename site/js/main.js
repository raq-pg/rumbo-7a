// Arranque: decide qué ve cada persona según su sesión y el estado de su acceso.
import { SUPABASE_KEY, SUPABASE_URL } from './config.js';
import { showLogin, showNewPassword, showProblem, showSetup, showWaiting } from './auth.js';
import { createStore, getProfile } from './store.js';
import { mount } from './app.js';
import { createAccount } from './account.js';

const gate = document.querySelector('#gate'),
  shell = document.querySelector('#shell');

if (!SUPABASE_URL || !SUPABASE_KEY) showSetup();
else {
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { flowType: 'pkce' } });
  let userId, // undefined: aún no se sabe; null: sin sesión
    mounted = false,
    recovering = false;

  const signOut = async () => {
    await client.auth.signOut({ scope: 'local' });
    location.hash = '';
    location.reload();
  };

  async function enter() {
    if (mounted || recovering) return;
    if (!userId) return showLogin(client);
    const id = userId,
      retry = enter;
    try {
      const profile = await getProfile(client, id);
      if (id !== userId || mounted || recovering) return;
      if (profile?.status !== 'approved') return showWaiting(profile, { retry, signOut });
      const store = createStore(client, id);
      let account;
      await mount({ store, userId: id, accountView: () => account?.show() });
      mounted = true;
      account = createAccount({ client, profile, store, signOut });
      gate.hidden = true;
      shell.hidden = false;
      dispatchEvent(new Event('hashchange'));
    } catch (e) {
      console.error(e);
      if (e.code === 'no-access') return showWaiting(null, { retry, signOut });
      showProblem({ retry, signOut });
    }
  }

  client.auth.onAuthStateChange((event, session) => {
    const id = session?.user.id ?? null;
    if (event === 'PASSWORD_RECOVERY') {
      userId = id;
      recovering = true;
      return showNewPassword(client, () => {
        recovering = false;
        enter();
      });
    }
    if (id === userId) return;
    // Cambio de cuenta o cierre de sesión con la app abierta: se empieza de cero.
    if (mounted) return location.reload();
    userId = id;
    // supabase-js no admite otras llamadas dentro de este aviso.
    setTimeout(enter, 0);
  });
}
