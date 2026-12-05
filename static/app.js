const orb = document.querySelector("#orb");
const statusText = document.querySelector("#status");
const remoteAudio = document.querySelector("#remoteAudio");
const leadModal = document.querySelector("#leadModal");
const leadForm = document.querySelector("#leadForm");
const leadProgress = document.querySelector("#leadProgress");
const leadInputs = {
  full_name: document.querySelector("#leadFullName"),
  phone: document.querySelector("#leadPhone"),
  email: document.querySelector("#leadEmail"),
  service_interest: document.querySelector("#leadService"),
};

const REALTIME_URL = "https://api.openai.com/v1/realtime/calls";
const INITIAL_GREETING = "Hola, soy Luna. La asistente virtual de Open24. ¿En qué te puedo ayudar?";
const INACTIVITY_LIMIT_MS = 30_000;
const SPEECH_LEVEL = 0.065;
const SPEECH_MIN_DURATION_MS = 650;

let peerConnection;
let dataChannel;
let localStream;
let audioContext;
let analyser;
let analyserFrame;
let inactivityTimer;
let isStarting = false;
let startToken = 0;
let initialGreetingSent = false;
const leadState = {
  full_name: { value: "", confirmed: false, dirtyByUser: false, error: "" },
  phone: { value: "", confirmed: false, dirtyByUser: false, error: "" },
  email: { value: "", confirmed: false, dirtyByUser: false, error: "" },
  service_interest: { value: "", confirmed: false, dirtyByUser: false, error: "" },
};
let leadLogged = false;
let leadSubmitted = false;

orb.addEventListener("click", () => {
  if (peerConnection) {
    stopConversation("Microfono desactivado");
    return;
  }

startConversation().catch((error) => {
    console.error(error);
    stopConversation(error.message || "No se pudo iniciar el agente");
    orb.classList.add("is-error");
  });
});

leadForm.addEventListener("submit", (event) => {
  event.preventDefault();
});

