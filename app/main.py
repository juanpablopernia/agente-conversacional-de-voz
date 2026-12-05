from __future__ import annotations

import asyncio
import logging
import smtplib
import time
from email.message import EmailMessage
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from app.config import get_settings
from app.knowledge import LUNA_INSTRUCTIONS


BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"
logger = logging.getLogger(__name__)
settings = get_settings()
RATE_LIMIT_BUCKETS: Dict[str, List[float]] = {}
SERVICE_OPTIONS = {
    "Automatización de Tareas",
    "Chatbot Web Inteligente",
    "Chatbot para WhatsApp",
    "Asistentes Virtuales de Voz",
}

app = FastAPI(title=settings.app_name)

if settings.widget_origin_list:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.widget_origin_list,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["*"],
        allow_credentials=False,
    )

app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/health")
def health() -> Dict[str, str]:
    return {"status": "ok"}


@app.get("/")
def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/{asset_name}")
def static_root_asset(asset_name: str) -> FileResponse:
    allowed_assets = {"styles.css", "luna-widget.css", "luna-widget.js"}
    if asset_name not in allowed_assets:
        raise HTTPException(status_code=404, detail="Archivo no encontrado")
    return FileResponse(STATIC_DIR / asset_name)


@app.post("/api/realtime/session")
async def create_realtime_session(request: Request, origin: Optional[str] = Header(default=None)) -> Dict[str, Any]:
    settings = get_settings()
    if not settings.openai_api_key:
        raise HTTPException(status_code=500, detail="OPENAI_API_KEY no esta configurada")

    validate_widget_origin(settings.widget_origin_list, origin)
    enforce_session_rate_limit(request, origin, settings.session_rate_limit_per_minute)

    session_payload = {
        "type": "realtime",
        "model": settings.openai_realtime_model,
        "output_modalities": ["audio"],
        "instructions": LUNA_INSTRUCTIONS,
        "audio": {
            "input": {
                "noise_reduction": {"type": "near_field"},
                "turn_detection": {
                    "type": "server_vad",
                    "threshold": 0.78,
                    "prefix_padding_ms": 220,
                    "silence_duration_ms": 900,
                    "create_response": True,
                },
            },
            "output": {
                "voice": settings.openai_realtime_voice,
            },
        },
        "tools": [
            {
                "type": "function",
                "name": "update_lead_field",
                "description": (
                    "Actualiza el formulario visible de captura de lead con el dato escuchado "
                    "y marca si el usuario ya confirmo que el dato es correcto. "
                    "El ultimo campo siempre es service_interest."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "field": {
                            "type": "string",
                            "enum": ["full_name", "phone", "email", "service_interest"],
                            "description": "Campo del formulario que se esta capturando. Despues de email usa service_interest.",
                        },
                        "value": {
                            "type": "string",
                            "maxLength": 500,
                            "description": "Valor capturado o corregido. Si field es service_interest, debe ser exactamente una de estas 4 opciones: Automatización de Tareas, Chatbot Web Inteligente, Chatbot para WhatsApp, Asistentes Virtuales de Voz. Mapea 1/uno a Automatización de Tareas, 2/dos a Chatbot Web Inteligente, 3/tres a Chatbot para WhatsApp, 4/cuatro a Asistentes Virtuales de Voz.",
                        },
                        "confirmed": {
                            "type": "boolean",
                            "description": "true solo cuando el usuario confirma que el dato es correcto.",
                        },
                    },
                    "required": ["field", "value", "confirmed"],
                    "additionalProperties": False,
                },
            },
            {
                "type": "function",
                "name": "navigate_to_section",
                "description": (
                    "Navega visualmente la pagina hacia una seccion especifica cuando el usuario "
                    "pregunta por servicios, automatizacion, chatbots o asistentes de voz."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "section_id": {
                            "type": "string",
                            "enum": [
                                "servicios",
                                "automatizacion",
                                "chatbot-web",
                                "chatbot-whatsapp",
                                "asistente-voz",
                            ],
                            "description": "ID de la seccion de la pagina a mostrar.",
                        }
                    },
                    "required": ["section_id"],
                    "additionalProperties": False,
                },
            }
        ],
        "tool_choice": "auto",
    }

    async with httpx.AsyncClient(timeout=20) as client:
        response = await client.post(
            "https://api.openai.com/v1/realtime/client_secrets",
            headers={
                "Authorization": f"Bearer {settings.openai_api_key}",
                "Content-Type": "application/json",
            },
            json={"session": session_payload},
        )

    if response.status_code >= 400:
        logger.warning("OpenAI Realtime session failed: %s", response.text)
        raise HTTPException(status_code=502, detail="No se pudo crear la sesion Realtime")

    data = response.json()
    client_secret = data.get("client_secret") or data
    return {
        "client_secret": client_secret,
        "model": data.get("model", settings.openai_realtime_model),
    }


