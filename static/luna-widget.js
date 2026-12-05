(function () {
  const REALTIME_URL = "https://api.openai.com/v1/realtime/calls";
  const DEFAULT_SESSION_ENDPOINT = getDefaultSessionEndpoint();
  const INITIAL_GREETING = "Hola, soy Luna, Asistente virtual de Open24, ¿en qué te puedo ayudar?";
  const INACTIVITY_LIMIT_MS = 30_000;
  const SPEECH_LEVEL = 0.065;
  const SPEECH_MIN_DURATION_MS = 650;
  const SERVICE_OPTIONS = [
    "Automatización de Tareas",
    "Chatbot Web Inteligente",
    "Chatbot para WhatsApp",
    "Asistentes Virtuales de Voz",
  ];

  class LunaVoice extends HTMLElement {
    constructor() {
      super();
      this.peerConnection = undefined;
      this.dataChannel = undefined;
      this.localStream = undefined;
      this.audioContext = undefined;
      this.analyser = undefined;
      this.analyserFrame = undefined;
      this.inactivityTimer = undefined;
      this.greetingTimer = undefined;
      this.greetingAttempts = 0;
      this.isStarting = false;
      this.startToken = 0;
      this.initialGreetingSent = false;
      this.dataChannelReady = false;
      this.leadLogged = false;
      this.leadState = this.createInitialLeadState();
    }

    connectedCallback() {
      if (this.rendered) return;
      this.rendered = true;
      this.render();
      this.cacheElements();
      this.bindEvents();
      this.renderLeadForm();
    }

    disconnectedCallback() {
      this.stopConversation();
      if (this.escapeHandler) document.removeEventListener("keydown", this.escapeHandler);
    }

    get sessionEndpoint() {
      return this.getAttribute("session-endpoint") || DEFAULT_SESSION_ENDPOINT;
    }

    createInitialLeadState() {
      return {
        full_name: { value: "", confirmed: false, dirtyByUser: false, error: "" },
        phone: { value: "", confirmed: false, dirtyByUser: false, error: "" },
        email: { value: "", confirmed: false, dirtyByUser: false, error: "" },
        service_interest: { value: "", confirmed: false, dirtyByUser: false, error: "" },
      };
    }

    render() {
      this.innerHTML = `
        <div class="luna-widget" aria-live="polite">
          <p class="luna-status">Toca para hablar</p>
          <button class="luna-orb" type="button" aria-label="Activar microfono">
            <span class="luna-orb-ring"></span>
            <span class="luna-orb-ring"></span>
            <svg viewBox="0 0 24 24" aria-hidden="true" class="luna-mic-icon">
              <path d="M12 14.75a4 4 0 0 0 4-4V6a4 4 0 0 0-8 0v4.75a4 4 0 0 0 4 4Zm-2.25-8.75a2.25 2.25 0 0 1 4.5 0v4.75a2.25 2.25 0 0 1-4.5 0V6Z" />
              <path d="M18.75 10.25a.875.875 0 0 0-1.75 0A5 5 0 0 1 7 10.25a.875.875 0 0 0-1.75 0 6.76 6.76 0 0 0 5.875 6.7v2.3H8.5a.875.875 0 0 0 0 1.75h7a.875.875 0 0 0 0-1.75h-2.625v-2.3a6.76 6.76 0 0 0 5.875-6.7Z" />
            </svg>
          </button>
          <audio class="luna-remote-audio" autoplay></audio>
        </div>

        <section class="luna-lead-modal" aria-hidden="true" aria-labelledby="lunaLeadTitle" role="dialog">
          <div class="luna-lead-card">
            <div class="luna-lead-header">
              <div>
                <p class="luna-lead-kicker">Open24</p>
                <h2 id="lunaLeadTitle">Datos de contacto</h2>
              </div>
              <div class="luna-lead-actions">
                <span class="luna-lead-progress">0/4</span>
                <button class="luna-lead-close" type="button" aria-label="Cerrar formulario">×</button>
              </div>
            </div>

            <form class="luna-lead-form">
              <label class="luna-lead-field" data-field="full_name">
                <span>Nombre y apellido</span>
                <input name="full_name" autocomplete="name" maxlength="120" placeholder="Pendiente" />
                <small>Esperando confirmacion</small>
              </label>

              <label class="luna-lead-field" data-field="phone">
                <span>Telefono</span>
                <input name="phone" type="tel" autocomplete="tel" maxlength="40" placeholder="Pendiente" />
                <small>Esperando confirmacion</small>
              </label>

              <label class="luna-lead-field" data-field="email">
                <span>Correo electronico</span>
                <input name="email" type="email" autocomplete="email" maxlength="120" placeholder="Pendiente" />
                <small>Esperando confirmacion</small>
              </label>

              <div class="luna-lead-field" data-field="service_interest">
                <span>Servicio de interes</span>
                <div class="luna-service-picker" data-service-picker>
                  <button class="luna-service-trigger" type="button" aria-haspopup="listbox" aria-expanded="false">
                    Selecciona un servicio...
                  </button>
                  <div class="luna-service-menu" role="listbox" aria-label="Servicios Open24">
                    <button type="button" role="option" data-value="Automatización de Tareas">1. Automatización de Tareas</button>
                    <button type="button" role="option" data-value="Chatbot Web Inteligente">2. Chatbot Web Inteligente</button>
                    <button type="button" role="option" data-value="Chatbot para WhatsApp">3. Chatbot para WhatsApp</button>
                    <button type="button" role="option" data-value="Asistentes Virtuales de Voz">4. Asistentes Virtuales de Voz</button>
                  </div>
                  <input type="hidden" name="service_interest" />
                </div>
                <small>Esperando confirmacion</small>
              </div>
            </form>

            <p class="luna-lead-hint">Puedes corregir cualquier dato directamente en el formulario y confirmarlo por voz.</p>
          </div>
        </section>
      `;
    }

    cacheElements() {
      this.orb = this.querySelector(".luna-orb");
      this.statusText = this.querySelector(".luna-status");
      this.remoteAudio = this.querySelector(".luna-remote-audio");
      this.leadModal = this.querySelector(".luna-lead-modal");
      this.leadForm = this.querySelector(".luna-lead-form");
      this.leadClose = this.querySelector(".luna-lead-close");
      this.leadProgress = this.querySelector(".luna-lead-progress");
      this.servicePicker = this.querySelector(".luna-service-picker");
      this.serviceTrigger = this.querySelector(".luna-service-trigger");
      this.serviceOptions = [...this.querySelectorAll(".luna-service-menu [data-value]")];
      this.leadInputs = {
        full_name: this.querySelector('[name="full_name"]'),
        phone: this.querySelector('[name="phone"]'),
        email: this.querySelector('[name="email"]'),
        service_interest: this.querySelector('[name="service_interest"]'),
      };
    }

    bindEvents() {
      this.orb.addEventListener("click", () => {
        if (this.peerConnection) {
          this.stopConversation("Microfono desactivado");
          return;
        }

        this.startConversation().catch((error) => {
          console.error(error);
          this.stopConversation(error.message || "No se pudo iniciar el agente");
          this.orb.classList.add("is-error");
        });
      });

      this.leadForm.addEventListener("submit", (event) => {
        event.preventDefault();
      });

      this.leadClose.addEventListener("click", () => this.closeLeadModal());
      this.serviceTrigger.addEventListener("click", () => this.toggleServicePicker());
      for (const option of this.serviceOptions) {
        option.addEventListener("click", () => {
          const value = option.dataset.value || "";
          this.setServiceInterestValue(value, { confirmed: false, dirtyByUser: true });
          this.closeServicePicker();
          this.renderLeadForm("service_interest");
          this.logLeadIfComplete();
        });
      }

      this.escapeHandler = (event) => {
        if (event.key === "Escape") this.closeLeadModal();
      };
      document.addEventListener("keydown", this.escapeHandler);

      for (const [field, input] of Object.entries(this.leadInputs)) {
        input.addEventListener("input", () => {
          this.leadState[field].value = input.value.trim();
          this.leadState[field].confirmed = false;
          this.leadState[field].dirtyByUser = true;
          this.leadState[field].error = "";
          this.leadLogged = false;
          this.renderLeadForm(field);
        });
        
        if (field === "service_interest") {
          input.addEventListener("change", () => {
            this.setServiceInterestValue(input.value.trim(), { confirmed: false, dirtyByUser: true });
            this.renderLeadForm(field);
            this.logLeadIfComplete();
          });
        }
      }
    }

    async startConversation() {
      if (this.isStarting) return;
      const token = ++this.startToken;
      this.isStarting = true;
      this.initialGreetingSent = false;
      this.dataChannelReady = false;
      this.greetingAttempts = 0;
      this.setListeningState("Conectando...");

      const session = await this.fetchRealtimeSession();
      if (token !== this.startToken) return;

      const ephemeralKey = session.client_secret?.value;
      const model = session.model;

      if (!ephemeralKey || !model) {
        throw new Error("La sesion efimera de OpenAI no incluyo credenciales validas");
      }

      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          autoGainControl: false,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });

      if (token !== this.startToken) {
        this.localStream.getTracks().forEach((track) => track.stop());
        this.localStream = undefined;
        return;
      }

      this.watchLocalSpeech(this.localStream);

      const pc = new RTCPeerConnection();
      this.peerConnection = pc;
      pc.ontrack = (event) => {
        this.remoteAudio.srcObject = event.streams[0];
      };

      for (const track of this.localStream.getAudioTracks()) {
        pc.addTrack(track, this.localStream);
      }

      const channel = pc.createDataChannel("oai-events");
      this.dataChannel = channel;
      channel.addEventListener("message", (event) => this.handleRealtimeEvent(event));
      channel.addEventListener("open", () => {
        this.dataChannelReady = true;
        this.scheduleInitialGreeting();
      });

      const offer = await pc.createOffer();
      if (token !== this.startToken) return;
      await pc.setLocalDescription(offer);
      if (token !== this.startToken) return;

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
      if (token !== this.startToken) return;
      await pc.setRemoteDescription({ type: "answer", sdp: answerSdp });
      if (token !== this.startToken) return;

      this.isStarting = false;
      this.setListeningState("Luna esta saludando...");
      this.scheduleInitialGreeting();
      this.resetInactivityTimer();
    }

    async fetchRealtimeSession() {
      const response = await fetch(this.sessionEndpoint, { method: "POST" });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(detail || "No se pudo crear la sesion Realtime");
      }
      return response.json();
    }

    handleRealtimeEvent(event) {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }

      if (message.type === "input_audio_buffer.speech_started") {
        this.setListeningState("Te escucho...");
        this.resetInactivityTimer();
      }

      if (message.type === "input_audio_buffer.speech_stopped") {
        this.setListeningState("Pensando...");
      }

      if (message.type === "response.audio.done" || message.type === "response.done") {
        this.setListeningState("Escuchando... habla naturalmente");
        this.resetInactivityTimer();
      }

      if (message.type === "response.function_call_arguments.done") {
        this.handleFunctionCall(message);
      }
    }

    handleFunctionCall(message) {
      let args;
      try {
        args = JSON.parse(message.arguments || "{}");
      } catch {
        args = {};
      }

      let result;
      if (message.name === "update_lead_field") {
        const normalizedArgs = this.normalizeLeadToolArgs(args);
        result = this.updateLeadField(normalizedArgs.field, normalizedArgs.value, Boolean(normalizedArgs.confirmed));
      } else if (message.name === "navigate_to_section") {
        result = this.navigateToSection(args.section_id);
      } else {
        return;
      }

      if (this.dataChannel?.readyState === "open") {
        this.dataChannel.send(JSON.stringify({
          type: "conversation.item.create",
          item: {
            type: "function_call_output",
            call_id: message.call_id,
            output: JSON.stringify(result),
          },
        }));
        this.dataChannel.send(JSON.stringify({ type: "response.create" }));
      }
    }

    navigateToSection(sectionId = "") {
      const allowedSections = new Set([
        "servicios",
        "automatizacion",
        "chatbot-web",
        "chatbot-whatsapp",
        "asistente-voz",
      ]);
      const normalizedSectionId = String(sectionId || "").trim().replace(/^#/, "");

      if (!allowedSections.has(normalizedSectionId)) {
        return { ok: false, error: "Seccion no permitida", section_id: normalizedSectionId };
      }

      const target = document.getElementById(normalizedSectionId);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        this.dispatchEvent(new CustomEvent("luna-navigate", {
          bubbles: true,
          detail: { section_id: normalizedSectionId, found: true },
        }));
        return { ok: true, section_id: normalizedSectionId, found: true };
      }

      this.dispatchEvent(new CustomEvent("luna-navigate", {
        bubbles: true,
        detail: { section_id: normalizedSectionId, found: false },
      }));

      return {
        ok: false,
        error: "Seccion no encontrada en esta pagina; se emitio el evento luna-navigate",
        section_id: normalizedSectionId,
        found: false,
      };
    }

    scheduleInitialGreeting() {
      if (this.initialGreetingSent) return;
      clearTimeout(this.greetingTimer);
      this.greetingTimer = setTimeout(() => this.sendInitialGreeting(), 250);
    }

    sendInitialGreeting() {
      if (
        this.initialGreetingSent ||
        this.dataChannel?.readyState !== "open" ||
        !this.dataChannelReady ||
        !this.peerConnection?.remoteDescription
      ) {
        if (!this.initialGreetingSent && this.greetingAttempts < 20) {
          this.greetingAttempts += 1;
          this.scheduleInitialGreeting();
        }
        return;
      }
      this.initialGreetingSent = true;
      clearTimeout(this.greetingTimer);
      this.dataChannel.send(JSON.stringify({
        type: "response.create",
        response: {
          output_modalities: ["audio"],
          instructions: `Di exactamente esta frase, sin agregar nada antes ni despues: "${INITIAL_GREETING}"`,
        },
      }));
    }

    normalizeLeadToolArgs(args = {}) {
      const rawField = String(args.field || "").trim();
      const rawValue = String(args.value || "").trim();

      if (["meeting_context", "context", "contexto", "meeting", "topic"].includes(rawField)) {
        return {
          field: "service_interest",
          value: this.normalizeServiceInterest(rawValue),
          confirmed: false,
        };
      }

      return {
        field: rawField,
        value: rawValue,
        confirmed: Boolean(args.confirmed),
      };
    }

    updateLeadField(field, value = "", confirmed = false) {
      if (!Object.prototype.hasOwnProperty.call(this.leadState, field)) {
        return {
          ok: false,
          error: "Campo de lead no reconocido. Usa solo full_name, phone, email o service_interest. Despues de email corresponde service_interest.",
          allowed_fields: ["full_name", "phone", "email", "service_interest"],
          next_expected_field: this.getNextExpectedLeadField(),
        };
      }

      this.openLeadModal();

      const input = this.leadInputs[field];
      const currentInputValue = input.value.trim();
      const toolValue = field === "service_interest"
        ? this.normalizeServiceInterest(value)
        : String(value || "").trim();
      const nextValue = confirmed && this.leadState[field].dirtyByUser && currentInputValue ? currentInputValue : toolValue || currentInputValue;
      const validationError = this.validateLeadField(field, nextValue);

      this.leadState[field].value = nextValue;
      this.leadState[field].confirmed = confirmed && !validationError;
      this.leadState[field].dirtyByUser = false;
      this.leadState[field].error = validationError;
      input.value = nextValue;
      if (field === "service_interest") {
        this.setServiceInterestValue(nextValue, {
          confirmed: confirmed && !validationError,
          dirtyByUser: false,
          error: validationError,
        });
      }
      if (field === "service_interest" && input.value !== nextValue) {
        this.leadState[field].error = "Elige una de las 4 opciones de servicio";
        this.leadState[field].confirmed = false;
      }

      if (!this.leadState[field].confirmed) {
        this.leadLogged = false;
      }

      this.renderLeadForm(field);
      this.openNextPendingFieldIfNeeded();
      this.logLeadIfComplete();

      const pendingFields = this.getPendingLeadFields();
      const nextPendingField = pendingFields[0] || "";
      const nextPendingValue = nextPendingField ? this.leadInputs[nextPendingField]?.value?.trim() || "" : "";

      return {
        ok: true,
        field,
        value: this.leadState[field].value,
        confirmed: this.leadState[field].confirmed,
        validation_error: validationError,
        complete: this.isLeadComplete(),
        pending_fields: pendingFields,
        next_pending_field: nextPendingField,
        next_pending_value: nextPendingValue,
        next_action: pendingFields.length
          ? `No cierres todavía. Confirma solo el campo pendiente ${nextPendingField}${nextPendingValue ? ` con valor ${nextPendingValue}` : ""}.`
          : "Todos los campos estan confirmados. Puedes cerrar indicando que un especialista lo contactara.",
        lead: this.getLeadPayload(),
      };
    }

    getNextExpectedLeadField() {
      return Object.entries(this.leadState).find(([, state]) => !state.confirmed)?.[0] || "complete";
    }

    validateLeadField(field, value) {
      if (!value) return "Dato vacio";
      if (field === "full_name" && value.trim().split(/\s+/).length < 2) return "Indica nombre y apellido";
      if (field === "phone" && value.replace(/[^0-9+]/g, "").length < 8) return "Telefono demasiado corto";
      if (field === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return "Correo no valido";
      if (field === "service_interest" && !SERVICE_OPTIONS.includes(value)) return "Selecciona un servicio valido";
      return "";
    }

    normalizeServiceInterest(value = "") {
      const rawValue = String(value || "").trim();
      const normalized = rawValue
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      if (!normalized) return "";
      if (/\b(1|uno|primera|primer)\b/.test(normalized) || normalized.includes("automatizacion") || normalized.includes("tareas")) {
        return "Automatización de Tareas";
      }
      if (/\b(2|dos|segunda|segundo)\b/.test(normalized) || (normalized.includes("chatbot") && normalized.includes("web"))) {
        return "Chatbot Web Inteligente";
      }
      if (/\b(3|tres|tercera|tercero)\b/.test(normalized) || normalized.includes("whatsapp") || normalized.includes("wasap")) {
        return "Chatbot para WhatsApp";
      }
      if (/\b(4|cuatro|cuarta|cuarto)\b/.test(normalized) || normalized.includes("voz") || normalized.includes("virtuales")) {
        return "Asistentes Virtuales de Voz";
      }
      return SERVICE_OPTIONS.includes(rawValue) ? rawValue : "";
    }

    openLeadModal() {
      this.leadModal.classList.add("is-open");
      this.leadModal.setAttribute("aria-hidden", "false");
    }

    closeLeadModal() {
      this.leadModal.classList.remove("is-open");
      this.leadModal.setAttribute("aria-hidden", "true");
      this.closeServicePicker();
    }

    openServicePicker() {
      this.servicePicker?.classList.add("is-open");
      this.querySelector('.luna-lead-field[data-field="service_interest"]')?.classList.add("is-picker-open");
      this.serviceTrigger?.setAttribute("aria-expanded", "true");
    }

    closeServicePicker() {
      this.servicePicker?.classList.remove("is-open");
      this.querySelector('.luna-lead-field[data-field="service_interest"]')?.classList.remove("is-picker-open");
      this.serviceTrigger?.setAttribute("aria-expanded", "false");
    }

    toggleServicePicker() {
      if (this.servicePicker?.classList.contains("is-open")) {
        this.closeServicePicker();
        return;
      }
      this.openServicePicker();
    }

    setServiceInterestValue(value = "", { confirmed = false, dirtyByUser = false, error = "" } = {}) {
      const normalizedValue = this.normalizeServiceInterest(value) || value;
      const validValue = SERVICE_OPTIONS.includes(normalizedValue) ? normalizedValue : "";
      const displayValue = validValue || "Selecciona un servicio...";

      this.leadInputs.service_interest.value = validValue;
      this.leadState.service_interest.value = validValue;
      this.leadState.service_interest.confirmed = Boolean(confirmed && validValue);
      this.leadState.service_interest.dirtyByUser = dirtyByUser;
      this.leadState.service_interest.error = validValue ? error : error || "Selecciona un servicio valido";
      this.serviceTrigger.textContent = displayValue;

      for (const option of this.serviceOptions) {
        const isSelected = option.dataset.value === validValue;
        option.classList.toggle("is-selected", isSelected);
        option.setAttribute("aria-selected", String(isSelected));
      }

      if (validValue) this.leadLogged = false;
    }

    openNextPendingFieldIfNeeded() {
      if (this.getNextExpectedLeadField() !== "service_interest") return;
      if (this.leadState.service_interest.confirmed) return;

      this.openLeadModal();
      requestAnimationFrame(() => {
        this.querySelector('.luna-lead-field[data-field="service_interest"]')?.scrollIntoView({ block: "nearest", behavior: "smooth" });
        this.serviceTrigger?.focus({ preventScroll: true });
        this.openServicePicker();
        setTimeout(() => this.openServicePicker(), 120);
      });
    }

    renderLeadForm(activeField) {
      let confirmedCount = 0;
      for (const [field, state] of Object.entries(this.leadState)) {
        const fieldNode = this.querySelector(`.luna-lead-field[data-field="${field}"]`);
        const helper = fieldNode.querySelector("small");
        if (state.confirmed) confirmedCount++;

        fieldNode.classList.toggle("is-active", field === activeField && !state.confirmed);
        fieldNode.classList.toggle("is-confirmed", state.confirmed);
        fieldNode.classList.toggle("is-invalid", Boolean(state.error));
        helper.textContent = state.confirmed ? "Confirmado" : state.error || (state.value ? "Pendiente de confirmacion" : "Esperando informacion");
        if (field === activeField && field === "service_interest" && !state.confirmed) {
          this.serviceTrigger.focus({ preventScroll: true });
          this.openServicePicker();
        } else if (field === "service_interest" && state.confirmed) {
          this.closeServicePicker();
        }
      }
      this.leadProgress.textContent = `${confirmedCount}/4`;

      const nextExpectedField = this.getNextExpectedLeadField();
      if (nextExpectedField === "service_interest") {
        this.openNextPendingFieldIfNeeded();
      }
    }

    getLeadPayload() {
      return {
        full_name: this.leadInputs.full_name.value.trim(),
        phone: this.leadInputs.phone.value.trim(),
        email: this.leadInputs.email.value.trim(),
        service_interest: this.leadInputs.service_interest.value.trim(),
      };
    }

    isLeadComplete() {
      return Object.entries(this.leadState).every(([field, state]) => {
        const value = this.leadInputs[field]?.value?.trim() || "";
        return state.confirmed && value && !state.error && !this.validateLeadField(field, value);
      });
    }

    getPendingLeadFields() {
      return Object.entries(this.leadState)
        .filter(([field, state]) => {
          const value = this.leadInputs[field]?.value?.trim() || "";
          return !state.confirmed || !value || Boolean(state.error) || Boolean(this.validateLeadField(field, value));
        })
        .map(([field]) => field);
    }

    logLeadIfComplete() {
      const pendingFields = this.getPendingLeadFields();
      if (pendingFields.length > 0) {
        if (this.hasAttribute("debug")) console.log("lead_pendiente", pendingFields);
        return;
      }

      if (this.leadLogged) return;
      this.leadLogged = true;
      const lead = this.getLeadPayload();
      if (this.hasAttribute("debug")) console.log("lead_capturado", lead);
      this.dispatchEvent(new CustomEvent("lead-captured", {
        bubbles: true,
        detail: lead,
      }));

      if (!this.leadSubmitted) {
        this.leadSubmitted = true;
        const leadsEndpoint = this.sessionEndpoint.replace("/realtime/session", "/leads");
        fetch(leadsEndpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(lead)
        }).then(res => {
          if (res.ok) {
            console.log("Lead enviado por email exitosamente");
            setTimeout(() => this.closeLeadModal(), 2000);
          }
        }).catch(err => console.error("Error enviando lead", err));
      }
    }

    watchLocalSpeech(stream) {
      this.audioContext = new AudioContext();
      const source = this.audioContext.createMediaStreamSource(stream);
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 512;
      source.connect(this.analyser);

      const samples = new Uint8Array(this.analyser.frequencyBinCount);
      let speechStartedAt;

      const tick = () => {
        this.analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) {
          const normalized = (sample - 128) / 128;
          sum += normalized * normalized;
        }

        const volume = Math.sqrt(sum / samples.length);
        if (volume > SPEECH_LEVEL) {
          speechStartedAt = speechStartedAt || performance.now();
          if (performance.now() - speechStartedAt >= SPEECH_MIN_DURATION_MS) this.resetInactivityTimer();
        } else {
          speechStartedAt = undefined;
        }

        this.analyserFrame = requestAnimationFrame(tick);
      };

      tick();
    }

    resetInactivityTimer() {
      clearTimeout(this.inactivityTimer);
      this.inactivityTimer = setTimeout(() => {
        this.stopConversation("Se desactivo por 30 segundos sin voz");
      }, INACTIVITY_LIMIT_MS);
    }

    stopConversation(message = "Toca para hablar") {
      this.startToken++;
      this.isStarting = false;
      this.initialGreetingSent = false;
      this.dataChannelReady = false;
      this.greetingAttempts = 0;
      clearTimeout(this.inactivityTimer);
      clearTimeout(this.greetingTimer);

      if (this.analyserFrame) cancelAnimationFrame(this.analyserFrame);
      this.analyserFrame = undefined;

      if (this.audioContext) this.audioContext.close().catch(() => {});
      this.audioContext = undefined;
      this.analyser = undefined;

      if (this.dataChannel) this.dataChannel.close();
      this.dataChannel = undefined;

      if (this.peerConnection) this.peerConnection.close();
      this.peerConnection = undefined;

      if (this.localStream) {
        this.localStream.getTracks().forEach((track) => track.stop());
      }
      this.localStream = undefined;
      this.remoteAudio.srcObject = null;

      this.orb.classList.remove("is-listening", "is-error");
      this.orb.setAttribute("aria-label", "Activar microfono");
      this.statusText.textContent = message;
    }

    setListeningState(message) {
      this.orb.classList.add("is-listening");
      this.orb.classList.remove("is-error");
      this.orb.setAttribute("aria-label", "Desactivar microfono");
      this.statusText.textContent = message;
    }
  }

  function getDefaultSessionEndpoint() {
    const script = document.currentScript;
    if (script?.src) {
      return `${new URL(script.src).origin}/api/realtime/session`;
    }
    return "/api/realtime/session";
  }

  if (!customElements.get("luna-voice")) {
    customElements.define("luna-voice", LunaVoice);
  }
})();
