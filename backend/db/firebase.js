import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import dotenv from 'dotenv'
import { initializeApp, getApps, cert, applicationDefault } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

// Cargar backend/.env sin sobrescribir variables ya definidas (ej. Vercel)
dotenv.config({ path: path.resolve(__dirname, '../.env') })

export const COLLECTIONS = {
  NEGOCIOS: 'negocios',
  RESERVAS: 'reservas',
  USUARIOS: 'usuarios'
}

export const DEFAULT_NEGOCIO_DOC_ID = 'default'

const normalizePrivateKey = (rawKey) => {
  if (!rawKey) return ''
  let key = String(rawKey).trim()
  if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) {
    key = key.slice(1, -1)
  }
  return key.replace(/\\n/g, '\n')
}

const parseServiceAccountFromEnv = () => {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON.trim()
    const parsed = JSON.parse(raw)
    if (parsed.private_key) parsed.private_key = normalizePrivateKey(parsed.private_key)
    return parsed
  }

  if (process.env.FIREBASE_SERVICE_ACCOUNT_BASE64) {
    const decoded = Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_BASE64.trim(), 'base64').toString('utf-8')
    const parsed = JSON.parse(decoded)
    if (parsed.private_key) parsed.private_key = normalizePrivateKey(parsed.private_key)
    return parsed
  }

  if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) {
    return {
      projectId: process.env.FIREBASE_PROJECT_ID.trim(),
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL.trim(),
      privateKey: normalizePrivateKey(process.env.FIREBASE_PRIVATE_KEY)
    }
  }

  const candidatePaths = [
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH,
    process.env.GOOGLE_APPLICATION_CREDENTIALS,
    path.resolve(__dirname, '../firebase-service-account.json'),
    path.resolve(__dirname, '../../firebase-service-account.json')
  ].filter(Boolean)

  for (const filePath of candidatePaths) {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'))
      if (parsed.private_key) parsed.private_key = normalizePrivateKey(parsed.private_key)
      return parsed
    }
  }

  return null
}

let firebaseApp = null
let db = null
let overrideDb = null
let firebaseConfigError = null
let firebaseMode = 'unconfigured'

export const setDbForTesting = (mockDb) => {
  overrideDb = mockDb || null
}

export const hasExplicitFirebaseCredentials = () => {
  if (process.env.FIRESTORE_EMULATOR_HOST) return true
  try {
    return parseServiceAccountFromEnv() !== null
  } catch {
    return false
  }
}

const initFirebase = () => {
  if (getApps().length > 0) {
    firebaseApp = getApps()[0]
    firebaseMode = process.env.FIRESTORE_EMULATOR_HOST ? 'emulator' : 'configured'
  } else {
    try {
      const projectId = process.env.FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT || 'reservas-de-turnos-5syf'

      if (process.env.FIRESTORE_EMULATOR_HOST) {
        firebaseApp = initializeApp({ projectId })
        firebaseMode = 'emulator'
      } else {
        const serviceAccount = parseServiceAccountFromEnv()
        if (serviceAccount) {
          firebaseApp = initializeApp({
            credential: cert(serviceAccount),
            projectId: serviceAccount.project_id || serviceAccount.projectId || projectId
          })
          firebaseMode = 'service-account'
        } else {
          firebaseApp = initializeApp({
            credential: applicationDefault(),
            projectId
          })
          firebaseMode = 'application-default'
        }
      }
    } catch (err) {
      firebaseConfigError = `Error inicializando Firebase Admin: ${err.message}`
      console.error('❌', firebaseConfigError)
      return
    }
  }

  try {
    const databaseId = process.env.FIREBASE_DATABASE_ID
    db = databaseId && databaseId !== '(default)'
      ? getFirestore(firebaseApp, databaseId)
      : getFirestore(firebaseApp)

    db.settings({ ignoreUndefinedProperties: true })
  } catch (err) {
    // db.settings() solo puede llamarse una vez por instancia; ignorar si ya estaba inicializada
    if (!String(err.message || '').includes('already been initialized')) {
      firebaseConfigError = `Error inicializando Cloud Firestore: ${err.message}`
      console.error('❌', firebaseConfigError)
    } else if (!db) {
      db = getFirestore(firebaseApp)
    }
  }
}

initFirebase()

export const getDb = () => {
  if (overrideDb) return overrideDb
  if (!db) {
    throw new Error(
      firebaseConfigError ||
      'Cloud Firestore no está configurado. Definí FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL y FIREBASE_PRIVATE_KEY (o FIREBASE_SERVICE_ACCOUNT_JSON).'
    )
  }
  return db
}

export const serializeValue = (val) => {
  if (val === null || val === undefined) return val
  if (typeof val?.toDate === 'function') {
    return val.toDate().toISOString()
  }
  if (Array.isArray(val)) {
    return val.map(serializeValue)
  }
  if (typeof val === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(val)) {
      out[k] = serializeValue(v)
    }
    return out
  }
  return val
}

export const serializeDoc = (docSnap) => {
  if (!docSnap || !docSnap.exists) return null
  return {
    id: docSnap.id,
    ...serializeValue(docSnap.data())
  }
}

/**
 * Obtiene el documento principal del negocio (`negocios/default`).
 * Si todavía no existe con ID 'default', busca el primer documento de la colección `negocios`.
 */
export const getNegocioDoc = async () => {
  const firestore = getDb()
  const defaultRef = firestore.collection(COLLECTIONS.NEGOCIOS).doc(DEFAULT_NEGOCIO_DOC_ID)
  const defaultSnap = await defaultRef.get()
  if (defaultSnap.exists) {
    return { ref: defaultRef, data: serializeDoc(defaultSnap) }
  }

  const fallbackSnap = await firestore.collection(COLLECTIONS.NEGOCIOS).limit(1).get()
  if (!fallbackSnap.empty) {
    const doc = fallbackSnap.docs[0]
    return { ref: doc.ref, data: serializeDoc(doc) }
  }

  return { ref: defaultRef, data: null }
}

export { db, firebaseApp, firebaseConfigError, firebaseMode }
