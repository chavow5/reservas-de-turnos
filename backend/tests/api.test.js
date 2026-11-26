import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import jwt from 'jsonwebtoken'

import { hasExplicitFirebaseCredentials, setDbForTesting, getDb, COLLECTIONS } from '../db/firebase.js'
import { createMockFirestore } from './mockFirestore.js'
import { seedFirestore } from '../scripts/seed.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const EXTRAS_PATH = path.resolve(__dirname, '../data/business_extras.json')
const originalExtrasContent = fs.existsSync(EXTRAS_PATH) ? fs.readFileSync(EXTRAS_PATH, 'utf-8') : null

const useMock = process.env.USE_IN_MEMORY_FIRESTORE === 'true' || !hasExplicitFirebaseCredentials()
if (useMock) {
  console.log('ℹ️ Ejecutando tests contra Firestore en memoria (no se detectaron credenciales de Service Account o emulador).')
  setDbForTesting(createMockFirestore())
  await seedFirestore()
} else {
  console.log('🔥 Ejecutando tests contra Cloud Firestore real / emulador.')
}

process.env.PORT = '3009'
const { server, invalidateConfigCache } = await import('../server.js')

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-cambiar-en-produccion'
const API_URL = 'http://localhost:3009'

const createToken = (payload) => jwt.sign(payload, JWT_SECRET, { expiresIn: '1h' })

const tokenAdmin = createToken({
  usuario_id: 'admin-1',
  rol: 'admin',
  nombre: 'Admin Principal',
  email: 'admin@test.com'
})

const tokenColaborador = createToken({
  usuario_id: 'colab-1',
  rol: 'colaborador',
  nombre: 'Colaborador Test',
  email: 'colab@test.com'
})

test('1. GET /health/db responde con status activo y tiempoMs', async () => {
  const res = await fetch(`${API_URL}/health/db`)
  const data = await res.json()

  assert.equal(res.status, 200, 'Debe devolver código 200 con Firestore disponible')
  assert.equal(data.activa, true, 'data.activa debe ser true')
  assert.equal(data.provider, 'firebase-firestore')
  assert.equal(typeof data.tiempoMs, 'number', 'data.tiempoMs debe ser número')
  assert.ok(data.tiempoMs >= 0, 'tiempoMs debe ser positivo')
})

test('2. GET /health responde con status ok', async () => {
  const res = await fetch(`${API_URL}/health`)
  assert.equal(res.status, 200)
  const data = await res.json()
  assert.equal(data.status, 'ok')
})

test('3. GET /api/config devuelve la configuración del negocio sin exponer mp_access_token', async () => {
  invalidateConfigCache()
  const res = await fetch(`${API_URL}/api/config`)
  assert.equal(res.status, 200)

  const data = await res.json()
  assert.ok(data.nombre, 'Debe tener nombre de negocio')
  assert.ok(Array.isArray(data.canchas), 'Debe tener arreglo de canchas')
  assert.ok(Array.isArray(data.horarios), 'Debe tener arreglo de horarios')
  assert.ok(data.canchas.length > 0, 'Debe tener al menos una cancha')
  assert.equal(data.mp_access_token, undefined, 'No debe exponer el access token de Mercado Pago públicamente')
})

test('4. GET /api/turnos-ocupados devuelve turnos', async () => {
  const res = await fetch(`${API_URL}/api/turnos-ocupados`)
  assert.equal(res.status, 200)

  const data = await res.json()
  assert.ok(Array.isArray(data), 'Debe ser un array')
})

test('5. Rutas protegidas rechazan requests sin token (401)', async () => {
  const resReservas = await fetch(`${API_URL}/admin/reservas`)
  assert.equal(resReservas.status, 401)

  const resCanchas = await fetch(`${API_URL}/admin/canchas`)
  assert.equal(resCanchas.status, 401)

  const resConfig = await fetch(`${API_URL}/admin/config`)
  assert.equal(resConfig.status, 401)

  const resColaboradores = await fetch(`${API_URL}/admin/colaboradores`)
  assert.equal(resColaboradores.status, 401)
})

test('6. Rutas protegidas rechazan tokens inválidos (401)', async () => {
  const res = await fetch(`${API_URL}/admin/reservas`, {
    headers: { Authorization: 'Bearer token-invalido-o-expirado' }
  })
  assert.equal(res.status, 401)
})

