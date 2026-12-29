// Acceso a los datos del usuario en Supabase. Los permisos los aplica la base de datos (RLS).
export class StoreError extends Error {
  constructor(code, cause) {
    super(code, { cause });
    this.code = code;
  }
}

const PAGE = 500;

const TABLES = {
  blocks: {
    key: 'id',
    toRow: (d) => ({ name: d.name, goal: d.goal || '', sort_order: d.order || 0, weeks: d.weeks }),
    toDoc: (r) => ({ name: r.name, goal: r.goal, order: r.sort_order, weeks: r.weeks }),
  },
  sessions: {
    key: 'day_id',
    toRow: (d) => ({
      status: d.status,
      trained_on: d.date,
      block_name: d.at?.block || '',
      week_number: d.at?.week ?? null,
      day_name: d.at?.day || '',
      ankle: d.ankle ?? null,
      body_weight: d.bw ?? null,
      notes: d.notes || '',
      exercises: d.ex || [],
      saved_at: new Date(d.savedAt || Date.now()).toISOString(),
    }),
    toDoc: (r) => ({
      status: r.status,
      at: { block: r.block_name, week: r.week_number, day: r.day_name },
      date: r.trained_on,
      ankle: r.ankle,
      bw: r.body_weight === null ? null : Number(r.body_weight),
      notes: r.notes,
      ex: r.exercises,
      savedAt: Date.parse(r.saved_at),
    }),
  },
};

export async function getProfile(client, userId) {
  const { data, error } = await client.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (error) throw new StoreError('unavailable', error);
  return data;
}

export function createStore(client, userId) {
  const versions = { blocks: new Map(), sessions: new Map() };

  async function readAll(kind) {
    const t = TABLES[kind],
      docs = {},
      seen = new Map();
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await client
        .from(kind)
        .select('*')
        .eq('user_id', userId)
        .order(t.key)
        .range(from, from + PAGE - 1);
      if (error) throw new StoreError('unavailable', error);
      for (const r of data) {
        docs[r[t.key]] = t.toDoc(r);
        seen.set(r[t.key], r.version);
      }
      if (data.length < PAGE) return { docs, seen };
    }
  }

  return {
    async load() {
      const [b, s] = await Promise.all([readAll('blocks'), readAll('sessions')]);
      // Sin acceso, la base de datos responde vacío: se comprueba para no confundirlo con un plan borrado.
      const p = await getProfile(client, userId);
      if (p?.status !== 'approved') throw new StoreError('no-access');
      versions.blocks = b.seen;
      versions.sessions = s.seen;
      return { blocks: b.docs, sessions: s.docs };
    },

    // Solo escribe si nadie ha cambiado el documento desde que se leyó.
    async save(kind, id, doc) {
      const t = TABLES[kind],
        known = versions[kind].get(id),
        row = t.toRow(doc);
      const q =
        known === undefined
          ? client.from(kind).insert({ ...row, [t.key]: id, user_id: userId })
          : client.from(kind).update(row).eq('user_id', userId).eq(t.key, id).eq('version', known);
      const { data, error } = await q.select('version');
      if (error) throw new StoreError(error.code === '23505' ? 'conflict' : 'unavailable', error);
      if (!data.length) throw new StoreError('conflict');
      versions[kind].set(id, data[0].version);
    },

    async remove(kind, id) {
      const t = TABLES[kind],
        known = versions[kind].get(id);
      if (known === undefined) return;
      const { data, error } = await client
        .from(kind)
        .delete()
        .eq('user_id', userId)
        .eq(t.key, id)
        .eq('version', known)
        .select('version');
      if (error) throw new StoreError('unavailable', error);
      if (!data.length) throw new StoreError('conflict');
      versions[kind].delete(id);
    },
  };
}
