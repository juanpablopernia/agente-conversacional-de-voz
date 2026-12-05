# 🎙️ Luna — Realtime AI Voice Agent

![Python](https://img.shields.io/badge/Python-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![OpenAI](https://img.shields.io/badge/OpenAI-Realtime-412991)
![WebRTC](https://img.shields.io/badge/WebRTC-333333)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=black)

## Descripción

Luna es un agente conversacional de inteligencia artificial por voz, desarrollado para Open24, que permite interactuar con los visitantes de un sitio web mediante conversaciones naturales en tiempo real.

El proyecto integra OpenAI Realtime API, WebRTC y FastAPI, proporcionando una interfaz visual interactiva tipo orbe, sin necesidad de instalar aplicaciones adicionales.

Su objetivo es facilitar la interacción entre empresas y potenciales clientes, automatizar consultas comerciales y capturar oportunidades de negocio mediante inteligencia artificial.

## Características principales

- Conversaciones por voz en tiempo real.
- Interfaz interactiva tipo orbe.
- Comunicación de audio mediante WebRTC.
- Detección automática de actividad de voz (VAD).
- Desactivación del micrófono después de 30 segundos de inactividad.
- Integración con OpenAI Realtime API.
- Function Calling para ejecutar acciones.
- Navegación por diferentes secciones de un sitio web mediante comandos de voz.
- Captura inteligente de leads comerciales.
- Confirmación verbal de los datos del formulario.
- Notificaciones automáticas mediante correo electrónico SMTP.
- Widget reutilizable e integrable en otros sitios web.
- Autenticación con OpenAI mediante credenciales efímeras.
- Control de solicitudes y validación de origen.

## Stack tecnológico

| Tecnología | Función |
|---|---|
| Python | Lenguaje del backend |
| FastAPI | API REST |
| OpenAI Realtime API | Inteligencia artificial conversacional |
| WebRTC | Comunicación de audio en tiempo real |
| JavaScript | Interacción y lógica del frontend |
| HTML5 | Estructura de la interfaz |
| CSS3 | Diseño y animaciones |
| Pydantic | Configuración y validación de datos |
| HTTPX | Comunicación con servicios externos |
| SMTP | Notificaciones comerciales |
| Google Cloud Run | Despliegue del backend |
| Firebase Hosting | Opción de alojamiento del frontend |

## Arquitectura

El sistema utiliza una arquitectura cliente-servidor que mantiene las credenciales principales de OpenAI exclusivamente en el backend.

1. El usuario activa el agente mediante el orbe interactivo.
2. El frontend solicita una sesión efímera al backend FastAPI.
3. El backend genera una credencial temporal mediante OpenAI Realtime API.
4. El navegador establece una conexión WebRTC con OpenAI.
5. Luna procesa la conversación y ejecuta acciones mediante Function Calling.
6. Cuando existe una oportunidad comercial, captura los datos del cliente y solicita su confirmación.
7. El backend envía la información mediante correo electrónico si SMTP está configurado.

## Function Calling

El agente dispone de las siguientes herramientas:

| Herramienta | Descripción |
|---|---|
| `navigate_to_section` | Navega a una sección específica del sitio web mediante instrucciones de voz. |
| `update_lead_field` | Actualiza y confirma los datos del formulario comercial. |

Los datos capturados incluyen:

- Nombre y apellido.
- Teléfono.
- Correo electrónico.
- Servicio de interés.

## Estructura del proyecto

```text
luna-realtime-voice-agent/
├── app/
│   ├── config.py
│   ├── knowledge.py
│   └── main.py
├── static/
│   ├── index.html
│   ├── app.js
│   ├── styles.css
│   ├── luna-widget.js
│   ├── luna-widget.css
│   └── 404.html
├── .env.example
├── .gitignore
├── requirements.txt
└── README.md
```

## Instalación local

### 1. Clonar el repositorio

```bash
git clone https://github.com/juanpablopernia/luna-realtime-voice-agent.git
cd luna-realtime-voice-agent
```

### 2. Crear un entorno virtual

```bash
python -m venv .venv
```

Linux o macOS:

```bash
source .venv/bin/activate
```

Windows:

```powershell
.venv\Scripts\Activate.ps1
```

### 3. Instalar las dependencias

```bash
pip install -r requirements.txt
```

### 4. Configurar las variables de entorno

Crear un archivo `.env` utilizando `.env.example` como referencia.

```dotenv
OPENAI_API_KEY=
OPENAI_REALTIME_MODEL=gpt-realtime-mini-2025-12-15
OPENAI_REALTIME_VOICE=alloy

APP_ENV=local
APP_DEBUG=false

ALLOWED_WIDGET_ORIGINS=http://localhost:8000
SESSION_RATE_LIMIT_PER_MINUTE=5

SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=
SMTP_PASSWORD=
SMTP_FROM=
LEAD_NOTIFY_EMAIL=
```

Cada usuario debe proporcionar sus propias credenciales.

### 5. Ejecutar el servidor

```bash
uvicorn app.main:app --reload
```

Abrir en el navegador:

```text
http://localhost:8000
```

## Endpoints

| Método | Endpoint | Descripción |
|---|---|---|
| GET | `/` | Interfaz principal |
| GET | `/health` | Estado del servicio |
| POST | `/api/realtime/session` | Generación de sesiones efímeras |
| POST | `/api/leads` | Recepción de oportunidades comerciales |

## Seguridad

- La API key principal de OpenAI permanece exclusivamente en el servidor.
- El frontend utiliza credenciales temporales.
- Las credenciales se gestionan mediante variables de entorno.
- Se implementa validación de origen y limitación de solicitudes para sesiones.
- El archivo `.env` debe permanecer excluido del control de versiones.
- El micrófono se activa mediante una interacción explícita del usuario.
- El despliegue público requiere HTTPS y mecanismos adicionales de protección contra abuso.

## Casos de uso

- Asistentes virtuales corporativos.
- Automatización de atención al cliente.
- Captación de oportunidades comerciales.
- Navegación web asistida por voz.
- Asistentes comerciales inteligentes.
- Interfaces conversacionales para sitios web.

## Roadmap

- [x] Integración con OpenAI Realtime API.
- [x] Comunicación mediante WebRTC.
- [x] Interfaz visual tipo orbe.
- [x] Widget web reutilizable.
- [x] Detección de actividad de voz.
- [x] Function Calling.
- [x] Navegación web mediante voz.
- [x] Captura inteligente de leads.
- [x] Integración SMTP.
- [ ] Protección avanzada contra bots.
- [ ] Dashboard de métricas y consumo.
- [ ] Integración con sistemas CRM.
- [ ] Soporte multiempresa.
- [ ] Personalización del agente por cliente.
- [ ] Pruebas automatizadas.

## Estado del proyecto

Prototipo funcional en evolución orientado a explorar aplicaciones comerciales de inteligencia artificial conversacional en tiempo real.

## Autor

**Juan Pablo Pernía**

Desarrollador de software enfocado en inteligencia artificial, automatización de procesos e integración de sistemas.

- GitHub: https://github.com/juanpablopernia
- LinkedIn: https://www.linkedin.com/in/juanpablopernia/

Desarrollado para **Open24**.