test('7. POST /admin/login autentica correctamente con contraseña', async () => {
  const password = process.env.ADMIN_PASSWORD || 'admin123'
  const res = await fetch(`${API_URL}/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@reservas.com', password })
  })

  assert.equal(res.status, 200)
  const data = await res.json()
  assert.ok(data.token, 'Debe devolver un JWT')
  assert.equal(data.user.rol, 'admin')
})

test('8. Admin accede a /admin/reservas, /admin/canchas y /admin/config', async () => {
  const resReservas = await fetch(`${API_URL}/admin/reservas`, {
    headers: { Authorization: `Bearer ${tokenAdmin}` }
  })
  assert.equal(resReservas.status, 200)

  const resCanchas = await fetch(`${API_URL}/admin/canchas`, {
    headers: { Authorization: `Bearer ${tokenAdmin}` }
  })
  assert.equal(resCanchas.status, 200)

  const resConfig = await fetch(`${API_URL}/admin/config`, {
    headers: { Authorization: `Bearer ${tokenAdmin}` }
  })
  assert.equal(resConfig.status, 200)
})

test('9. Colaborador accede a reservas y canchas, pero tiene acceso denegado (403) a config y colaboradores', async () => {
  const resReservas = await fetch(`${API_URL}/admin/reservas`, {
    headers: { Authorization: `Bearer ${tokenColaborador}` }
  })
  assert.equal(resReservas.status, 200)

  const resCanchas = await fetch(`${API_URL}/admin/canchas`, {
    headers: { Authorization: `Bearer ${tokenColaborador}` }
  })
  assert.equal(resCanchas.status, 200)

  const resConfig = await fetch(`${API_URL}/admin/config`, {
    headers: { Authorization: `Bearer ${tokenColaborador}` }
  })
  assert.equal(resConfig.status, 403)

  const resColaboradores = await fetch(`${API_URL}/admin/colaboradores`, {
    headers: { Authorization: `Bearer ${tokenColaborador}` }
  })
  assert.equal(resColaboradores.status, 403)
})

test('10. Rutas con prefijo /api/admin (Vercel Serverless routing) responden correctamente', async () => {
  const password = process.env.ADMIN_PASSWORD || 'admin123'
  const resLogin = await fetch(`${API_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@reservas.com', password })
  })
  assert.equal(resLogin.status, 200)
  const loginData = await resLogin.json()
  assert.ok(loginData.token)

  const resReservas = await fetch(`${API_URL}/api/admin/reservas`, {
    headers: { Authorization: `Bearer ${loginData.token}` }
  })
  assert.equal(resReservas.status, 200)

  const resCanchas = await fetch(`${API_URL}/api/admin/canchas`, {
    headers: { Authorization: `Bearer ${loginData.token}` }
  })
  assert.equal(resCanchas.status, 200)
})

test('11. GET /api/health y /api/health/db funcionan con prefijo /api', async () => {
  const resHealth = await fetch(`${API_URL}/api/health`)
  assert.equal(resHealth.status, 200)

  const resDb = await fetch(`${API_URL}/api/health/db`)
  assert.equal(resDb.status, 200)
})

test('12. /api/confirmar-pago es idempotente y detecta colisiones de doble reserva simultánea (409)', async () => {
  const firstPid = 'payment_orig_' + Date.now()
  const conflictPid = 'payment_conflict_' + Date.now()
  const slotFecha = '2026-12-28'
  const slotHora = '21:00'
  const slotCancha = '2'

  // 1. Primera confirmación exitosa
  const resFirst = await fetch(`${API_URL}/api/confirmar-pago`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      payment_id: firstPid,
      status: 'approved',
      nombre: 'Jugador 1 Original',
      telefono: '3804111222',
      fecha: slotFecha,
      hora: slotHora,
      cancha: slotCancha
    })
  })
  assert.equal(resFirst.status, 200)
  const firstData = await resFirst.json()
  assert.equal(firstData.ok, true)
  const firstId = firstData.reserva.id

  // 2. Reintento con el mismo payment_id -> idempotente
  const resIdempotent = await fetch(`${API_URL}/api/confirmar-pago`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      payment_id: firstPid,
      status: 'approved',
      nombre: 'Jugador 1 Original',
      fecha: slotFecha,
      hora: slotHora,
      cancha: slotCancha
    })
  })
  assert.equal(resIdempotent.status, 200)
  const idempData = await resIdempotent.json()
  assert.equal(idempData.ya_registrada, true)

  // 3. Segundo jugador con distinto payment_id en el mismo slot -> conflicto 409
  const resConflict = await fetch(`${API_URL}/api/confirmar-pago`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      payment_id: conflictPid,
      status: 'approved',
      nombre: 'Jugador 2 Colisión',
      fecha: slotFecha,
      hora: slotHora,
      cancha: slotCancha
    })
  })

  assert.equal(resConflict.status, 409, 'Debe devolver código 409 de conflicto')
  const data = await resConflict.json()
  assert.equal(data.ok, false)
  assert.equal(data.conflicto, true)
  assert.equal(data.error, 'TURNO_DUPLICADO')

  // Limpiar documentos de prueba en Firestore
  const db = getDb()
  if (firstId) {
    await db.collection(COLLECTIONS.RESERVAS).doc(firstId).delete()
  }
  const conflictSnap = await db
    .collection(COLLECTIONS.RESERVAS)
    .where('payment_id', '==', `conflict_${conflictPid}`)
    .get()
  for (const docSnap of conflictSnap.docs) {
    await docSnap.ref.delete()
  }
})

