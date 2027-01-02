// ========================= CITAS PRO (CLOUD EDITION) =========================
// Plan: los elementos con data-requiere="funcion" se ocultan solos si el plan de la
// clínica no incluye esa función (la regla vive en layout.js). Aquí solo se marcan.
const clinicaID = typeof getClinicaID === "function" ? getClinicaID() : localStorage.getItem("clinicaID");
const rolActualCitas = localStorage.getItem("rol");
const puedeVerMontos = rolActualCitas === "admin" || rolActualCitas === "doctor";

if (!clinicaID) {
    alert("Sesión inválida");
    window.location.href = "index.html";
}

const listaCitas = document.getElementById("listaCitas");
const selectPaciente = document.getElementById("pacienteSelect");
const inputFecha = document.getElementById("fecha");
const inputHora = document.getElementById("hora");
const inputMotivo = document.getElementById("motivo");
const seccionForm = document.getElementById("seccionFormulario");
const seccionVer = document.getElementById("seccionLista");
const seccionCal = document.getElementById("seccionCalendario");
const seccionSolicitudes = document.getElementById("seccionSolicitudes");
const listaSolicitudes = document.getElementById("listaSolicitudes");
const titulo = document.getElementById("tituloPagina");

let citas = [];
let editandoCitaId = null;
let codigoTelPaisClinica = "502";

let citasDelDiaSeleccionado = [];
let mapaPacientesDia = {};

// paciente_id -> arreglo de textos de alergia. Se carga una vez y se
// usa para mostrar una alerta roja bien visible en la agenda y el
// calendario, sin tener que entrar al historial de cada paciente.
let alergiasPorPaciente = {};

async function cargarAlergiasClinica() {
    try {
        const { data, error } = await supabaseClient
            .from('historial')
            .select('paciente_id, texto')
            .eq('clinica_id', clinicaID)
            .eq('tipo', 'Alergia');

        if (error) throw error;

        alergiasPorPaciente = {};
        (data || []).forEach(h => {
            if (!alergiasPorPaciente[h.paciente_id]) alergiasPorPaciente[h.paciente_id] = [];
            alergiasPorPaciente[h.paciente_id].push(h.texto);
        });
    } catch (e) {
        console.warn("No se pudieron cargar las alergias de los pacientes:", e);
        alergiasPorPaciente = {};
    }
}

function badgeAlergiaHTML(pacienteId) {
    const alergias = alergiasPorPaciente[pacienteId];
    if (!alergias || alergias.length === 0) return "";
    const detalle = escHTML(alergias.join(" · "));
    return `<div class="appt-today-badge" style="background:rgba(239,68,68,0.28); color:#fecaca; border-color:rgba(239,68,68,0.6); font-weight:bold;" title="${detalle}">⚠️ ${detalle}</div>`;
}

async function cargarCodigoTelClinica() {
    try {
        const { data, error } = await supabaseClient
            .from('clinicas')
            .select('codigo_pais')
            .eq('id', clinicaID)
            .maybeSingle();

        if (!error && data && data.codigo_pais) {
            codigoTelPaisClinica = data.codigo_pais;
        }
    } catch (e) {
        console.warn("No se pudo cargar el código telefónico de la clínica, usando valor por defecto:", e);
    }
}

function iniciales(nombre) {
    if (!nombre) return "?";
    const partes = nombre.trim().split(" ").filter(Boolean);
    if (partes.length === 1) return partes[0].substring(0, 2).toUpperCase();
    return (partes[0][0] + partes[1][0]).toUpperCase();
}

function colorAvatar(nombre) {
    const paleta = ["#c9a96a", "#a88a4e", "#22c55e", "#f59e0b", "#ec4899", "#06b6d4"];
    let hash = 0;
    for (let i = 0; i < (nombre || "").length; i++) hash = nombre.charCodeAt(i) + ((hash << 5) - hash);
    return paleta[Math.abs(hash) % paleta.length];
}

function formatearFecha(fechaISO) {
    if (!fechaISO) return "";
    const [y, m, d] = fechaISO.split("-");
    const lang = localStorage.getItem("lang") || "es";
    const mapaMesesCortos = {
        es: ["Ene","Feb","Mar","Abr","May","Jun","Jul","Ago","Sep","Oct","Nov","Dic"],
        en: ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"],
        fr: ["Jan","Fév","Mar","Avr","Mai","Jun","Jul","Aoû","Sep","Oct","Nov","Déc"]
    };
    const meses = mapaMesesCortos[lang] || mapaMesesCortos.es;
    return `${d} ${meses[parseInt(m, 10) - 1]} ${y}`;
}

function formatearHora(horaStr) {
    if (!horaStr) return "";
    let [h, m] = horaStr.split(":").map(Number);
    const ampm = h >= 12 ? "PM" : "AM";
    h = h % 12 || 12;
    return `${h}:${String(m).padStart(2, "0")} ${ampm}`;
}

function esCitaHoy(fechaISO) {
    const hoy = new Date();
    const hoyStr = hoy.toISOString().split("T")[0];
    return fechaISO === hoyStr;
}

function esCitaManana(fechaISO) {
    const manana = new Date();
    manana.setDate(manana.getDate() + 1);
    return fechaISO === fechaLocalISO(manana);
}

function poblarSelectoresFecha() {
    const selDia = document.getElementById("fechaDia");
    const selMes = document.getElementById("fechaMes");
    const selAnio = document.getElementById("fechaAnio");
    if (!selDia || !selMes || !selAnio) return;

    selMes.innerHTML = "";
    nombresMeses().forEach((nombre, i) => {
        const op = document.createElement("option");
        op.value = String(i + 1).padStart(2, "0");
        op.textContent = nombre;
        selMes.appendChild(op);
    });

    const anioActual = new Date().getFullYear();
    selAnio.innerHTML = "";
    for (let a = anioActual; a <= anioActual + 2; a++) {
        const op = document.createElement("option");
        op.value = String(a);
        op.textContent = String(a);
        selAnio.appendChild(op);
    }

    const hoy = new Date();
    selMes.value = String(hoy.getMonth() + 1).padStart(2, "0");
    selAnio.value = String(hoy.getFullYear());
    actualizarDiasDisponibles();
    selDia.value = String(hoy.getDate()).padStart(2, "0");
    actualizarFechaCombinada();
}

function actualizarDiasDisponibles() {
    const selDia = document.getElementById("fechaDia");
    const selMes = document.getElementById("fechaMes");
    const selAnio = document.getElementById("fechaAnio");
    if (!selDia || !selMes || !selAnio) return;

    const mes = parseInt(selMes.value || "1", 10);
    const anio = parseInt(selAnio.value || String(new Date().getFullYear()), 10);
    const diasEnMes = new Date(anio, mes, 0).getDate();

    const diaPrevio = selDia.value ? parseInt(selDia.value, 10) : 1;
    selDia.innerHTML = "";
    for (let d = 1; d <= diasEnMes; d++) {
        const op = document.createElement("option");
        op.value = String(d).padStart(2, "0");
        op.textContent = String(d);
        selDia.appendChild(op);
    }
    selDia.value = String(Math.min(diaPrevio, diasEnMes)).padStart(2, "0");
}

function actualizarFechaCombinada() {
    const selDia = document.getElementById("fechaDia");
    const selMes = document.getElementById("fechaMes");
    const selAnio = document.getElementById("fechaAnio");
    if (!selDia || !selMes || !selAnio || !inputFecha) return;

    inputFecha.value = `${selAnio.value}-${selMes.value}-${selDia.value}`;
    cargarResumenDia();
}

function establecerSelectsFecha(fechaISO) {
    if (!fechaISO) return;
    const [y, m, d] = fechaISO.split("-");
    const selDia = document.getElementById("fechaDia");
    const selMes = document.getElementById("fechaMes");
    const selAnio = document.getElementById("fechaAnio");
    if (!selDia || !selMes || !selAnio) return;

    selAnio.value = y;
    selMes.value = m;
    actualizarDiasDisponibles();
    selDia.value = d;
    if (inputFecha) inputFecha.value = fechaISO;
}

function horaAMinutos(horaStr) {
    if (!horaStr) return 0;
    const [h, m] = horaStr.split(":").map(Number);
    return h * 60 + m;
}

function formatearRangoHora(hora, horaFin) {
    if (!hora) return "";
    if (!horaFin) return formatearHora(hora);
    return `${formatearHora(hora)} - ${formatearHora(horaFin)}`;
}

function estaEnRangoOcupado(horaCandidata) {
    const cand = horaAMinutos(horaCandidata);
    return citasDelDiaSeleccionado.find(c => {
        const cIni = horaAMinutos(c.hora);
        const cFin = c.hora_fin ? horaAMinutos(c.hora_fin) : cIni + 1;
        return cand >= cIni && cand < cFin;
    });
}

