# 🚀 Guía de Producción y Replicación (100% Vercel + Firebase Cloud Firestore)

Esta guía detalla cómo poner este proyecto en producción y la **receta rápida de 3 minutos** para clonarlo y venderlo a cualquier negocio o complejo deportivo, **sin servidores que se duermen ni pausas por inactividad**.

---

## 🏗️ Arquitectura de Producción (Vercel + Firebase)

- **Todo el Sistema en [Vercel](https://vercel.com/):**
  - **Frontend:** React + Vite servido a través del CDN global de Vercel con SSL automático.
  - **Backend Serverless:** Express montado como función Serverless en `/api/*` (sin necesidad de Render, sin costos fijos, con recepción inmediata de Webhooks de Mercado Pago).
  - **Sin problemas de CORS:** Tanto el frontend como las APIs se ejecutan en el mismo dominio (mismo origen).
- **Base de Datos:** [Firebase Cloud Firestore](https://firebase.google.com/) (edición Standard en plan Spark gratuito sin tarjeta, sin pausas por inactividad).
  - Colecciones: `negocios`, `reservas`, `usuarios`.
  - Acceso exclusivo desde el backend mediante `firebase-admin` (reglas `firestore.rules` cerradas para acceso cliente directo).
- **Pasarela de Cobros:** [Mercado Pago](https://www.mercadopago.com.ar/developers/) (Cobro de señas con acreditación directa e instantánea a la cuenta del dueño del negocio).

---

## ⚡ Paso a Paso: Desplegar el Proyecto en Producción

### 1. Base de Datos en Firebase (Cloud Firestore)
1. Ingresá a [Firebase Console](https://console.firebase.google.com/) y creá un nuevo proyecto (o usá `reservas-de-turnos-5syf` ya provisionado).
2. Desplegá la base de datos, reglas de seguridad e índices con la CLI:
   ```bash
   npx -y firebase-tools@latest use <TU_PROJECT_ID>
   npx -y firebase-tools@latest deploy --only firestore
   ```
3. Generá las credenciales del backend (Service Account):
   - En Firebase Console, andá a **Configuración del proyecto (⚙️) > Cuentas de servicio**.
   - Hacé clic en **Generar nueva clave privada** y descargá el archivo `.json`.
   - Para desarrollo local, podés guardarlo como `backend/firebase-service-account.json` (está ignorado en `.gitignore`) o copiar sus campos en `backend/.env`:
     - `FIREBASE_PROJECT_ID` (`project_id`)
     - `FIREBASE_CLIENT_EMAIL` (`client_email`)
     - `FIREBASE_PRIVATE_KEY` (`private_key`)
4. Cargá los datos semilla iniciales (`negocios/default` y usuario admin `admin@reservas.com`):
   ```bash
   npm run seed
   ```

---

### 2. Despliegue en Vercel (Frontend + Backend juntos)
1. Subí tu repositorio a GitHub.
2. Ingresá a tu cuenta de [Vercel](https://vercel.com/) y hacé clic en **Add New > Project**.
3. Importá el repositorio de GitHub.
4. **Configuración del proyecto en Vercel:**
   - **Root Directory:** `./` (dejar la raíz del proyecto, NO cambiar a frontend).
   - Vercel detectará automáticamente la configuración definida en `vercel.json`.
5. En la sección **Environment Variables**, agregá las siguientes variables:
   ```env
   FIREBASE_PROJECT_ID=reservas-de-turnos-5syf
   FIREBASE_CLIENT_EMAIL=firebase-adminsdk-xxxxx@reservas-de-turnos-5syf.iam.gserviceaccount.com
   FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
   ADMIN_PASSWORD=contraseña_maestra_que_elijas (ej. MiCancha2026!)
   JWT_SECRET=un_secreto_largo_y_aleatorio_para_los_tokens
   MP_ACCESS_TOKEN=APP_USR-tu-access-token-de-mercadopago
   ```
   > **Tip:** También podés cargar el JSON completo de la cuenta de servicio en una única variable `FIREBASE_SERVICE_ACCOUNT_JSON` (o en Base64 como `FIREBASE_SERVICE_ACCOUNT_BASE64`) en lugar de las 3 variables separadas.
6. Hacé clic en **Deploy**.
   ¡Listo! En aproximadamente 1 minuto tendrás la aplicación funcionando en su URL de Vercel (ej: `https://mi-complejo.vercel.app`).

---

### 3. Configuración de Mercado Pago del Cliente
Para que los pagos de las señas vayan a la cuenta de Mercado Pago del cliente:
1. Pedile al dueño que ingrese a [Mercado Pago Developers](https://www.mercadopago.com.ar/developers/panel/app).
2. Debe crear una aplicación (ej. *"Reservas Canchas"*) y copiar su **Access Token de Producción**.
3. Podés colocarlo en la variable `MP_ACCESS_TOKEN` en Vercel, **O** el dueño puede ingresarlo directamente desde el panel de control:
   - Ingresa a `https://mi-complejo.vercel.app/admin`
   - Va a la pestaña **Configuración**
   - Pega el Access Token y guarda los cambios.
4. **Webhook de Mercado Pago:**
   En el panel de Mercado Pago Developers, en la sección de Notificaciones Webhooks, configurar la URL:
   `https://mi-complejo.vercel.app/api/webhook` con eventos de tipo `payment`.

---

## 💼 Receta para Clonar y Vender a un Nuevo Cliente en 3 Minutos

```mermaid
flowchart LR
    A["1. Crear Proyecto Firebase"] --> B["2. Deploy Firestore + npm run seed"]
    B --> C["3. Deploy en Vercel (Variables del cliente)"]
    C --> D["4. Entregar link al cliente"]
```

1. **Firebase:** Creás un nuevo proyecto gratuito, desplegás reglas e índices (`npx -y firebase-tools@latest deploy --only firestore`), descargás la clave privada de Service Account y corrés `npm run seed`.
2. **Vercel:** Hacés clic en **Add New Project**, elegís el repo y cargás las variables de entorno de Firebase y la clave maestra `ADMIN_PASSWORD`.
3. **Personalización del Negocio:**
   - Entrás al panel `/admin` con el login de administrador.
   - En **Configuración**, cambiás el nombre del complejo, teléfono de WhatsApp para reservas, dirección, valor de la seña, canchas y horarios disponibles.
4. **Dominio Propio (Opcional):**
   - Si el cliente tiene dominio (ej. `reservas.lacancha.com`), lo agregás en **Settings > Domains** en Vercel con un CNAME en minutos.
