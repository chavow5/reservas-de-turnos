import crypto from 'crypto'

const clone = (val) => (val === undefined ? undefined : JSON.parse(JSON.stringify(val)))

const compareValues = (a, b) => {
  if (a === b) return 0
  if (a === undefined || a === null) return -1
  if (b === undefined || b === null) return 1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return String(a).localeCompare(String(b))
}

const matchesFilter = (docData, { field, op, value }) => {
  const actual = docData[field]
  switch (op) {
    case '==':
      return actual === value
    case '!=':
      return actual !== value
    case '>=':
      return actual !== undefined && actual !== null && compareValues(actual, value) >= 0
    case '<=':
      return actual !== undefined && actual !== null && compareValues(actual, value) <= 0
    case '>':
      return actual !== undefined && actual !== null && compareValues(actual, value) > 0
    case '<':
      return actual !== undefined && actual !== null && compareValues(actual, value) < 0
    default:
      throw new Error(`Operador no soportado en mockFirestore: ${op}`)
  }
}

export const createMockFirestore = () => {
  const collections = new Map()

  const getStore = (name) => {
    if (!collections.has(name)) {
      collections.set(name, new Map())
    }
    return collections.get(name)
  }

  const makeDocRef = (colName, id) => {
    const docId = id || crypto.randomUUID()
    const ref = {
      id: docId,
      path: `${colName}/${docId}`,
      async get() {
        const store = getStore(colName)
        const exists = store.has(docId)
        const raw = exists ? clone(store.get(docId)) : undefined
        return {
          id: docId,
          ref,
          exists,
          data: () => (exists ? clone(raw) : undefined)
        }
      },
      async set(data, options = {}) {
        const store = getStore(colName)
        if (options.merge && store.has(docId)) {
          store.set(docId, { ...store.get(docId), ...clone(data) })
        } else {
          store.set(docId, clone(data))
        }
      },
      async update(data) {
        const store = getStore(colName)
        if (!store.has(docId)) {
          throw new Error(`NOT_FOUND: No document to update: ${colName}/${docId}`)
        }
        store.set(docId, { ...store.get(docId), ...clone(data) })
      },
      async delete() {
        getStore(colName).delete(docId)
      }
    }
    return ref
  }

  const makeQuery = (colName, filters = [], orderBys = [], limitCount = null) => ({
    where(field, op, value) {
      return makeQuery(colName, [...filters, { field, op, value }], orderBys, limitCount)
    },
    orderBy(field, direction = 'asc') {
      return makeQuery(colName, filters, [...orderBys, { field, direction }], limitCount)
    },
    limit(n) {
      return makeQuery(colName, filters, orderBys, n)
    },
    async get() {
      const store = getStore(colName)
      let entries = Array.from(store.entries()).map(([id, data]) => ({ id, data: clone(data) }))

      for (const f of filters) {
        entries = entries.filter(e => matchesFilter(e.data, f))
      }

      if (orderBys.length > 0) {
        entries.sort((a, b) => {
          for (const { field, direction } of orderBys) {
            const cmp = compareValues(a.data[field], b.data[field])
            if (cmp !== 0) return direction === 'desc' ? -cmp : cmp
          }
          return 0
        })
      }

      if (limitCount !== null) {
        entries = entries.slice(0, limitCount)
      }

      const docs = entries.map(({ id, data }) => {
        const ref = makeDocRef(colName, id)
        return {
          id,
          ref,
          exists: true,
          data: () => clone(data)
        }
      })

      return {
        empty: docs.length === 0,
        size: docs.length,
        docs
      }
    }
  })

  return {
    collection(colName) {
      const baseQuery = makeQuery(colName)
      return {
        ...baseQuery,
        doc(id) {
          return makeDocRef(colName, id)
        },
        async add(data) {
          const ref = makeDocRef(colName)
          await ref.set(data)
          return ref
        }
      }
    },
    batch() {
      const ops = []
      return {
        set(ref, data, options) {
          ops.push(() => ref.set(data, options))
        },
        update(ref, data) {
          ops.push(() => ref.update(data))
        },
        delete(ref) {
          ops.push(() => ref.delete())
        },
        async commit() {
          for (const op of ops) {
            await op()
          }
        }
      }
    },
    async runTransaction(updateFn) {
      const pendingOps = []
      const tx = {
        async get(target) {
          return target.get()
        },
        set(ref, data, options) {
          pendingOps.push(() => ref.set(data, options))
        },
        update(ref, data) {
          pendingOps.push(() => ref.update(data))
        },
        delete(ref) {
          pendingOps.push(() => ref.delete())
        }
      }
      const result = await updateFn(tx)
      for (const op of pendingOps) {
        await op()
      }
      return result
    }
  }
}