function buscarChoqueDeRango(inicioStr, finStr, citasExistentes, excluirId) {
    const ini = horaAMinutos(inicioStr);
    const fin = horaAMinutos(finStr || inicioStr);
    return (citasExistentes || []).find(c => {
        if (excluirId && String(c.id) === String(excluirId)) return false;
        const cIni = horaAMinutos(c.hora);
        const cFin = c.hora_fin ? horaAMinutos(c.hora_fin) : cIni + 1;
        return ini < cFin && fin > cIni;
    });
}

function fechaLocalISO(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, "0");
    const d = String(dateObj.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

function jsStringParaOnclick(str) {
    return JSON.stringify(str || "").replace(/"/g, "&quot;");
}

async function enviarWhatsAppRecordatorio(citaId, telefono, nombrePaciente, fechaISO, horaStr) {
    if (!telefono) {
        alert(t("whatsapp_sin_telefono"));
        return;
    }

    let numeroLimpio = telefono.replace(/[^\d]/g, "");

    if (!numeroLimpio.startsWith(codigoTelPaisClinica)) {
        numeroLimpio = codigoTelPaisClinica + numeroLimpio;
    }

    const mensaje = t("whatsapp_mensaje")
        .replace("{nombre}", nombrePaciente || "")
        .replace("{fecha}", formatearFecha(fechaISO))
        .replace("{hora}", formatearHora(horaStr));

    const url = `https://wa.me/${numeroLimpio}?text=${encodeURIComponent(mensaje)}`;
    window.open(url, "_blank");

    try {
        await supabaseClient
            .from('citas')
            .update({ whatsapp_enviado: true })
            .eq('id', citaId);
    } catch (e) {
        console.warn("No se pudo marcar el WhatsApp como enviado:", e);
    }

    if (seccionCal && seccionCal.style.display === "block") {
        await cargarCitasDelMes();
        renderCalendario();
    } else {
        render();
    }
}

async function cargarResumenDia() {
    const panel = document.getElementById("panelResumenDia");
    const fecha = inputFecha.value;

    if (!fecha) {
        citasDelDiaSeleccionado = [];
        mapaPacientesDia = {};
        if (panel) panel.innerHTML = "";
        inicializarSlidersHora();
        establecerHoraSlider(inputHora.value);
        establecerHoraFinSlider(document.getElementById("horaFin") ? document.getElementById("horaFin").value : "");
        return;
    }

    try {
        const { data: citasDia, error } = await supabaseClient
            .from('citas')
            .select('id, hora, hora_fin, motivo, paciente_id')
            .eq('clinica_id', clinicaID)
            .eq('fecha', fecha)
            .in('estado', ['programada', 'confirmada', 'solicitud']);

        if (error) throw error;

        citasDelDiaSeleccionado = (citasDia || [])
            .filter(c => String(c.id) !== String(editandoCitaId))
            .sort((a, b) => a.hora.localeCompare(b.hora));

        const { data: pacientesData } = await supabaseClient
            .from('pacientes')
            .select('id, nombre')
            .eq('clinica_id', clinicaID);

        mapaPacientesDia = {};
        (pacientesData || []).forEach(p => { mapaPacientesDia[p.id] = p.nombre; });

    } catch (e) {
        console.warn("No se pudo cargar el resumen del día:", e);
        citasDelDiaSeleccionado = [];
        mapaPacientesDia = {};
    }

    renderPanelResumenDia();
    inicializarSlidersHora();
    establecerHoraSlider(inputHora.value);
    establecerHoraFinSlider(document.getElementById("horaFin") ? document.getElementById("horaFin").value : "");
}

function renderPanelResumenDia() {
    const panel = document.getElementById("panelResumenDia");
    if (!panel) return;

    if (!inputFecha.value) {
        panel.innerHTML = "";
        return;
    }

    if (citasDelDiaSeleccionado.length === 0) {
        panel.innerHTML = `
            <div style="background:rgba(34,197,94,0.08); border:1px solid rgba(34,197,94,0.25); border-radius:10px; padding:10px 14px; font-size:13px; color:#86efac;">
                ✅ No hay citas agendadas todavía este día.
            </div>
        `;
        return;
    }

    let filas = "";
    citasDelDiaSeleccionado.forEach(c => {
        const nombre = mapaPacientesDia[c.paciente_id] || "Paciente";
        filas += `
            <div style="display:flex; justify-content:space-between; gap:10px; padding:6px 0; border-bottom:1px solid rgba(255,255,255,0.06);">
                <span style="color:#e3cc98; font-weight:bold; min-width:70px;">${formatearRangoHora(c.hora, c.hora_fin)}</span>
                <span style="flex:1; color:#e2e8f0;">${nombre}${c.motivo ? ` — <span style="opacity:0.7;">${escHTML(c.motivo)}</span>` : ""}</span>
            </div>
        `;
    });

    panel.innerHTML = `
        <div style="background:rgba(201,169,106,0.06); border:1px solid rgba(201,169,106,0.2); border-radius:10px; padding:12px 14px;">
            <div style="font-size:12px; font-weight:bold; color:#e3cc98; margin-bottom:6px;">
                🗓️ Citas ya agendadas ese día (${citasDelDiaSeleccionado.length})
            </div>
            ${filas}
        </div>
    `;
}

function chipOcupadoClick(horaStr) {
    const cita = estaEnRangoOcupado(horaStr);
    const nombre = cita ? (mapaPacientesDia[cita.paciente_id] || "un paciente") : "un paciente";
    const motivo = cita && cita.motivo ? ` (${cita.motivo})` : "";
    const rango = cita ? formatearRangoHora(cita.hora, cita.hora_fin) : formatearHora(horaStr);
    alert(`⚠️ Ya hay una cita de ${rango} con ${nombre}${motivo}.\n\nSi de verdad necesitas agendar a esta misma hora, usa el campo "¿Otra hora?" y confirma cuando el sistema te lo pregunte.`);
}

function minutosAHoraStr(mins) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function actualizarHoraDesdeSlider() {
    const slider = document.getElementById("horaSlider");
    const valorTexto = document.getElementById("horaSliderValor");
    const aviso = document.getElementById("horaSliderAviso");
    if (!slider) return;

    const horaStr = minutosAHoraStr(parseInt(slider.value, 10));
    if (inputHora) inputHora.value = horaStr;
    if (valorTexto) valorTexto.innerText = formatearHora(horaStr);

    if (aviso) {
        const ocupado = estaEnRangoOcupado(horaStr);
        if (ocupado) {
            const nombre = mapaPacientesDia[ocupado.paciente_id] || "un paciente";
            aviso.innerText = `⚠️ Ya hay una cita en este horario con ${nombre}`;
        } else {
            aviso.innerText = "";
        }
    }
}

function actualizarHoraFinDesdeSlider() {
    const slider = document.getElementById("horaFinSlider");
    const valorTexto = document.getElementById("horaFinSliderValor");
    const horaFinInput = document.getElementById("horaFin");
    const aviso = document.getElementById("horaFinSliderAviso");
    if (!slider) return;

    const horaStr = minutosAHoraStr(parseInt(slider.value, 10));
    if (horaFinInput) horaFinInput.value = horaStr;
    if (valorTexto) valorTexto.innerText = formatearHora(horaStr);

    if (aviso) {
        if (inputHora && inputHora.value && horaAMinutos(horaStr) <= horaAMinutos(inputHora.value)) {
            aviso.innerText = "⚠️ Debe ser después de la hora de inicio";
        } else {
            aviso.innerText = "";
        }
    }
}

function establecerHoraSlider(horaStr) {
    const slider = document.getElementById("horaSlider");
    const valorTexto = document.getElementById("horaSliderValor");
    if (!slider) return;
    const mins = horaStr ? horaAMinutos(horaStr) : 480;
    slider.value = mins;
    const horaFinal = horaStr || minutosAHoraStr(mins);
    if (inputHora) inputHora.value = horaFinal;
    if (valorTexto) valorTexto.innerText = formatearHora(horaFinal);
    const aviso = document.getElementById("horaSliderAviso");
    if (aviso) aviso.innerText = "";
}

function establecerHoraFinSlider(horaStr) {
    const slider = document.getElementById("horaFinSlider");
    const valorTexto = document.getElementById("horaFinSliderValor");
    const horaFinInput = document.getElementById("horaFin");
    if (!slider) return;
    const mins = horaStr ? horaAMinutos(horaStr) : 510;
    slider.value = mins;
    const horaFinal = horaStr || minutosAHoraStr(mins);
    if (horaFinInput) horaFinInput.value = horaFinal;
    if (valorTexto) valorTexto.innerText = formatearHora(horaFinal);
    const aviso = document.getElementById("horaFinSliderAviso");
    if (aviso) aviso.innerText = "";
}

function inicializarSlidersHora() {
    const sliderInicio = document.getElementById("horaSlider");
    const sliderFin = document.getElementById("horaFinSlider");
    if (sliderInicio && !sliderInicio.dataset.listo) {
        sliderInicio.addEventListener("input", actualizarHoraDesdeSlider);
        sliderInicio.dataset.listo = "1";
    }
    if (sliderFin && !sliderFin.dataset.listo) {
        sliderFin.addEventListener("input", actualizarHoraFinDesdeSlider);
        sliderFin.dataset.listo = "1";
    }
}

let listaMedicos = [];

async function cargarMedicos() {
    try {
        const { data, error } = await supabaseClient
            .from('perfiles')
            .select('id, nombre')
            .eq('clinica_id', clinicaID)
            .eq('rol', 'doctor')
            .eq('activo', true)
            .order('nombre', { ascending: true });

        if (error) throw error;
        listaMedicos = data || [];
    } catch (e) {
        console.warn("No se pudo cargar la lista de médicos:", e);
        listaMedicos = [];
    }

    const selForm = document.getElementById("medicoSelect");
    const selFiltro = document.getElementById("filtroMedicoAgenda");

    if (selForm) {
        selForm.innerHTML = `<option value="">${t("sin_medico_asignar") || "Sin asignar"}</option>`;
        listaMedicos.forEach(m => {
            const op = document.createElement("option");
            op.value = m.id;
            op.textContent = m.nombre;
            selForm.appendChild(op);
        });
        const labelMedico = selForm.previousElementSibling;
        const mostrar = listaMedicos.length > 0;
        selForm.style.display = mostrar ? "" : "none";
        if (labelMedico) labelMedico.style.display = mostrar ? "" : "none";
    }

    if (selFiltro) {
        selFiltro.innerHTML = `<option value="">${t("filtro_todos_medicos") || "Todos los médicos"}</option>`;
        listaMedicos.forEach(m => {
            const op = document.createElement("option");
            op.value = m.id;
            op.textContent = m.nombre;
            selFiltro.appendChild(op);
        });
        selFiltro.style.display = listaMedicos.length > 1 ? "" : "none";
    }
}

function nombreMedico(medicoId) {
    if (!medicoId) return null;
    const m = listaMedicos.find(x => x.id === medicoId);
    return m ? m.nombre : null;
}

async function cargarPacientes() {
    const { data: pacientes, error } = await supabaseClient
        .from('pacientes')
        .select('id, nombre')
        .eq('clinica_id', clinicaID);

    if (error) {
        console.error("Error al cargar pacientes:", error);
        return;
    }

    selectPaciente.innerHTML = `<option value="">${t("seleccione_paciente")}</option>`;
    pacientes.forEach(p => {
        const option = document.createElement("option");
        option.value = p.id;
        option.textContent = p.nombre;
        selectPaciente.appendChild(option);
    });
}

async function archivarCitasVencidas() {
    try {
        const { data: pendientes, error } = await supabaseClient
            .from('citas')
            .select('id, fecha, hora')
            .eq('clinica_id', clinicaID)
            .in('estado', ['programada', 'confirmada']);

        if (error || !pendientes) return;

        const ahora = new Date();
        const idsVencidas = pendientes
            .filter(c => new Date(`${c.fecha}T${c.hora}`) < ahora)
            .map(c => c.id);

        if (idsVencidas.length > 0) {
            await supabaseClient
                .from('citas')
                .update({ estado: 'completada' })
                .in('id', idsVencidas);
        }
    } catch (e) {
        console.warn("No se pudieron archivar citas vencidas:", e);
    }
}

/* =========================================================
   AGENDA | vista ordenada
   Próximas / Anteriores / Canceladas, agrupadas por día,
   con búsqueda por paciente o motivo y filtro por médico.
========================================================= */
let agendaVista = "proximas";   // proximas | anteriores | canceladas
let agendaLimite = 50;          // filas que se muestran en Anteriores / Canceladas
let agendaCache = { citas: [], pacientes: [] };

const ICONOS_AGENDA = {
    whatsapp: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
    editar: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4Z"/>',
    ok: '<path d="M20 6 9 17l-5-5"/>',
    no: '<path d="M18 6 6 18M6 6l12 12"/>',
    cobro: '<rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/>',
    borrar: '<path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>'
};

function svgAgenda(nombre) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + ICONOS_AGENDA[nombre] + '</svg>';
}

// Textos propios de la agenda (es / en / fr) que vienen de layout.js
function tl(clave) {
    return typeof window.tLayout === "function" ? window.tLayout(clave) : clave;
}

function escHTML(valor) {
    return String(valor === undefined || valor === null ? "" : valor)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function quitarAcentos(texto) {
    return String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function localeActual() {
    const lang = localStorage.getItem("lang") || "es";
    return lang === "es" ? "es-MX" : (lang === "fr" ? "fr-FR" : "en-US");
}

function etiquetaDiaLarga(fechaISO) {
    const partes = String(fechaISO || "").split("-").map(Number);
    if (partes.length !== 3 || !partes[0] || !partes[1] || !partes[2]) return String(fechaISO || "");
    const txt = new Date(partes[0], partes[1] - 1, partes[2])
        .toLocaleDateString(localeActual(), { weekday: "long", day: "numeric", month: "long" });
    return txt.charAt(0).toUpperCase() + txt.slice(1);
}

function chipAgenda(clase, texto, requiere) {
    return '<span class="ag-chip ' + clase + '"' + (requiere ? ' data-requiere="' + requiere + '"' : "") + ">" + escHTML(texto) + "</span>";
}

// Los textos traducidos traen un emoji al inicio; como el botón ya tiene su ícono, se quita
function sinEmojiInicial(texto) {
    return String(texto === undefined || texto === null ? "" : texto).replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, "");
}

function botonAgenda(clase, onclick, icono, texto, requiere) {
    return '<button type="button" class="ag-btn ' + clase + '"' + (requiere ? ' data-requiere="' + requiere + '"' : "") +
        ' onclick="' + onclick + '">' + (icono ? svgAgenda(icono) : "") + "<span>" + escHTML(icono ? sinEmojiInicial(texto) : texto) + "</span></button>";
}

function filaAgenda(c, paciente) {
    const nombre = (paciente && paciente.nombre) || "Paciente no identificado";
    const telefono = (paciente && paciente.telefono) || "";
    const cancelada = c.estado === "cancelada";
    const completada = c.estado === "completada";
    const confirmada = c.estado === "confirmada";
    const manana = esCitaManana(c.fecha);
    const medico = nombreMedico(c.medico_id);
    const color = colorAvatar(nombre);

    // ----- Etiquetas (chips) -----
    const chips = [];
    if (cancelada) chips.push(chipAgenda("ag-chip-red", etiquetaCancelada(c)));
    else if (confirmada) chips.push(chipAgenda("ag-chip-green", t("cita_confirmada_badge")));
    else if (!completada) chips.push(chipAgenda("ag-chip-gray", t("cita_pendiente_badge")));

    if (completada) {
        if (c.asistio === true) chips.push(chipAgenda("ag-chip-green", t("asistio_badge"), "asistencia"));
        else if (c.asistio === false) chips.push(chipAgenda("ag-chip-red", t("no_asistio_badge"), "asistencia"));
        else chips.push(chipAgenda("ag-chip-gray", t("sin_marcar_badge"), "asistencia"));
    }

    if (!cancelada) {
        const pago = (c.tipo_pago === "seguro" ? t("tipo_pago_seguro") : t("tipo_pago_particular")) +
            ((c.monto && puedeVerMontos) ? " — " + montoFormateado(c.monto) : "");
        chips.push(chipAgenda("ag-chip-indigo", pago, "cobros"));
        chips.push(c.cobrado
            ? chipAgenda("ag-chip-green", t("cobrado_badge"), "cobros")
            : chipAgenda("ag-chip-amber", t("pendiente_cobro_badge"), "cobros"));
        if (c.whatsapp_enviado) chips.push(chipAgenda("ag-chip-wa", t("whatsapp_ya_enviado_badge")));
        else if (manana && !completada) chips.push(chipAgenda("ag-chip-amber", t("whatsapp_badge_pendiente")));
        if (medico) chips.push(chipAgenda("ag-chip-violet", "👨‍⚕️ " + medico));
    }

    // ----- Botones -----
    const id = "'" + c.id + "'";
    const pagar = botonAgenda("ag-btn-pay", "marcarCobrado(" + id + ")", "cobro", t("marcar_cobrado_btn"), "cobros");
    let acciones = "";

    if (cancelada) {
        acciones = botonAgenda("ag-btn-danger", "eliminarCita(" + id + ")", "borrar", t("eliminar_de_lista_btn"));
    } else if (completada) {
        acciones =
            botonAgenda("ag-btn-ok", "marcarAsistencia(" + id + ", true)", "ok", t("asistio_btn"), "asistencia") +
            botonAgenda("ag-btn-no", "marcarAsistencia(" + id + ", false)", "no", t("no_asistio_btn"), "asistencia") +
            (c.cobrado ? "" : pagar);
    } else {
        const whatsapp = botonAgenda("ag-btn-wa",
            "enviarWhatsAppRecordatorio(" + id + ", " + jsStringParaOnclick(telefono) + ", " + jsStringParaOnclick(nombre) + ", " + jsStringParaOnclick(c.fecha) + ", " + jsStringParaOnclick(c.hora) + ")",
            "whatsapp", c.whatsapp_enviado ? t("whatsapp_reenviar_btn") : t("whatsapp_btn"));
        const editar = botonAgenda("",
            "editarCita(" + id + ", '" + c.paciente_id + "', " + jsStringParaOnclick(c.fecha) + ", " + jsStringParaOnclick(c.hora) + ", " + jsStringParaOnclick(c.hora_fin || "") + ", " + jsStringParaOnclick(c.motivo) + ")",
            "editar", t("editar_cita_btn") || "Editar");
        const cancelar = botonAgenda("ag-btn-danger", "eliminarCita(" + id + ")", "borrar", t("cancelar_cita_btn") || "Cancelar");
        const menu = (c.cobrado ? "" : pagar) + cancelar;
        const confirmarBtn = (c.estado === "programada")
            ? botonAgenda("ag-btn-ok", "confirmarCita(" + id + ")", "ok", t("confirmar_cita_btn"))
            : "";
        acciones = confirmarBtn + whatsapp + editar +
            '<details class="ag-more"><summary aria-label="' + escHTML(tl("ag_mas")) + '">⋯</summary><div class="ag-menu">' + menu + "</div></details>";
    }

    return '<div class="ag-row' + (cancelada ? " is-cancelada" : "") + (completada ? " is-completada" : "") + '">' +
        '<div class="ag-time"><strong>' + escHTML(formatearHora(c.hora)) + "</strong>" +
            (c.hora_fin ? "<span>– " + escHTML(formatearHora(c.hora_fin)) + "</span>" : "") + "</div>" +
        '<div class="ag-main">' +
            '<div class="ag-who"><span class="ag-avatar" style="background:' + color + "20; color:" + color + "; border-color:" + color + '40;">' + escHTML(iniciales(nombre)) + "</span>" +
            '<span class="ag-name">' + escHTML(nombre) + "</span></div>" +
            '<div class="ag-alerta">' + badgeAlergiaHTML(c.paciente_id) + "</div>" +
            (c.motivo ? '<div class="ag-motivo">' + escHTML(c.motivo) + "</div>" : "") +
            '<div class="ag-chips">' + chips.join("") + "</div>" +
        "</div>" +
        '<div class="ag-actions">' + acciones + "</div>" +
    "</div>";
}

function pintarAgenda() {
    if (!listaCitas) return;

    const hoyStr = fechaLocalISO(new Date());
    const diaSig = new Date();
    diaSig.setDate(diaSig.getDate() + 1);
    const mananaStr = fechaLocalISO(diaSig);

    const mapaPac = {};
    (agendaCache.pacientes || []).forEach(function (p) { mapaPac[Number(p.id)] = p; });

    // ----- Filtros -----
    const selMedico = document.getElementById("filtroMedicoAgenda");
    const medicoValor = selMedico ? selMedico.value : "";
    const inputBuscar = document.getElementById("agBuscar");
    const termino = quitarAcentos(inputBuscar ? inputBuscar.value.trim() : "");

    let citasFiltradas = agendaCache.citas || [];
    if (medicoValor) citasFiltradas = citasFiltradas.filter(function (c) { return c.medico_id === medicoValor; });
    if (termino) {
        citasFiltradas = citasFiltradas.filter(function (c) {
            const p = mapaPac[Number(c.paciente_id)];
            return quitarAcentos(p && p.nombre).indexOf(termino) !== -1 || quitarAcentos(c.motivo).indexOf(termino) !== -1;
        });
    }

    // ----- Reparto en Próximas / Anteriores / Canceladas -----
    const proximas = [], anteriores = [], canceladas = [];
    citasFiltradas.forEach(function (c) {
        if (c.estado === "cancelada") canceladas.push(c);
        else if (c.estado === "completada" || String(c.fecha) < hoyStr) anteriores.push(c);
        else proximas.push(c);
    });
    const clave = function (c) { return String(c.fecha) + " " + String(c.hora); };
    proximas.sort(function (a, b) { return clave(a).localeCompare(clave(b)); });
    anteriores.sort(function (a, b) { return clave(b).localeCompare(clave(a)); });
    canceladas.sort(function (a, b) { return clave(b).localeCompare(clave(a)); });

    const poner = function (id, n) { const el = document.getElementById(id); if (el) el.textContent = n; };
    poner("agCountProximas", proximas.length);
    poner("agCountAnteriores", anteriores.length);
    poner("agCountCanceladas", canceladas.length);

    // ----- Resumen: hoy y mañana (sin contar canceladas) -----
    const baseResumen = (agendaCache.citas || []).filter(function (c) { return c.estado !== "cancelada"; });
    const nHoy = baseResumen.filter(function (c) { return c.fecha === hoyStr; }).length;
    const nManana = baseResumen.filter(function (c) { return c.fecha === mananaStr; }).length;
    const resumen = document.getElementById("agResumen");
    if (resumen) {
        resumen.innerHTML =
            '<span class="ag-pill' + (nHoy ? " is-hoy" : "") + '"><b>' + nHoy + "</b> " + escHTML(tl("ag_hoy")) + "</span>" +
            '<span class="ag-pill"><b>' + nManana + "</b> " + escHTML(tl("ag_manana")) + "</span>";
    }

    const placeholder = tl("ag_buscar");
    if (inputBuscar && placeholder !== "ag_buscar") inputBuscar.placeholder = placeholder;

    // ----- Lista de la pestaña activa -----
    const listas = { proximas: proximas, anteriores: anteriores, canceladas: canceladas };
    const activa = listas[agendaVista] || proximas;
    listaCitas.innerHTML = "";

    if (agendaVista === "proximas") {
        const pendientesManana = proximas.filter(function (c) { return esCitaManana(c.fecha) && !c.whatsapp_enviado; });
        if (pendientesManana.length > 0) {
            listaCitas.insertAdjacentHTML("beforeend",
                '<div class="ag-aviso">⚠️ ' + escHTML(t("whatsapp_pendiente_banner").replace("{n}", pendientesManana.length)) + "</div>");
        }
    }

    if (!activa.length) {
        let msg;
        if (!(agendaCache.citas || []).length) msg = t("sin_citas");
        else if (termino || medicoValor) msg = tl("ag_sin_resultados");
        else msg = tl("ag_vacio_" + agendaVista);
        listaCitas.insertAdjacentHTML("beforeend", '<div class="ag-empty">' + escHTML(msg) + "</div>");
        return;
    }

    const limite = agendaVista === "proximas" ? Infinity : agendaLimite;
    const visibles = activa.slice(0, limite);

    const grupos = [];
    visibles.forEach(function (c) {
        let g = grupos[grupos.length - 1];
        if (!g || g.fecha !== c.fecha) { g = { fecha: c.fecha, items: [] }; grupos.push(g); }
        g.items.push(c);
    });

    let html = "";
    grupos.forEach(function (g) {
        const larga = etiquetaDiaLarga(g.fecha);
        const relativo = agendaVista === "proximas";
        const esHoy = relativo && g.fecha === hoyStr;
        const titulo = relativo && g.fecha === hoyStr ? tl("ag_hoy") : (relativo && g.fecha === mananaStr ? tl("ag_manana") : larga);
        const sub = titulo !== larga ? larga : "";
        html += '<div class="ag-day' + (esHoy ? " is-hoy" : "") + '"><h3>' + escHTML(titulo) + "</h3>" +
            (sub ? "<span>" + escHTML(sub) + "</span>" : "") +
            '<span class="ag-day-count">' + g.items.length + "</span></div>";
        g.items.forEach(function (c) { html += filaAgenda(c, mapaPac[Number(c.paciente_id)]); });
    });

    if (activa.length > visibles.length) {
        html += '<div class="ag-mas"><button type="button" class="ag-btn" onclick="mostrarMasAgenda()">' +
            escHTML(tl("ag_mostrar_mas")) + " (" + (activa.length - visibles.length) + ")</button></div>";
    }
    listaCitas.insertAdjacentHTML("beforeend", html);
}

function cambiarVistaAgenda(vista) {
    agendaVista = vista;
    agendaLimite = 50;
    document.querySelectorAll("#agTabs .ag-tab").forEach(function (b) {
        b.classList.toggle("active", b.dataset.vista === vista);
    });
    pintarAgenda();
}

function mostrarMasAgenda() {
    agendaLimite += 50;
    pintarAgenda();
}

// Cierra el menú "⋯" al tocar fuera de él
document.addEventListener("click", function (e) {
    document.querySelectorAll(".ag-more[open]").forEach(function (d) {
        if (!d.contains(e.target)) d.removeAttribute("open");
    });
});

// Quién canceló la cita (columna cancelada_por). Si la columna aún no existe o no se puede leer,
// las citas quedan con la etiqueta neutra "Cancelada" y todo lo demás sigue igual.
async function completarCanceladaPor(lista) {
    const canceladas = (lista || []).filter(c => c && c.estado === 'cancelada' && !c.cancelada_por);
    if (!canceladas.length) return lista;
    try {
        const { data, error } = await supabaseClient
            .from('citas')
            .select('id, cancelada_por')
            .eq('clinica_id', clinicaID)
            .in('id', canceladas.map(c => c.id));
        if (error || !data) return lista;
        const mapa = {};
        data.forEach(x => { mapa[String(x.id)] = x.cancelada_por; });
        canceladas.forEach(c => { c.cancelada_por = mapa[String(c.id)] || null; });
    } catch (_e) { /* se queda con la etiqueta neutra */ }
    return lista;
}

function etiquetaCancelada(c) {
    if (c && c.cancelada_por === "clinica") return t("cita_cancelada_clinica_badge");
    if (c && c.cancelada_por === "paciente") return t("cita_cancelada_badge");
    return t("cita_cancelada_generica_badge");
}

// Carga los datos y pinta. Los filtros y pestañas solo repintan (pintarAgenda), sin volver a pedir datos.
async function render() {
    if (window.Moneda) { try { await Moneda.listo; } catch (_e) { /* se muestra sin símbolo */ } }
    if (!listaCitas) return;

    await archivarCitasVencidas();

    const { data: citasCloud, error } = await supabaseClient
        .rpc('obtener_citas_agenda', { p_clinica_id: clinicaID });

    if (error) {
        console.error("Error cargando citas:", error);
        return;
    }

    const { data: pacientesData } = await supabaseClient
        .from('pacientes')
        .select('id, nombre, telefono')
        .eq('clinica_id', clinicaID);

    await completarCanceladaPor(citasCloud);
    agendaCache = { citas: citasCloud || [], pacientes: pacientesData || [] };
    pintarAgenda();
}

async function actualizarBadgeSolicitudes() {
    try {
        const { count, error } = await supabaseClient
            .from('citas')
            .select('id', { count: 'exact', head: true })
            .eq('clinica_id', clinicaID)
            .eq('estado', 'solicitud');

        if (error) throw error;

        const n = count || 0;
        const badgeSidebar = document.getElementById("badgeSolicitudes");
        const badgeBtn = document.getElementById("badgeSolicitudesBtn");
        [badgeSidebar, badgeBtn].forEach(badge => {
            if (!badge) return;
            if (n > 0) {
                badge.innerText = n;
                badge.style.display = "inline-block";
            } else {
                badge.style.display = "none";
            }
        });
    } catch (e) {
        console.warn("No se pudo actualizar el contador de solicitudes:", e);
    }
}

async function renderSolicitudes() {
    if (!listaSolicitudes) return;
    listaSolicitudes.innerHTML = "";

    const { data: solicitudes, error } = await supabaseClient
        .from('citas')
        .select('id, fecha, hora, hora_fin, paciente_id, motivo')
        .eq('clinica_id', clinicaID)
        .eq('estado', 'solicitud')
        .order('fecha', { ascending: true })
        .order('hora', { ascending: true });

    if (error) {
        console.error("Error cargando solicitudes:", error);
        return;
    }

    if (!solicitudes || solicitudes.length === 0) {
        listaSolicitudes.innerHTML = `<div class='card'><p style='text-align:center; opacity:0.6;'>${t("sin_solicitudes")}</p></div>`;
        return;
    }

    const idsPacientes = [...new Set(solicitudes.map(s => s.paciente_id))];
    const { data: pacientesData } = await supabaseClient
        .from('pacientes')
        .select('id, nombre, telefono, email')
        .in('id', idsPacientes);

    solicitudes.forEach((s) => {
        const paciente = pacientesData ? pacientesData.find(p => Number(p.id) === Number(s.paciente_id)) : null;
        const nombrePaciente = paciente ? paciente.nombre : "Paciente";
        const telefonoPaciente = paciente ? paciente.telefono : "";
        const emailPaciente = paciente ? paciente.email : "";

        const div = document.createElement("div");
        div.className = "appt-card";
        div.style.border = "2px solid #f59e0b";
        div.style.background = "rgba(245,158,11,0.06)";
        div.innerHTML = `
            <div class="appt-card-top">
                <div class="patient-identity">
                    <div class="patient-avatar" style="background:${colorAvatar(nombrePaciente)}20; color:${colorAvatar(nombrePaciente)}; border-color:${colorAvatar(nombrePaciente)}40;">
                        ${iniciales(nombrePaciente)}
                    </div>
                    <div>
                        <div class="patient-name">${nombrePaciente}</div>
                        <div style="display:flex; flex-direction:column; gap:4px; margin-top:4px; align-items:flex-start;">
                            ${badgeAlergiaHTML(s.paciente_id)}
                            <div class="appt-today-badge" style="background:rgba(245,158,11,0.15); color:#f59e0b; border-color:rgba(245,158,11,0.35);">${t("solicitud_origen_publico")}</div>
                        </div>
                    </div>
                </div>
            </div>

            <div class="appt-tags">
                <span class="appt-chip appt-chip-date">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
                    ${formatearFecha(s.fecha)}
                </span>
                <span class="appt-chip appt-chip-time">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>
                    ${formatearRangoHora(s.hora, s.hora_fin)}
                </span>
            </div>

            ${telefonoPaciente ? `<p class="appt-motivo">📞 ${telefonoPaciente}</p>` : ""}
            ${emailPaciente ? `<p class="appt-motivo">✉️ ${emailPaciente}</p>` : ""}
            ${s.motivo ? `<p class="appt-motivo">${escHTML(s.motivo)}</p>` : ""}

            <div class="patient-actions">
                <button type="button" class="btn-action" style="background:rgba(34,197,94,0.15); color:#22c55e; border-color:rgba(34,197,94,0.35);" onclick="aprobarSolicitud('${s.id}')">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
                    ${t("aprobar_btn")}
                </button>
                <button type="button" class="btn-action" style="background:rgba(245,158,11,0.15); color:#f59e0b; border-color:rgba(245,158,11,0.35);" onclick="reprogramarSolicitud('${s.id}')">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
                    ${t("reprogramar_btn")}
                </button>
            </div>
        `;
        listaSolicitudes.appendChild(div);
    });
}

async function aprobarSolicitud(id) {
    try {
        const { error } = await supabaseClient.functions.invoke("responder-solicitud", {
            body: { id: id, accion: "aprobar" }
        });

        if (error) throw error;

        if (typeof registrarAuditoria === "function") {
            registrarAuditoria("editar", "solicitud_cita", `Solicitud ${id} aprobada desde el software`);
        }

        alert(t("solicitud_aprobada_msg"));
        renderSolicitudes();
        actualizarBadgeSolicitudes();
    } catch (e) {
        console.error("Error al aprobar solicitud:", e);
        alert("Error al aprobar la solicitud.");
    }
}

async function reprogramarSolicitud(id) {
    if (!confirm(t("confirmar_rechazar_solicitud"))) return;

    try {
        const { error } = await supabaseClient.functions.invoke("responder-solicitud", {
            body: { id: id, accion: "reprogramar" }
        });

        if (error) throw error;

        if (typeof registrarAuditoria === "function") {
            registrarAuditoria("editar", "solicitud_cita", `Solicitud ${id} — se pidió reprogramar desde el software`);
        }

        alert(t("solicitud_rechazada_msg"));
        renderSolicitudes();
        actualizarBadgeSolicitudes();
    } catch (e) {
        console.error("Error al reprogramar solicitud:", e);
        alert("Error al procesar la solicitud.");
    }
}

let calFecha = new Date();
let calCitasDelMes = [];
let calPacientesMap = {};
let calDiaSeleccionado = null;

function nombresMeses() {
    const lang = localStorage.getItem("lang") || "es";
    const mapa = {
        es: ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"],
        en: ["January","February","March","April","May","June","July","August","September","October","November","December"],
        fr: ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"]
    };
    return mapa[lang] || mapa.es;
}

function nombresDiasCortos() {
    const lang = localStorage.getItem("lang") || "es";
    const mapa = {
        es: ["Dom","Lun","Mar","Mié","Jue","Vie","Sáb"],
        en: ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"],
        fr: ["Dim","Lun","Mar","Mer","Jeu","Ven","Sam"]
    };
    return mapa[lang] || mapa.es;
}

async function cargarCitasDelMes() {
    const anio = calFecha.getFullYear();
    const mes = calFecha.getMonth();
    const primerDia = fechaLocalISO(new Date(anio, mes, 1));
    const ultimoDia = fechaLocalISO(new Date(anio, mes + 1, 0));

    const { data: citasCloud, error } = await supabaseClient
        .from('citas')
        .select('id, fecha, hora, hora_fin, paciente_id, estado, motivo, whatsapp_enviado')
        .eq('clinica_id', clinicaID)
        .in('estado', ['programada', 'confirmada', 'cancelada', 'completada'])
        .gte('fecha', primerDia)
        .lte('fecha', ultimoDia)
        .order('hora', { ascending: true });

    if (error) {
        console.error("Error cargando citas del mes:", error);
        calCitasDelMes = [];
        return;
    }
    calCitasDelMes = citasCloud || [];
    await completarCanceladaPor(calCitasDelMes);

    const { data: pacientesData } = await supabaseClient
        .from('pacientes')
        .select('id, nombre, telefono')
        .eq('clinica_id', clinicaID);

    calPacientesMap = {};
    (pacientesData || []).forEach(p => { calPacientesMap[p.id] = { nombre: p.nombre, telefono: p.telefono }; });
}

function renderCalendario() {
    const grid = document.getElementById("calendarGrid");
    const label = document.getElementById("calendarMesLabel");
    if (!grid || !label) return;

    const anio = calFecha.getFullYear();
    const mes = calFecha.getMonth();
    label.textContent = `${nombresMeses()[mes]} ${anio}`;

    const primerDiaSemana = new Date(anio, mes, 1).getDay();
    const diasEnMes = new Date(anio, mes + 1, 0).getDate();
    const hoyStr = fechaLocalISO(new Date());

    const citasPorDia = {};
    calCitasDelMes.forEach(c => {
        if (!citasPorDia[c.fecha]) citasPorDia[c.fecha] = [];
        citasPorDia[c.fecha].push(c);
    });

    let html = "";
    nombresDiasCortos().forEach(d => {
        html += `<div class="calendar-day-header">${d}</div>`;
    });

    for (let i = 0; i < primerDiaSemana; i++) {
        html += `<div class="calendar-day calendar-day-empty"></div>`;
    }

    for (let dia = 1; dia <= diasEnMes; dia++) {
        const fechaStr = fechaLocalISO(new Date(anio, mes, dia));
        const esHoy = fechaStr === hoyStr;
        const esSeleccionado = fechaStr === calDiaSeleccionado;
        const citasDia = citasPorDia[fechaStr] || [];
        const maxVisible = 2;

        let chipsHtml = "";
        citasDia.slice(0, maxVisible).forEach(c => {
            const nombre = (calPacientesMap[c.paciente_id] && calPacientesMap[c.paciente_id].nombre) || "?";
            const esCancelada = c.estado === "cancelada";
            const esConfirmada = c.estado === "confirmada";
            const tieneAlergia = !!alergiasPorPaciente[c.paciente_id];
            const estiloChip = esCancelada
                ? ' style="background:rgba(239,68,68,0.25); color:#fca5a5; border:1px solid rgba(239,68,68,0.5);"'
                : esConfirmada
                    ? ' style="background:rgba(34,197,94,0.2); color:#86efac; border:1px solid rgba(34,197,94,0.4);"'
                    : '';
            const icono = esCancelada ? "❌ " : esConfirmada ? "✅ " : "";
            const iconoAlergia = tieneAlergia ? "⚠️ " : "";
            const tituloAlergia = tieneAlergia ? escHTML((alergiasPorPaciente[c.paciente_id] || []).join(' · ')) : '';
            chipsHtml += `<div class="calendar-appt-chip"${estiloChip} title="${tituloAlergia}">${iconoAlergia}${icono}${formatearHora(c.hora)} · ${nombre.split(" ")[0]}</div>`;
        });
        if (citasDia.length > maxVisible) {
            chipsHtml += `<div class="calendar-more-badge">+${citasDia.length - maxVisible} ${t("calendario_mas") || "más"}</div>`;
        }

        html += `
            <div class="calendar-day ${esHoy ? "calendar-day-today" : ""} ${esSeleccionado ? "calendar-day-selected" : ""}" onclick="seleccionarDiaCalendario('${fechaStr}')">
                <div class="calendar-day-number">${dia}</div>
                <div class="calendar-day-chips">${chipsHtml}</div>
            </div>
        `;
    }

    grid.innerHTML = html;
    renderDetalleDiaSeleccionado(citasPorDia);
}

function renderDetalleDiaSeleccionado(citasPorDia) {
    const panel = document.getElementById("calendarDetallePanel");
    if (!panel) return;

    if (!calDiaSeleccionado) {
        panel.innerHTML = `<p style="text-align:center; opacity:0.5; padding:20px;">${t("calendario_selecciona_dia") || "Selecciona un día para ver las citas"}</p>`;
        return;
    }

    const citasDia = (citasPorDia || {})[calDiaSeleccionado] || calCitasDelMes.filter(c => c.fecha === calDiaSeleccionado);

    if (citasDia.length === 0) {
        panel.innerHTML = `
            <div class="calendar-detalle-header">${formatearFecha(calDiaSeleccionado)}</div>
            <p style="text-align:center; opacity:0.5; padding:20px 0;">${t("sin_citas")}</p>
        `;
        return;
    }

    let html = `<div class="calendar-detalle-header">${formatearFecha(calDiaSeleccionado)}</div>`;
    citasDia.forEach(c => {
        const entradaPaciente = calPacientesMap[c.paciente_id];
        const nombre = (entradaPaciente && entradaPaciente.nombre) || "?";
        const telefonoPaciente = (entradaPaciente && entradaPaciente.telefono) || "";
        const confirmada = c.estado === "confirmada";
        const cancelada = c.estado === "cancelada";
        html += `
            <div class="appt-card" style="margin-bottom:10px; ${cancelada ? 'border:2px solid #ef4444; background:rgba(239,68,68,0.06);' : ''}">
                <div class="appt-card-top">
                    <div class="patient-identity">
                        <div class="patient-avatar" style="background:${colorAvatar(nombre)}20; color:${colorAvatar(nombre)}; border-color:${colorAvatar(nombre)}40;">
                            ${iniciales(nombre)}
                        </div>
                        <div>
                            <div class="patient-name">${nombre}</div>
                            <div style="display:flex; flex-direction:column; gap:4px; margin-top:4px; align-items:flex-start;">
                                ${badgeAlergiaHTML(c.paciente_id)}
                                ${confirmada ? `<div class="appt-today-badge" style="background:rgba(34,197,94,0.15); color:#22c55e; border-color:rgba(34,197,94,0.3);">${t("cita_confirmada_badge")}</div>` : ""}
                                ${cancelada ? `<div class="appt-today-badge" style="background:rgba(239,68,68,0.18); color:#ef4444; border-color:rgba(239,68,68,0.4); font-weight:bold;">${etiquetaCancelada(c)}</div>` : ""}
                                ${!confirmada && !cancelada ? `<div class="appt-today-badge" style="background:rgba(148,163,184,0.15); color:#94a3b8; border-color:rgba(148,163,184,0.3);">${t("cita_pendiente_badge")}</div>` : ""}
                                ${!cancelada && c.whatsapp_enviado ? `<div class="appt-today-badge" style="background:rgba(37,211,102,0.15); color:#25d366; border-color:rgba(37,211,102,0.35);">${t("whatsapp_ya_enviado_badge")}</div>` : ""}
                                ${!cancelada && esCitaManana(c.fecha) && !c.whatsapp_enviado ? `<div class="appt-today-badge" style="background:rgba(245,158,11,0.15); color:#f59e0b; border-color:rgba(245,158,11,0.35);">${t("whatsapp_badge_pendiente")}</div>` : ""}
                            </div>
                        </div>
                    </div>
                </div>
                <div class="appt-tags">
                    <span class="appt-chip appt-chip-time">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>
                        ${formatearRangoHora(c.hora, c.hora_fin)}
                    </span>
                </div>
                ${c.motivo ? `<p class="appt-motivo">${escHTML(c.motivo)}</p>` : ""}
                <div class="patient-actions">
                    ${!cancelada ? `
                    <button type="button" class="btn-action" style="background:rgba(37,211,102,0.15); color:#25d366; border-color:rgba(37,211,102,0.35);" onclick="enviarWhatsAppRecordatorio('${c.id}', '${telefonoPaciente}', ${jsStringParaOnclick(nombre)}, '${c.fecha}', '${c.hora}')">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
                        ${c.whatsapp_enviado ? t("whatsapp_reenviar_btn") : t("whatsapp_btn")}
                    </button>` : ""}
                    ${!cancelada ? `
                    <button type="button" class="btn-action" onclick="editarCita('${c.id}', '${c.paciente_id}', '${c.fecha}', '${c.hora}', '${c.hora_fin || ''}', ${jsStringParaOnclick(c.motivo)})">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4Z"/></svg>
                        ${t("editar_cita_btn") || "Editar"}
                    </button>` : ""}
                    <button type="button" class="btn-action btn-action-danger" onclick="eliminarCitaDesdeCalendario('${c.id}')">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
                        ${cancelada ? t("eliminar_de_lista_btn") : (t("cancelar_cita_btn") || "Cancelar")}
                    </button>
                </div>
            </div>
        `;
    });
    panel.innerHTML = html;
}

async function seleccionarDiaCalendario(fechaStr) {
    calDiaSeleccionado = fechaStr;
    await renderCalendario();
    const panel = document.getElementById("calendarDetallePanel");
    if (panel) {
        panel.scrollIntoView({ behavior: "smooth", block: "start" });
    }
}

async function eliminarCitaDesdeCalendario(id) {
    const citaActual = calCitasDelMes.find(c => String(c.id) === String(id));
    const yaEstaCancelada = citaActual && citaActual.estado === 'cancelada';

    if (yaEstaCancelada) {
        if (!confirm("¿Deseas quitar esta cita de la lista permanentemente? Esto no se puede deshacer.")) return;
        const { error } = await supabaseClient.from('citas').delete().eq('id', id);
        if (error) { alert("No se pudo eliminar la cita."); return; }
        if (typeof registrarAuditoria === "function") {
            registrarAuditoria("eliminar", "cita", "Cita eliminada de la lista desde el calendario");
        }
    } else {
        if (!confirm("¿Deseas cancelar esta cita?")) return;
        const { error } = await supabaseClient.from('citas').update({ estado: 'cancelada' }).eq('id', id);
        if (error) { alert("No se pudo cancelar la cita."); return; }
        if (typeof registrarAuditoria === "function") {
            registrarAuditoria("editar", "cita", "Cita cancelada desde el calendario");
        }
    }
    await cargarCitasDelMes();
    renderCalendario();
}

async function mesAnterior() {
    calFecha = new Date(calFecha.getFullYear(), calFecha.getMonth() - 1, 1);
    calDiaSeleccionado = null;
    await cargarCitasDelMes();
    renderCalendario();
}

async function mesSiguiente() {
    calFecha = new Date(calFecha.getFullYear(), calFecha.getMonth() + 1, 1);
    calDiaSeleccionado = null;
    await cargarCitasDelMes();
    renderCalendario();
}

async function irHoyCalendario() {
    calFecha = new Date();
    calDiaSeleccionado = fechaLocalISO(new Date());
    await cargarCitasDelMes();
    renderCalendario();
}

async function abrirCalendario() {
    if (seccionForm) seccionForm.style.display = "none";
    if (seccionVer) seccionVer.style.display = "none";
    if (seccionCal) seccionCal.style.display = "block";
    if (titulo) titulo.innerText = t("calendario_titulo") || "Calendario";
    await cargarCitasDelMes();
    renderCalendario();
}

function retraducirContenidoDinamico() {
    if (seccionCal && seccionCal.style.display === "block") {
        renderCalendario();
        if (titulo) titulo.innerText = t("calendario_titulo");
    } else if (seccionSolicitudes && seccionSolicitudes.style.display === "block") {
        renderSolicitudes();
        if (titulo) titulo.innerText = t("solicitudes_pendientes_titulo");
    } else if (seccionForm && seccionForm.style.display === "block") {
        if (titulo) titulo.innerText = editandoCitaId ? t("editar_cita_titulo") : t("titulo_agendar_cita");
        const btnConfirmar = document.querySelector('[onclick="agregarCita()"]');
        if (btnConfirmar) btnConfirmar.innerText = editandoCitaId ? t("actualizar_cita") : t("confirmar_agendar");
        inicializarSlidersHora();
        establecerHoraSlider(inputHora.value);
        establecerHoraFinSlider(document.getElementById("horaFin") ? document.getElementById("horaFin").value : "");
    } else {
        render();
        if (titulo) titulo.innerText = t("titulo_ver_agenda");
    }
}

async function agregarCita() {
    const paciente_id = selectPaciente.value;
    const fecha = inputFecha.value;
    const hora = inputHora.value;
    const horaFin = document.getElementById("horaFin") ? document.getElementById("horaFin").value : "";
    const motivo = inputMotivo ? inputMotivo.value.trim() : "";
    const tipoPago = document.getElementById("tipoPago") ? document.getElementById("tipoPago").value : "particular";
    const montoInput = document.getElementById("monto");
    const monto = montoInput && montoInput.value !== "" ? parseFloat(montoInput.value) : null;
    const cobrado = document.getElementById("cobrado") ? document.getElementById("cobrado").checked : false;
    const medicoSelect = document.getElementById("medicoSelect");
    const medicoId = medicoSelect && medicoSelect.value ? medicoSelect.value : null;

    if (!paciente_id || !fecha || !hora || !horaFin) {
        return alert("Completa todos los campos (incluyendo hora de fin) para agendar.");
    }

    if (horaAMinutos(horaFin) <= horaAMinutos(hora)) {
        return alert("La hora de fin debe ser después de la hora de inicio.");
    }

    try {
        const { data: citasDelDia, error: errorChoque } = await supabaseClient
            .from('citas')
            .select('id, hora, hora_fin, motivo, paciente_id')
            .eq('clinica_id', clinicaID)
            .eq('fecha', fecha)
            .in('estado', ['programada', 'confirmada', 'solicitud']);

        if (!errorChoque && citasDelDia) {
            const otraCita = buscarChoqueDeRango(hora, horaFin, citasDelDia, editandoCitaId);
            if (otraCita) {
                const { data: pacData } = await supabaseClient
                    .from('pacientes')
                    .select('nombre')
                    .eq('id', otraCita.paciente_id)
                    .maybeSingle();
                const nombreOcupante = pacData ? pacData.nombre : "otro paciente";
                const rango = formatearRangoHora(otraCita.hora, otraCita.hora_fin);
                const continuar = confirm(
                    `⚠️ Ya existe una cita de ${rango} el ${fecha} con ${nombreOcupante}${otraCita.motivo ? ` (${otraCita.motivo})` : ""}.\n\n¿Deseas agendar de todas formas en este horario?`
                );
                if (!continuar) return;
            }
        }
    } catch (e) {
        console.warn("No se pudo verificar choques de horario:", e);
    }

    const nombrePacienteSel = selectPaciente.options[selectPaciente.selectedIndex]
        ? selectPaciente.options[selectPaciente.selectedIndex].text
        : "";

    const datosCita = {
        paciente_id: Number(paciente_id),
        fecha: fecha,
        hora: hora,
        hora_fin: horaFin,
        motivo: motivo || null,
        tipo_pago: tipoPago,
        monto: monto,
        cobrado: cobrado,
        medico_id: medicoId,
        clinica_id: clinicaID
    };

    try {
        if (editandoCitaId) {
            const { error } = await supabaseClient
                .from('citas')
                .update(datosCita)
                .eq('id', editandoCitaId);

            if (error) throw error;

            if (typeof registrarAuditoria === "function") {
                registrarAuditoria("editar", "cita", `${nombrePacienteSel} — ${fecha} ${hora}`);
            }

            alert("✅ Cita actualizada con éxito.");
            editandoCitaId = null;
        } else {
            datosCita.estado = 'programada';
            const { error } = await supabaseClient
                .from('citas')
                .insert([datosCita]);

            if (error) throw error;

            if (typeof registrarAuditoria === "function") {
                registrarAuditoria("crear", "cita", `${nombrePacienteSel} — ${fecha} ${hora}`);
            }

            alert("✅ Cita agendada con éxito en la nube.");
        }

        inputFecha.value = "";
        inputHora.value = "";
        selectPaciente.value = "";
        if (inputMotivo) inputMotivo.value = "";
        const horaFinInput = document.getElementById("horaFin");
        if (horaFinInput) horaFinInput.value = "";
        const tipoPagoSelect = document.getElementById("tipoPago");
        if (tipoPagoSelect) tipoPagoSelect.value = "particular";
        const montoInputReset = document.getElementById("monto");
        if (montoInputReset) montoInputReset.value = "";
        const cobradoCheckbox = document.getElementById("cobrado");
        if (cobradoCheckbox) cobradoCheckbox.checked = false;
        const medicoSelectReset = document.getElementById("medicoSelect");
        if (medicoSelectReset) medicoSelectReset.value = "";
        poblarSelectoresFecha();
        citasDelDiaSeleccionado = [];
        mapaPacientesDia = {};
        cambiarVista('ver');

    } catch (error) {
        console.error("Error al agendar:", error);
        alert("Error al conectar con el servidor.");
    }
}

async function editarCita(id, pacienteId, fecha, hora, horaFin, motivo) {
    editandoCitaId = id;
    selectPaciente.value = pacienteId;
    establecerSelectsFecha(fecha);
    if (inputMotivo) inputMotivo.value = motivo || "";
    cambiarVista('nuevo');
    cargarResumenDia().then(() => {
        setTimeout(() => {
            inicializarSlidersHora();
            establecerHoraSlider(hora);
            establecerHoraFinSlider(horaFin);
        }, 50);
    });

    try {
        const { data } = await supabaseClient
            .from('citas')
            .select('tipo_pago, monto, cobrado, medico_id')
            .eq('id', id)
            .maybeSingle();

        const tipoPagoSelect = document.getElementById("tipoPago");
        const montoInput = document.getElementById("monto");
        const cobradoCheckbox = document.getElementById("cobrado");
        const medicoSelect = document.getElementById("medicoSelect");

        if (tipoPagoSelect) tipoPagoSelect.value = (data && data.tipo_pago) || "particular";
        if (montoInput) montoInput.value = (data && data.monto !== null && data.monto !== undefined) ? data.monto : "";
        if (cobradoCheckbox) cobradoCheckbox.checked = !!(data && data.cobrado);
        if (medicoSelect) medicoSelect.value = (data && data.medico_id) || "";
    } catch (e) {
        console.warn("No se pudo cargar info de pago de la cita:", e);
    }
}

// Nunca debe dejar la agenda en blanco si moneda.js no cargó: en ese caso muestra solo el número.
function montoFormateado(valor) {
    if (window.Moneda && typeof Moneda.formato === "function") return Moneda.formato(valor);
    const n = Number(valor);
    return (Number.isFinite(n) ? n : 0).toFixed(2);
}

async function confirmarCita(id) {
    try {
        const { error } = await supabaseClient
            .from('citas')
            .update({ estado: 'confirmada' })
            .eq('id', id)
            .eq('estado', 'programada');

        if (error) throw error;

        if (typeof registrarAuditoria === "function") {
            registrarAuditoria("editar", "confirmar_cita", `Cita ${id} confirmada manualmente`);
        }

        render();
    } catch (e) {
        console.error("Error al confirmar cita:", e);
        alert(t("confirmar_cita_error"));
    }
}

async function marcarCobrado(id) {
    try {
        const { error } = await supabaseClient
            .from('citas')
            .update({ cobrado: true })
            .eq('id', id);

        if (error) throw error;

        if (typeof registrarAuditoria === "function") {
            registrarAuditoria("editar", "cobro_cita", `Cita ${id} marcada como cobrada`);
        }

        render();
    } catch (e) {
        console.error("Error al marcar cobrado:", e);
        alert("No se pudo marcar como cobrado.");
    }
}

async function marcarAsistencia(id, asistio) {
    try {
        const { error } = await supabaseClient
            .from('citas')
            .update({ asistio: asistio })
            .eq('id', id);

        if (error) throw error;

        if (typeof registrarAuditoria === "function") {
            registrarAuditoria("editar", "asistencia_cita", `Cita ${id} marcada como: ${asistio ? "asistió" : "no asistió"}`);
        }

        render();
    } catch (e) {
        console.error("Error al marcar asistencia:", e);
        alert("No se pudo guardar la asistencia.");
    }
}

async function eliminarCita(id) {
    try {
        const { data: citaActual } = await supabaseClient
            .from('citas')
            .select('estado')
            .eq('id', id)
            .maybeSingle();

        const yaEstaCancelada = citaActual && citaActual.estado === 'cancelada';

        if (yaEstaCancelada) {
            if (!confirm("¿Deseas quitar esta cita de la lista permanentemente? Esto no se puede deshacer.")) return;
            const { error } = await supabaseClient.from('citas').delete().eq('id', id);
            if (error) { alert("No se pudo eliminar la cita."); return; }
            if (typeof registrarAuditoria === "function") {
                registrarAuditoria("eliminar", "cita", "Cita eliminada de la lista");
            }
        } else {
            if (!confirm("¿Deseas cancelar esta cita?")) return;
            const { error } = await supabaseClient.from('citas').update({ estado: 'cancelada' }).eq('id', id);
            if (error) { alert("No se pudo cancelar la cita."); return; }
            if (typeof registrarAuditoria === "function") {
                registrarAuditoria("editar", "cita", "Cita cancelada");
            }
        }
        render();
    } catch (e) {
        console.error("Error al procesar la cancelación:", e);
        alert("Ocurrió un error.");
    }
}

function cambiarVista(modo) {
    if (modo === 'calendario') {
        if(seccionForm) seccionForm.style.display = "none";
        if(seccionVer) seccionVer.style.display = "none";
        if(seccionSolicitudes) seccionSolicitudes.style.display = "none";
        abrirCalendario();
        return;
    }

    if (modo === 'solicitudes') {
        if(seccionForm) seccionForm.style.display = "none";
        if(seccionVer) seccionVer.style.display = "none";
        if(seccionCal) seccionCal.style.display = "none";
        if(seccionSolicitudes) seccionSolicitudes.style.display = "block";
        if(titulo) titulo.innerText = t("solicitudes_pendientes_titulo");
        renderSolicitudes();
        return;
    }

    if (seccionCal) seccionCal.style.display = "none";
    if (seccionSolicitudes) seccionSolicitudes.style.display = "none";

    if (modo === 'nuevo') {
        if(seccionForm) seccionForm.style.display = "block";
        if(seccionVer) seccionVer.style.display = "none";
        if(titulo) titulo.innerText = editandoCitaId ? t("editar_cita_titulo") : t("titulo_agendar_cita");

        const btnConfirmar = document.querySelector('[onclick="agregarCita()"]');
        if (btnConfirmar) btnConfirmar.innerText = editandoCitaId ? t("actualizar_cita") : t("confirmar_agendar");

        inicializarSlidersHora();
        if (!editandoCitaId) {
            poblarSelectoresFecha();
            establecerHoraSlider("");
            establecerHoraFinSlider("");
            citasDelDiaSeleccionado = [];
            mapaPacientesDia = {};
            const panel = document.getElementById("panelResumenDia");
            if (panel) panel.innerHTML = "";
        }
    } else {
        editandoCitaId = null;
        if(seccionForm) seccionForm.style.display = "none";
        if(seccionVer) seccionVer.style.display = "block";
        if(titulo) titulo.innerText = t("titulo_ver_agenda");
        render();
    }
}

function volver() {
    window.location.href = "dashboard.html";
}

async function inicializarVistaCitas() {
    const params = new URLSearchParams(window.location.search);
    const modo = params.get("mode");
    await cargarPacientes();
    await cargarCodigoTelClinica();
    await cargarMedicos();
    await cargarAlergiasClinica();

    const wrapperMonto = document.getElementById("wrapperMonto");
    if (wrapperMonto && !puedeVerMontos) {
        wrapperMonto.style.display = "none";
    }

    poblarSelectoresFecha();
    const selDia = document.getElementById("fechaDia");
    const selMes = document.getElementById("fechaMes");
    const selAnio = document.getElementById("fechaAnio");
    if (selDia) selDia.addEventListener("change", actualizarFechaCombinada);
    if (selMes) selMes.addEventListener("change", () => { actualizarDiasDisponibles(); actualizarFechaCombinada(); });
    if (selAnio) selAnio.addEventListener("change", () => { actualizarDiasDisponibles(); actualizarFechaCombinada(); });

    if (inputFecha) {
        inputFecha.addEventListener("change", cargarResumenDia);
    }

    if (modo === 'nuevo') {
        cambiarVista('nuevo');
    } else if (modo === 'calendario') {
        cambiarVista('calendario');
    } else if (modo === 'solicitudes') {
        cambiarVista('solicitudes');
    } else {
        cambiarVista('ver');
    }

    actualizarBadgeSolicitudes();
}

inicializarVistaCitas();


// Muestra la moneda junto al campo "Monto" del formulario de citas
if (window.Moneda) {
    const etiquetarMonto = function () {
        const e = document.getElementById("monedaEtiqueta");
        if (e && Moneda.codigo()) e.textContent = "· " + Moneda.codigo();
    };
    Moneda.listo.then(etiquetarMonto);
    document.addEventListener("moneda-actualizada", etiquetarMonto);
}
