// One draft per tool and browser tab. Never execute a restored request.
export function drafts(storage, scope, ids) {
  const key = id => scope + '.draft.' + id
  const active = scope + '.selected'
  return {
    selected() {
      const id = storage.getItem(active)
      return ids.includes(id) ? id : '03'
    },
    select(id) { storage.setItem(active,id) },
    read(id) { return storage.getItem(key(id)) },
    write(id,raw) { storage.setItem(key(id),raw) },
    discard(id) { storage.removeItem(key(id)) },
    clear() {
      for(const id of ids) storage.removeItem(key(id))
      storage.removeItem(active)
    }
  }
}