class LeadCreate(BaseModel):
    full_name: str
    phone: str
    email: str
    service_interest: str


@app.post("/api/leads")
async def submit_lead(lead: LeadCreate, origin: Optional[str] = Header(default=None)) -> Dict[str, Any]:
    settings = get_settings()
    validate_widget_origin(settings.widget_origin_list, origin)

    full_name = lead.full_name.strip()
    phone = lead.phone.strip()
    email = lead.email.strip()
    service_interest = lead.service_interest.strip()

    if not full_name or not phone or not email or service_interest not in SERVICE_OPTIONS:
        raise HTTPException(status_code=422, detail="Lead incompleto o servicio no valido")

    if not settings.smtp_user or not settings.smtp_password or not settings.lead_notify_email:
        logger.warning("SMTP no configurado. Lead recibido pero no enviado por email.")
        return {"status": "ok", "message": "Lead recibido sin envio de email"}

    def send_email() -> None:
        msg = EmailMessage()
        msg["Subject"] = f"Nuevo Lead Open24: {full_name}"
        msg["From"] = settings.smtp_from
        msg["To"] = settings.lead_notify_email.strip()
        msg.set_content(
            "Nuevo lead capturado por Luna:\n\n"
            f"Nombre: {full_name}\n"
            f"Teléfono: {phone}\n"
            f"Email: {email}\n"
            f"Servicio de interés: {service_interest}\n"
        )

        with smtplib.SMTP(settings.smtp_host, settings.smtp_port) as server:
            server.starttls()
            server.login(settings.smtp_user, settings.smtp_password)
            server.send_message(msg)

    try:
        loop = asyncio.get_running_loop()
        await loop.run_in_executor(None, send_email)
    except Exception as exc:
        logger.exception("Error enviando email de lead")
        raise HTTPException(status_code=502, detail="No se pudo enviar el email del lead") from exc

    return {"status": "ok", "message": "Lead enviado por email"}


def validate_widget_origin(allowed_origins: List[str], origin: Optional[str]) -> None:
    if not allowed_origins:
        return

    if not origin:
        raise HTTPException(status_code=403, detail="Origin requerido")

    if origin.rstrip("/") not in allowed_origins:
        raise HTTPException(status_code=403, detail="Origen no autorizado")


def enforce_session_rate_limit(request: Request, origin: Optional[str], limit_per_minute: int) -> None:
    if limit_per_minute <= 0:
        return

    client_host = request.client.host if request.client else "unknown"
    bucket_key = f"{origin or 'same-origin'}:{client_host}"
    now = time.time()
    window_start = now - 60
    recent_requests = [timestamp for timestamp in RATE_LIMIT_BUCKETS.get(bucket_key, []) if timestamp >= window_start]

    if len(recent_requests) >= limit_per_minute:
        raise HTTPException(status_code=429, detail="Demasiadas solicitudes de sesion")

    recent_requests.append(now)
    RATE_LIMIT_BUCKETS[bucket_key] = recent_requests
