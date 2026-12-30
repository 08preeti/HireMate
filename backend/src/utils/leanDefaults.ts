/**
 * `.lean()` skips Mongoose document construction (most of the CPU and memory cost of a large list) but
 * also skips schema defaults, so older records would lose fields that API clients already receive.
 * This puts exactly those defaults back. Fields with `select: false` are never added.
 */
const cache = new WeakMap<object, Array<{ keys: string[]; value: any }>>();

function defaultsOf(schema: any) {
  let list = cache.get(schema);
  if (!list) {
    list = [];
    schema.eachPath((path: string, type: any) => {
      if (path === "_id" || type.options?.select === false) return;
      const value = type.defaultValue;
      if (value !== undefined) list!.push({ keys: path.split("."), value });
    });
    cache.set(schema, list);
  }
  return list;
}

/** Fills missing defaults in place. `omit` lists top-level fields the query projected out. */
export function withSchemaDefaults<T = any>(
  schema: any,
  docs: T[],
  omit: string[] = [],
): T[] {
  const defaults = defaultsOf(schema).filter((d) => !omit.includes(d.keys[0]));
  for (const doc of docs as any[]) {
    for (const { keys, value } of defaults) {
      let target = doc;
      for (let i = 0; i < keys.length - 1; i++) target = target[keys[i]] ??= {};
      const leaf = keys[keys.length - 1];
      if (target[leaf] === undefined)
        target[leaf] = typeof value === "function" ? value.call(doc) : value;
    }
  }
  return docs;
}
