// Cuenta: copias de seguridad, cierre de sesión y, para quien administra, aprobación de accesos.
import { esc, makeBackup, nice, readBackup } from './logic.js';
import { all, currentData, refresh, status, toast } from './app.js';

const LABEL = { pending: 'Pendiente', approved: 'Con acceso', blocked: 'Sin acceso' };
const ORDER = { pending: 0, approved: 1, blocked: 2 };

export function createAccount({ client, profile, store, signOut }) {
  const el = document.querySelector('#account'),
    badge = document.querySelector('#badge'),
    admin = profile.role === 'admin';
  let users = null,
    failed = false;

  el.innerHTML = `<section><h2>Cuenta</h2><p>${esc(profile.name || profile.email)}${profile.name ? `<br><span class="soft">${esc(profile.email)}</span>` : ''}</p><button class="btn" id="signOut">Cerrar sesión</button></section>
  ${admin ? '<section><h2>Accesos</h2><p class="soft">Las cuentas nuevas no pueden usar la app hasta que las apruebes. Al quitar un acceso se conservan sus datos.</p><ul id="users"></ul></section>' : ''}
  <section><h2>Copia de tus datos</h2><p class="soft">Descarga tu plan y tus sesiones en un archivo, o carga una copia anterior. Al importar solo se añade lo que no tengas ya.</p>
  <div class="acts"><button class="btn" id="export">Descargar copia</button><button class="btn" id="import">Importar copia</button><input type="file" id="file" accept="application/json,.json" aria-label="Archivo de copia" hidden></div></section>`;

  function drawUsers() {
    if (!admin) return;
    const n = (users || []).filter((u) => u.status === 'pending').length;
    badge.hidden = !n;
    badge.textContent = n;
    badge.setAttribute('aria-label', `, ${n} ${n === 1 ? 'solicitud pendiente' : 'solicitudes pendientes'}`);
    const ul = el.querySelector('#users');
    if (!users) {
      ul.innerHTML = `<li>${failed ? 'No se han podido cargar las cuentas.' : 'Cargando…'}</li>`;
      return;
    }
    ul.innerHTML = [...users]
      .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.email.localeCompare(b.email))
      .map(
        (u) =>
          `<li><div><b>${esc(u.name || 'Sin nombre')}</b><br>${esc(u.email)}<br><span class="soft">${LABEL[u.status]}${u.role === 'admin' ? ', administra' : ''}, alta el ${esc(nice(u.created_at.slice(0, 10)))}</span></div>${
            u.id === profile.id
              ? ''
              : `<div class="acts">${u.status !== 'approved' ? `<button class="btn main" data-user="${esc(u.id)}" data-set="approved">${u.status === 'pending' ? 'Aprobar' : 'Dar acceso'}</button>` : ''}${u.status !== 'blocked' ? `<button class="btn" data-user="${esc(u.id)}" data-set="blocked">${u.status === 'pending' ? 'Rechazar' : 'Quitar acceso'}</button>` : ''}</div>`
          }</li>`,
      )
      .join('');
  }

  async function loadUsers() {
    if (!admin) return;
    const { data, error } = await client.from('profiles').select('*').order('created_at');
    failed = !!error;
    if (!error) users = data;
    drawUsers();
  }

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.set) {
      b.disabled = true;
      const { error } = await client.rpc('set_access', { target: b.dataset.user, new_status: b.dataset.set });
      if (error) {
        b.disabled = false;
        return toast('No se ha podido cambiar el acceso.');
      }
      toast(b.dataset.set === 'approved' ? 'Acceso aprobado' : 'Acceso retirado');
      await loadUsers();
    } else if (b.id === 'signOut') signOut();
    else if (b.id === 'import') el.querySelector('#file').click();
    else if (b.id === 'export') {
      const d = currentData(),
        a = document.createElement('a');
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(makeBackup(d.blocks, d.sessions), null, 1)], { type: 'application/json' }),
      );
      a.download = `rumbo-al-7a-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    }
  });

  el.querySelector('#file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const btn = el.querySelector('#import');
    btn.disabled = true;
    let added = 0;
    try {
      if (f.size > 20e6) throw new Error('El archivo es demasiado grande.');
      const copy = readBackup(await f.text());
      await refresh(true);
      const have = currentData();
      for (const kind of ['blocks', 'sessions'])
        for (const [id, doc] of Object.entries(copy[kind]))
          if (!have[kind][id]) {
            await store.save(kind, id, doc);
            added++;
          }
      status('');
      await refresh(true);
      all();
      toast(
        added
          ? `${added} ${added === 1 ? 'elemento importado' : 'elementos importados'}`
          : 'No había nada nuevo que importar',
      );
    } catch (x) {
      status(
        x.code
          ? `La importación se ha interrumpido tras ${added} elementos. Vuelve a importar el archivo para completarla.`
          : x.message,
      );
    }
    btn.disabled = false;
  });

  drawUsers();
  loadUsers();
  return { show: loadUsers };
}