async function startConversation() {
  if (isStarting) return;
  const token = ++startToken;
  isStarting = true;
  initialGreetingSent = false;
  setListeningState("Conectando...");

  const session = await fetchRealtimeSession();
  if (token !== startToken) return;

  const ephemeralKey = session.client_secret?.value;
  const model = session.model;

  if (!ephemeralKey || !model) {
    throw new Error("La sesion efimera de OpenAI no incluyo credenciales validas");
  }

  localStream = await navigator.mediaDevices.getUserMedia({
    audio: {
      autoGainControl: false,
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
    },
  });
  if (token !== startToken) {
    localStream.getTracks().forEach((track) => track.stop());
    localStream = undefined;
    return;
  }
  watchLocalSpeech(localStream);

  const pc = new RTCPeerConnection();
  peerConnection = pc;
  pc.ontrack = (event) => {
    remoteAudio.srcObject = event.streams[0];
  };

  for (const track of localStream.getAudioTracks()) {
    pc.addTrack(track, localStream);
  }

  const channel = pc.createDataChannel("oai-events");
  dataChannel = channel;
  channel.addEventListener("message", handleRealtimeEvent);
  channel.addEventListener("open", sendInitialGreeting);

  const offer = await pc.createOffer();
  if (token !== startToken) return;
  await pc.setLocalDescription(offer);
  if (token !== startToken) return;

  const sdpResponse = await fetch(REALTIME_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${ephemeralKey}`,
      "Content-Type": "application/sdp",
    },
    body: offer.sdp,
  });

  if (!sdpResponse.ok) {
    throw new Error("No se pudo establecer la conexion de voz");
  }

  const answerSdp = await sdpResponse.text();
  if (token !== startToken) return;
  await pc.setRemoteDescription({ type: "answer", sdp: answerSdp });
  if (token !== startToken) return;
  isStarting = false;
  setListeningState("Luna esta saludando...");
  sendInitialGreeting();
  resetInactivityTimer();
}

async function fetchRealtimeSession() {
  const response = await fetch("/api/realtime/session", { method: "POST" });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(detail || "No se pudo crear la sesion Realtime");
  }
  return response.json();
}

function handleRealtimeEvent(event) {
  let message;
  try {
    message = JSON.parse(event.data);
  } catch {
    return;
  }

  if (message.type === "input_audio_buffer.speech_started") {
    setListeningState("Te escucho...");
    resetInactivityTimer();
  }

  if (message.type === "input_audio_buffer.speech_stopped") {
    setListeningState("Pensando...");
  }

  if (message.type === "response.audio.done" || message.type === "response.done") {
    setListeningState("Escuchando... habla naturalmente");
    resetInactivityTimer();
  }

  if (message.type === "response.function_call_arguments.done") {
    handleFunctionCall(message);
  }
}

function handleFunctionCall(message) {
  if (message.name !== "update_lead_field") return;

  let args;
  try {
    args = JSON.parse(message.arguments || "{}");
  } catch {
    args = {};
  }

  const result = updateLeadField(args.field, args.value, Boolean(args.confirmed));

  if (dataChannel?.readyState === "open") {
    dataChannel.send(JSON.stringify({
      type: "conversation.item.create",
      item: {
        type: "function_call_output",
        call_id: message.call_id,
        output: JSON.stringify(result),
      },
    }));
    dataChannel.send(JSON.stringify({ type: "response.create" }));
  }
}

function sendInitialGreeting() {
  if (initialGreetingSent || dataChannel?.readyState !== "open") return;
  initialGreetingSent = true;
  dataChannel.send(JSON.stringify({
    type: "response.create",
    response: {
      modalities: ["audio", "text"],
      instructions: `Di exactamente esta frase, sin agregar nada antes ni despues: "${INITIAL_GREETING}"`,
    },
  }));
}

function updateLeadField(field, value = "", confirmed = false) {
  if (!Object.prototype.hasOwnProperty.call(leadState, field)) {
    return { ok: false, error: "Campo de lead no reconocido" };
  }

  openLeadModal();

  const input = leadInputs[field];
  const currentInputValue = input.value.trim();
  const toolValue = String(value || "").trim();
  const nextValue = confirmed && leadState[field].dirtyByUser && currentInputValue ? currentInputValue : toolValue || currentInputValue;
  const validationError = validateLeadField(field, nextValue);

  leadState[field].value = nextValue;
  leadState[field].confirmed = confirmed && !validationError;
  leadState[field].dirtyByUser = false;
  leadState[field].error = validationError;
  input.value = nextValue;

  if (!leadState[field].confirmed) {
    leadLogged = false;
  }

  renderLeadForm(field);
  logLeadIfComplete();

  return {
    ok: true,
    field,
    value: leadState[field].value,
    confirmed: leadState[field].confirmed,
    validation_error: validationError,
    complete: isLeadComplete(),
    lead: getLeadPayload(),
  };
}

function validateLeadField(field, value) {
  if (!value) return "Dato vacio";
  if (field === "full_name" && value.trim().split(/\s+/).length < 2) return "Indica nombre y apellido";
  if (field === "phone" && value.replace(/[^0-9+]/g, "").length < 8) return "Telefono demasiado corto";
  if (field === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return "Correo no valido";
  if (field === "service_interest" && !value) return "Selecciona un servicio";
  return "";
}

function openLeadModal() {
  leadModal.classList.add("is-open");
  leadModal.setAttribute("aria-hidden", "false");
}

function renderLeadForm(activeField) {
  let confirmedCount = 0;
  for (const [field, state] of Object.entries(leadState)) {
    const fieldNode = document.querySelector(`.lead-field[data-field="${field}"]`);
    const helper = fieldNode.querySelector("small");
    if (state.confirmed) confirmedCount++;

    fieldNode.classList.toggle("is-active", field === activeField && !state.confirmed);
    fieldNode.classList.toggle("is-confirmed", state.confirmed);
    fieldNode.classList.toggle("is-invalid", Boolean(state.error));
    helper.textContent = state.confirmed ? "Confirmado" : state.error || (state.value ? "Pendiente de confirmacion" : "Esperando informacion");
  }
  leadProgress.textContent = `${confirmedCount}/4`;
}

function getLeadPayload() {
  return {
    full_name: leadInputs.full_name.value.trim(),
    phone: leadInputs.phone.value.trim(),
    email: leadInputs.email.value.trim(),
    service_interest: leadInputs.service_interest.value.trim(),
  };
}

function isLeadComplete() {
  return Object.values(leadState).every((field) => field.confirmed);
}

function logLeadIfComplete() {
  if (!isLeadComplete() || leadLogged) return;
  leadLogged = true;
  console.log("lead_capturado", getLeadPayload());
  
  if (!leadSubmitted) {
    leadSubmitted = true;
    fetch("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(getLeadPayload())
    }).then(res => {
      if (res.ok) {
        console.log("Lead enviado por email exitosamente");
        setTimeout(() => {
          leadModal.classList.remove("is-open");
          leadModal.setAttribute("aria-hidden", "true");
        }, 2000);
      }
    }).catch(err => console.error("Error enviando lead", err));
  }
}

for (const [field, input] of Object.entries(leadInputs)) {
  if (!input) continue;
  input.addEventListener("input", () => {
    leadState[field].value = input.value.trim();
    leadState[field].confirmed = false;
    leadState[field].dirtyByUser = true;
    leadState[field].error = "";
    leadLogged = false;
    renderLeadForm(field);
  });
  
  if (field === "service_interest") {
    input.addEventListener("change", () => {
      leadState[field].value = input.value.trim();
      leadState[field].confirmed = false;
      leadState[field].dirtyByUser = true;
      leadState[field].error = "";
      leadLogged = false;
      renderLeadForm(field);
    });
  }
}

function watchLocalSpeech(stream) {
  audioContext = new AudioContext();
  const source = audioContext.createMediaStreamSource(stream);
  analyser = audioContext.createAnalyser();
  analyser.fftSize = 512;
  source.connect(analyser);

  const samples = new Uint8Array(analyser.frequencyBinCount);
  let speechStartedAt;

  const tick = () => {
    analyser.getByteTimeDomainData(samples);
    let sum = 0;
    for (const sample of samples) {
      const normalized = (sample - 128) / 128;
      sum += normalized * normalized;
    }

    const volume = Math.sqrt(sum / samples.length);
    if (volume > SPEECH_LEVEL) {
      speechStartedAt = speechStartedAt || performance.now();
      if (performance.now() - speechStartedAt >= SPEECH_MIN_DURATION_MS) resetInactivityTimer();
    } else {
      speechStartedAt = undefined;
    }

    analyserFrame = requestAnimationFrame(tick);
  };

  tick();
}

function resetInactivityTimer() {
  clearTimeout(inactivityTimer);
  inactivityTimer = setTimeout(() => {
    stopConversation("Se desactivo por 30 segundos sin voz");
  }, INACTIVITY_LIMIT_MS);
}

function stopConversation(message = "Toca para hablar") {
  startToken++;
  isStarting = false;
  initialGreetingSent = false;
  clearTimeout(inactivityTimer);

  if (analyserFrame) cancelAnimationFrame(analyserFrame);
  analyserFrame = undefined;

  if (audioContext) audioContext.close().catch(() => {});
  audioContext = undefined;
  analyser = undefined;

  if (dataChannel) dataChannel.close();
  dataChannel = undefined;

  if (peerConnection) peerConnection.close();
  peerConnection = undefined;

  if (localStream) {
    localStream.getTracks().forEach((track) => track.stop());
  }
  localStream = undefined;
  remoteAudio.srcObject = null;

  orb.classList.remove("is-listening", "is-error");
  orb.setAttribute("aria-label", "Activar microfono");
  statusText.textContent = message;
}

function setListeningState(message) {
  orb.classList.add("is-listening");
  orb.classList.remove("is-error");
  orb.setAttribute("aria-label", "Desactivar microfono");
  statusText.textContent = message;
}