test('13. Crear, editar, listar y eliminar reserva con número de teléfono de contacto', async () => {
  const testFecha = '2026-12-31'
  const testHora = '23:00'
  const testCancha = '1'

  const resCreate = await fetch(`${API_URL}/api/admin/reservas`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenAdmin}`
    },
    body: JSON.stringify({
      nombre: 'Jugador Test Tel',
      telefono: '3804556677',
      fecha: testFecha,
      hora: testHora,
      cancha: testCancha,
      estado_pago: 'señado',
      monto_pagado: 100
    })
  })

  assert.equal(resCreate.status, 200)
  const createdData = await resCreate.json()
  assert.equal(createdData.ok, true)
  assert.equal(createdData.reserva.nombre, 'Jugador Test Tel')
  assert.equal(createdData.reserva.telefono, '3804556677')

  const reservaId = createdData.reserva.id

  // Verificar edición de estado_pago y teléfono
  const resEdit = await fetch(`${API_URL}/api/admin/reservas/${reservaId}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenAdmin}`
    },
    body: JSON.stringify({
      nombre: 'Jugador Editado',
      telefono: '3804998877',
      fecha: testFecha,
      hora: testHora,
      cancha: testCancha,
      estado_pago: 'pagado',
      monto_pagado: 25000
    })
  })
  assert.equal(resEdit.status, 200)

  // Verificar que al listar aparece actualizado
  const resList = await fetch(`${API_URL}/api/admin/reservas`, {
    headers: { Authorization: `Bearer ${tokenAdmin}` }
  })
  const listData = await resList.json()
  const encontrada = listData.find(r => r.id === reservaId)
  assert.ok(encontrada, 'Debe encontrarse la reserva creada')
  assert.equal(encontrada.nombre, 'Jugador Editado')
  assert.equal(encontrada.telefono, '3804998877')
  assert.equal(encontrada.estado_pago, 'pagado')

  // Verificar filtrado por rango de fechas en /api/turnos-ocupados
  const resOcupados = await fetch(`${API_URL}/api/turnos-ocupados?desde=2026-12-30&hasta=2026-12-31`)
  assert.equal(resOcupados.status, 200)
  const ocupados = await resOcupados.json()
  assert.ok(
    ocupados.some(o => o.fecha === testFecha && o.hora === testHora && o.cancha === testCancha),
    'Debe figurar como ocupado en el rango de fechas'
  )

  // Limpiar reserva de prueba
  if (reservaId) {
    const resDel = await fetch(`${API_URL}/api/admin/reservas/${reservaId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${tokenAdmin}` }
    })
    assert.equal(resDel.status, 200)
  }
})

test('14. CRUD de colaboradores (crear, evitar duplicados, login y eliminar)', async () => {
  const email = `colab_${Date.now()}@test.com`

  const resCreate = await fetch(`${API_URL}/api/admin/colaboradores`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenAdmin}`
    },
    body: JSON.stringify({
      nombre: 'Nuevo Colaborador',
      email,
      password: 'secret-colab-password'
    })
  })
  assert.equal(resCreate.status, 200)
  const createData = await resCreate.json()
  assert.equal(createData.ok, true)
  assert.equal(createData.usuario.password, undefined, 'No debe devolver la contraseña en la respuesta')
  const colabId = createData.usuario.id

  // Intento duplicado -> 400
  const resDup = await fetch(`${API_URL}/api/admin/colaboradores`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenAdmin}`
    },
    body: JSON.stringify({
      nombre: 'Duplicado',
      email: email.toUpperCase(),
      password: 'otro'
    })
  })
  assert.equal(resDup.status, 400)

  // Login del colaborador creado
  const resLogin = await fetch(`${API_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'secret-colab-password' })
  })
  assert.equal(resLogin.status, 200)
  const loginData = await resLogin.json()
  assert.equal(loginData.user.rol, 'colaborador')

  // Eliminar colaborador
  const resDel = await fetch(`${API_URL}/api/admin/colaboradores/${colabId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenAdmin}` }
  })
  assert.equal(resDel.status, 200)
})

test('15. Gestión de canchas y configuración en Firestore', async () => {
  const resAdd = await fetch(`${API_URL}/api/admin/canchas`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenAdmin}`
    },
    body: JSON.stringify({ nombre: 'Cancha Test Firestore', precio: 32000 })
  })
  assert.equal(resAdd.status, 200)
  const addData = await resAdd.json()
  assert.equal(addData.ok, true)
  const canchaId = addData.cancha.id

  // Pausar cancha
  const resToggle = await fetch(`${API_URL}/api/admin/canchas/${canchaId}/disponibilidad`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${tokenAdmin}`
    },
    body: JSON.stringify({ activa: false })
  })
  assert.equal(resToggle.status, 200)
  const toggleData = await resToggle.json()
  const pausada = toggleData.canchas.find(c => c.id === canchaId)
  assert.equal(pausada.activa, false)

  // Eliminar cancha de prueba
  const resDel = await fetch(`${API_URL}/api/admin/canchas/${canchaId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${tokenAdmin}` }
  })
  assert.equal(resDel.status, 200)
})

test.after(() => {
  if (originalExtrasContent !== null) {
    fs.writeFileSync(EXTRAS_PATH, originalExtrasContent, 'utf-8')
  }
  if (server && server.close) {
    server.close()
  }
})
