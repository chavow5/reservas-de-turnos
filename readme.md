# ⚽ Sistema de Reservas de Turnos para Canchas y Complejos Deportivos

Sistema moderno, optimizado y listo para producción para gestión y cobro de turnos de canchas de fútbol y deportes, con base de datos en **Firebase Cloud Firestore** y cobros con **Mercado Pago**.

## 🚀 Puesta en Marcha Rápida (Local)

### 1. Backend
```bash
cd backend
npm install
# Copiar variables de entorno y completar credenciales de Firebase Service Account
cp .env.example .env
# Inicializar colecciones y usuario administrador por defecto en Firestore
npm run seed
# Iniciar servidor
npm start
```

### 2. Frontend
```bash
cd frontend
npm install
# Copiar variables de entorno
cp .env.example .env
# Iniciar cliente
npm run dev
```

### 3. Tests
```bash
cd backend
npm test
```

### 4. Desplegar reglas e índices de Firestore
```bash
npx -y firebase-tools@latest deploy --only firestore
```

---

## 📦 Puesta en Producción y Replicación para Clientes
Consulta la guía completa paso a paso en [DEPLOY_GUIDE.md](./DEPLOY_GUIDE.md).
