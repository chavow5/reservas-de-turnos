import 'dotenv/config'
import { getDb, COLLECTIONS, DEFAULT_NEGOCIO_DOC_ID } from '../db/firebase.js'

const DEFAULT_CANCHAS = [
  { id: '1', nombre: 'Cancha 1', activa: true },
  { id: '2', nombre: 'Cancha 2', activa: true }
]

const DEFAULT_HORARIOS = [
  '15:00', '16:00', '17:00', '18:00', '19:00', '20:00',
  '21:00', '22:00', '23:00', '00:00', '01:00'
]

export const seedFirestore = async ({
  nombreNegocio = process.env.SEED_NEGOCIO_NOMBRE || 'Mi Complejo Deportivo',
  telefono = process.env.SEED_NEGOCIO_TELEFONO || '3804201334',
  direccion = process.env.SEED_NEGOCIO_DIRECCION || 'Av. San Martín 1234',
  montoSena = Number(process.env.SEED_MONTO_SENA) || 100,
  precioTotal = Number(process.env.SEED_PRECIO_TOTAL) || 100,
  adminEmail = process.env.SEED_ADMIN_EMAIL || 'admin@reservas.com',
  adminPassword = process.env.ADMIN_PASSWORD || 'admin123',
  adminNombre = process.env.SEED_ADMIN_NOMBRE || 'Administrador Principal'
} = {}) => {
  const db = getDb()
  const nowIso = new Date().toISOString()

  // 1. Documento inicial de negocio (idempotente)
  const negocioRef = db.collection(COLLECTIONS.NEGOCIOS).doc(DEFAULT_NEGOCIO_DOC_ID)
  const negocioSnap = await negocioRef.get()
  let negocioCreado = false

  if (!negocioSnap.exists) {
    const existingAny = await db.collection(COLLECTIONS.NEGOCIOS).limit(1).get()
    if (existingAny.empty) {
      await negocioRef.set({
        nombre: nombreNegocio,
        telefono,
        direccion,
        plan: 'pro',
        activo: true,
        monto_sena: montoSena,
        precio_total: precioTotal,
        mp_access_token: process.env.MP_ACCESS_TOKEN || '',
        canchas: DEFAULT_CANCHAS,
        horarios: DEFAULT_HORARIOS,
        created_at: nowIso,
        updated_at: nowIso
      })
      negocioCreado = true
    }
  }

  // 2. Usuario administrador por defecto (idempotente por email)
  const normalizedEmail = String(adminEmail).trim().toLowerCase()
  const existingAdminSnap = await db
    .collection(COLLECTIONS.USUARIOS)
    .where('email', '==', normalizedEmail)
    .limit(1)
    .get()

  let adminCreado = false
  if (existingAdminSnap.empty) {
    await db.collection(COLLECTIONS.USUARIOS).add({
      email: normalizedEmail,
      password: adminPassword,
      nombre: adminNombre,
      rol: 'admin',
      activo: true,
      created_at: nowIso
    })
    adminCreado = true
  }

  return { negocioCreado, adminCreado }
}

// Ejecutar cuando se corre directamente: `node backend/scripts/seed.js`
const isDirectExecution = process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('/scripts/seed.js')
if (isDirectExecution) {
  seedFirestore()
    .then(({ negocioCreado, adminCreado }) => {
      console.log('✅ Seed de Cloud Firestore completado:', { negocioCreado, adminCreado })
      process.exit(0)
    })
    .catch((err) => {
      console.error('❌ Error ejecutando seed de Cloud Firestore:', err.message)
      process.exit(1)
    })
}
