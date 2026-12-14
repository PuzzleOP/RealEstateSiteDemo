// One property in several designs. The rooms and walls stay where they are; a design changes
// what they are finished in and some of what stands in them, and can be switched while
// you are standing in the room.
//
// A design is { id, label, about, finishes?, things? }.
//   finishes: { name: { like?, color?, roughness?, metalness? } } changes a material of the
//     interior's own list. `like` gives it the look of another material in that list (its
//     photograph and colour); `color` is a hex number, or [r, g, b] to tint a photograph
//     darker or brighter than white.
//   things: { key: { ...options } } changes the options a keyed piece is built with (see
//     pieces() below): another model, another colour of the same sofa, other bed linen.
// The first design is the interior as it was built, so it needs neither.

const COPIED = ['map', 'normalMap', 'roughnessMap', 'aoMap', 'roughness', 'metalness'];

export function designer(mat, designs = null) {
  const all = designs?.length ? designs : [{ id: 'base', label: 'As shown' }];
  const first = new Map();
  for (const [name, m] of Object.entries(mat)) {
    if (!m?.isMaterial || !m.color) continue;
    const look = { color: m.color.clone(), normalScale: m.normalScale?.clone() };
    for (const key of COPIED) if (key in m) look[key] = m[key];
    first.set(name, look);
  }
  const put = (m, look) => {
    m.color.copy(look.color);
    for (const key of COPIED) if (key in look && key in m) m[key] = look[key];
    if (look.normalScale && m.normalScale) m.normalScale.copy(look.normalScale);
  };

  const shown = []; // [object, ids of the designs it belongs to]
  let current = all[0].id;

  const api = {
    list: all.map(({ id, label, about }) => ({ id, label, about: about || '' })),
    get current() { return current; },

    /** Shows `object` only in the designs named. */
    only(object, ids) {
      shown.push([object, [].concat(ids)]);
      object.visible = shown.at(-1)[1].includes(current);
      return object;
    },

    /**
     * Builds a piece once for every different set of options the designs give it under
     * `key`, and shows each only in its own designs. `build(options)` returns the object.
     */
    pieces(key, base, build) {
      const made = new Map();
      for (const design of all) {
        const change = (key && design.things?.[key]) || null;
        const sig = change ? JSON.stringify(change) : '';
        if (!made.has(sig)) made.set(sig, { object: build(change ? { ...base, ...change } : base), ids: [] });
        made.get(sig).ids.push(design.id);
      }
      if (made.size > 1) for (const { object, ids } of made.values()) if (object) api.only(object, ids);
    },

    apply(id) {
      const design = all.find((d) => d.id === id) || all[0];
      current = design.id;
      for (const [name, look] of first) put(mat[name], look);
      for (const [name, change] of Object.entries(design.finishes || {})) {
        const m = mat[name];
        if (!m || !first.has(name)) continue;
        if (change.like && first.has(change.like)) put(m, first.get(change.like));
        if (Array.isArray(change.color)) m.color.setRGB(...change.color);
        else if (change.color !== undefined) m.color.set(change.color);
        if (change.roughness !== undefined) m.roughness = change.roughness;
        if (change.metalness !== undefined) m.metalness = change.metalness;
      }
      for (const name of first.keys()) mat[name].needsUpdate = true;
      for (const [object, ids] of shown) object.visible = ids.includes(current);
      return current;
    },
  };
  return api;
}
