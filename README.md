# CourtEdge — NBA Value Bets (+EV) & Predictive Edge Dashboard

**CourtEdge** es un dashboard cuantitativo de nivel institucional para la detección de valor (+EV) y apuestas de alta probabilidad en la NBA. Compara las probabilidades de un modelo estadístico propio (ajustado por las Cuatro Factores de Dean Oliver, ritmo de posesiones, descanso, fatiga de viaje Back-to-Back y bajas de jugadores) contra las cuotas de consenso de las casas de apuestas para aislar ineficiencias matemáticas.

---

## 🚀 Arquitectura y Capacidades Core

1. **Ingesta de Datos en Tiempo Real & Resiliencia**:
   - Conexión a endpoints públicos de ESPN (`site.api.espn.com` y `sports.core.api.espn.com`).
   - Limitador de velocidad estricto (máximo 1 petición/segundo) para prevenir bloqueos silenciosos.
   - Retroceso exponencial automático ante errores `429` / `5xx`.
   - Sistema de caché en memoria de 60 segundos.
   - **Plan de Contingencia de Datos**: Si ESPN experimenta caídas, la app activa sin interrupciones el motor de respaldo (standby fallback) con telemetría realista e indica visualmente el estado del feed.

2. **Cerebro Cuantitativo Híbrido**:
   - **Fórmula Estadística**: Proyección de posesiones, ratings ofensivos y defensivos, ventaja de localía (+2.8 net pts), penalización de -3.0 pts por partidos consecutivos (B2B), y ajuste por ausencias de jugadores clave (Out / GTD).
   - **Gemini AI (`gemini-3.8-flash`)**: Interpreta datos crudos y anomalías estadísticas para generar explicaciones tácticas en lenguaje natural, claves individuales del partido y fundamentación del Edge.

3. **Criterio de Kelly Fraccionado (25%) & Bankroll Dinámico**:
   - Calcula el tamaño óptimo de apuesta mediante el criterio de Kelly fraccionado al 25% ($f^* = \frac{b \cdot p - q}{b} \times 0.25$).
   - Las recomendaciones monetarias se recalculan en tiempo real según el saldo actual del bankroll (sea real o en simulación Paper Trading).

4. **Sistema de Doble Modo de Búsqueda con Filtros Persistentes**:
   - **Modo A — "Puro Valor (+EV)"**: Ordenado por defecto por Edge (%) descendente.
   - **Modo B — "Mayor Probabilidad"**: Ordenado por defecto por Probabilidad (%) descendente.
   - Filtros totalmente configurables: Rango de cuotas, Mercados (Moneyline, Spreads, Totales, Team Totals, Cuartos, Player Props, Team Props), Bajas de estrellas, Confianza mínima.
   - Sistema de guardado y carga de Presets con persistencia en `localStorage`.

5. **Auditoría Post-Partido, Auto-Calibración (Platt Scaling) y CLV**:
   - Verificación de aciertos post-partido y cálculo de ROI acumulado.
   - Bucle de auto-aprendizaje: recalibra los parámetros $(A, B)$ mediante Platt Scaling para minimizar el Brier Score.
   - Panel de auditoría de Closing Line Value (CLV) para medir la ventaja obtenida frente a las líneas finales del mercado.

---

## 🛠️ Ejecución Local

```bash
# 1. Instalar dependencias
npm install

# 2. Configurar variables de entorno en .env
GEMINI_API_KEY="tu_clave_gemini"
PORT=3000

# 3. Iniciar en modo desarrollo (Express + Vite)
npm run dev

# 4. Compilar para producción
npm run build
npm start
```

---

## ☁️ Guía de Despliegue en Producción (Google Cloud Run / Vertex AI)

Para desplegar CourtEdge en un entorno de producción con alta disponibilidad y superar las cuotas del entorno gratuito:

### Prerrequisitos
1. Cuenta de [Google Cloud Platform](https://cloud.google.com/) con facturación activada.
2. [Google Cloud SDK (`gcloud`)](https://cloud.google.com/sdk/docs/install) instalado.
3. [Docker](https://www.docker.com/) instalado localmente (o usar Cloud Build).

### Paso 1: Configurar el proyecto de Google Cloud
```bash
# Iniciar sesión en GCP
gcloud auth login

# Configurar tu ID de proyecto
gcloud config set project TU_PROJECT_ID

# Habilitar los servicios requeridos de Cloud Run, Artifact Registry y Vertex AI
gcloud services enable \
  run.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  aiplatform.googleapis.com
```

### Paso 2: Crear un repositorio de Artifact Registry
```bash
gcloud artifacts repositories create courtedge-repo \
  --repository-format=docker \
  --location=us-east1 \
  --description="CourtEdge Docker Repository"
```

### Paso 3: Compilar y Subir la Imagen con Cloud Build
```bash
# Compilar directamente en la nube usando el Dockerfile del proyecto
gcloud builds submit --tag us-east1-docker.pkg.dev/TU_PROJECT_ID/courtedge-repo/courtedge-app:latest .
```

### Paso 4: Desplegar el Contenedor en Google Cloud Run
```bash
gcloud run deploy courtedge-app \
  --image us-east1-docker.pkg.dev/TU_PROJECT_ID/courtedge-repo/courtedge-app:latest \
  --platform managed \
  --region us-east1 \
  --allow-unauthenticated \
  --port 3000 \
  --memory 1Gi \
  --cpu 1 \
  --min-instances 0 \
  --max-instances 5 \
  --set-env-vars "NODE_ENV=production,GEMINI_API_KEY=TU_GEMINI_API_KEY"
```

### Paso 5: Integración con Vertex AI (Opcional para cuotas empresariales)
Si utilizas Vertex AI en lugar de la API estándar de Gemini Studio:
1. Otorga al Service Account de Cloud Run el rol `roles/aiplatform.user`.
2. Las llamadas al SDK `@google/genai` se autenticarán automáticamente a través de la identidad del servicio administrado (ADC).

---

## 🔒 Seguridad y Privacidad
- Las claves de API (`GEMINI_API_KEY`) residen exclusivamente en el servidor Node.js y nunca se empaquetan en el frontend del cliente.
- Todo el fetching externo a ESPN pasa por el proxy del backend, eliminando errores de CORS y protegiendo la identidad del usuario.
