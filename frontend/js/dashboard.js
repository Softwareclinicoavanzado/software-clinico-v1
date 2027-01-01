async function actualizarEstadisticas(clinicaID) {
    const totalPacientesElem = document.getElementById("totalPacientes");
    const pacientesNuevosElem = document.getElementById("pacientesNuevosMes");
    const citasHoyElem = document.getElementById("citasHoy");
    const citasSemanaElem = document.getElementById("citasSemana");
    try {
        const hoy = new Date();
        const hoyStr = hoy.toISOString().split("T")[0];
        const en7dias = new Date(hoy);
        en7dias.setDate(en7dias.getDate() + 7);
        const en7diasStr = en7dias.toISOString().split("T")[0];
        const inicioMes = new Date(hoy.getFullYear(), hoy.getMonth(), 1).toISOString();
        const { count: totalPacientes } = await supabaseClient
            .from('pacientes')
            .select('id', { count: 'exact', head: true })
            .eq('clinica_id', clinicaID);
        const { count: nuevosMes } = await supabaseClient
            .from('pacientes')
            .select('id', { count: 'exact', head: true })
            .eq('clinica_id', clinicaID)
            .gte('creado', inicioMes);
        const { count: citasHoy } = await supabaseClient
            .from('citas')
            .select('id', { count: 'exact', head: true })
            .eq('clinica_id', clinicaID)
            .eq('estado', 'programada')
            .eq('fecha', hoyStr);
        const { count: citasSemana } = await supabaseClient
            .from('citas')
            .select('id', { count: 'exact', head: true })
            .eq('clinica_id', clinicaID)
            .eq('estado', 'programada')
            .gte('fecha', hoyStr)
            .lte('fecha', en7diasStr);
        if (totalPacientesElem) totalPacientesElem.innerText = totalPacientes ?? 0;
        if (pacientesNuevosElem) pacientesNuevosElem.innerText = nuevosMes ?? 0;
        if (citasHoyElem) citasHoyElem.innerText = citasHoy ?? 0;
        if (citasSemanaElem) citasSemanaElem.innerText = citasSemana ?? 0;
        console.log("📊 Estadísticas del dashboard actualizadas");
    } catch (error) {
        console.error("Error al calcular estadísticas:", error);
        try {
            const pacLocal = JSON.parse(localStorage.getItem(`pacientes_${clinicaID}`)) || [];
            const citLocal = JSON.parse(localStorage.getItem(`citas_${clinicaID}`)) || [];
            if (totalPacientesElem) totalPacientesElem.innerText = pacLocal.length;
            if (citasHoyElem) citasHoyElem.innerText = "-";
            if (citasSemanaElem) citasSemanaElem.innerText = citLocal.length;
            if (pacientesNuevosElem) pacientesNuevosElem.innerText = "-";
        } catch (e2) {
            console.warn("No se pudo aplicar fallback de estadísticas:", e2);
        }
    }
}

/* =========================================================
   AVISO DISCRETO: citas de mañana sin WhatsApp enviado
   Solo se muestra si hay al menos 1 pendiente. No afecta
   ninguna otra parte del dashboard.
========================================================= */
let citasPendientesWhatsappManana = 0;

async function cargarWidgetWhatsappPendiente(clinicaID) {
    const widget = document.getElementById("whatsappPendienteWidget");
    const texto = document.getElementById("whatsappPendienteTexto");
    if (!widget || !texto) return;

    try {
        const manana = new Date();
        manana.setDate(manana.getDate() + 1);
        const y = manana.getFullYear();
        const m = String(manana.getMonth() + 1).padStart(2, "0");
        const d = String(manana.getDate()).padStart(2, "0");
        const mananaStr = `${y}-${m}-${d}`;

        const { count, error } = await supabaseClient
            .from('citas')
            .select('id', { count: 'exact', head: true })
            .eq('clinica_id', clinicaID)
            .eq('fecha', mananaStr)
            .eq('whatsapp_enviado', false)
            .in('estado', ['programada', 'confirmada']);

        if (error) throw error;

        citasPendientesWhatsappManana = count || 0;

        if (citasPendientesWhatsappManana > 0) {
            texto.innerText = t("whatsapp_pendiente_banner").replace("{n}", citasPendientesWhatsappManana);
            widget.style.display = "block";
        } else {
            widget.style.display = "none";
        }
    } catch (e) {
        console.warn("No se pudo cargar el aviso de WhatsApp pendiente:", e);
    }
}

/* =========================================================
   TASA DE ASISTENCIA DEL MES
========================================================= */
async function cargarWidgetAsistencia(clinicaID) {
    const widget = document.getElementById("asistenciaWidget");
    if (!widget) return;

    try {
        const hoy = new Date();
        const inicioMes = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
        const y = inicioMes.getFullYear();
        const m = String(inicioMes.getMonth() + 1).padStart(2, "0");
        const d = String(inicioMes.getDate()).padStart(2, "0");
        const inicioMesStr = `${y}-${m}-${d}`;

        const hoyY = hoy.getFullYear();
        const hoyM = String(hoy.getMonth() + 1).padStart(2, "0");
        const hoyD = String(hoy.getDate()).padStart(2, "0");
        const hoyStr = `${hoyY}-${hoyM}-${hoyD}`;

        const { data: citasMes, error } = await supabaseClient
            .from('citas')
            .select('asistio')
            .eq('clinica_id', clinicaID)
            .eq('estado', 'completada')
            .gte('fecha', inicioMesStr)
            .lte('fecha', hoyStr);

        if (error) throw error;

        const total = (citasMes || []).length;
        if (total === 0) {
            widget.style.display = "none";
            return;
        }

        const asistieron = citasMes.filter(c => c.asistio === true).length;
        const noShows = citasMes.filter(c => c.asistio === false).length;
        const sinMarcar = citasMes.filter(c => c.asistio === null || c.asistio === undefined).length;
        const marcadas = asistieron + noShows;
        const tasa = marcadas > 0 ? Math.round((asistieron / marcadas) * 100) : 0;

        const tasaElem = document.getElementById("asistenciaTasa");
        const noShowsElem = document.getElementById("asistenciaNoShows");
        const sinMarcarElem = document.getElementById("asistenciaSinMarcar");
        if (tasaElem) tasaElem.innerText = marcadas > 0 ? `${tasa}%` : "--%";
        if (noShowsElem) noShowsElem.innerText = noShows;
        if (sinMarcarElem) sinMarcarElem.innerText = sinMarcar;

        widget.style.display = "block";
    } catch (e) {
        console.warn("No se pudo cargar la tasa de asistencia:", e);
    }
}

/* =========================================================
   CONTADOR DE SOLICITUDES PENDIENTES (badge en el sidebar)
========================================================= */
async function actualizarBadgeSolicitudesDashboard(clinicaID) {
    const badge = document.getElementById("badgeSolicitudesDashboard");
    if (!badge) return;

    try {
        const { count, error } = await supabaseClient
            .from('citas')
            .select('id', { count: 'exact', head: true })
            .eq('clinica_id', clinicaID)
            .eq('estado', 'solicitud');

        if (error) throw error;

        const n = count || 0;
        if (n > 0) {
            badge.innerText = n;
            badge.style.display = "inline-block";
        } else {
            badge.style.display = "none";
        }
    } catch (e) {
        console.warn("No se pudo cargar el contador de solicitudes:", e);
    }
}

/* =========================================================
   RESUMEN DE COBROS DEL MES
========================================================= */
async function cargarWidgetCobros(clinicaID) {
    const widget = document.getElementById("cobrosWidget");
    if (!widget) return;

    try {
        const hoy = new Date();
        const inicioMes = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
        const y = inicioMes.getFullYear();
        const m = String(inicioMes.getMonth() + 1).padStart(2, "0");
        const d = String(inicioMes.getDate()).padStart(2, "0");
        const inicioMesStr = `${y}-${m}-${d}`;

        const { data: citasMes, error } = await supabaseClient
            .rpc('obtener_citas_agenda', { p_clinica_id: clinicaID });

        if (error) throw error;

        const citasDelMesFiltradas = (citasMes || []).filter(c =>
            c.fecha >= inicioMesStr && c.estado !== 'cancelada'
        );

        const total = citasDelMesFiltradas.length;
        if (total === 0) {
            widget.style.display = "none";
            return;
        }

        let totalCobrado = 0;
        let totalPendiente = 0;
        let cantidadPendiente = 0;

        citasDelMesFiltradas.forEach(c => {
            const monto = Number(c.monto) || 0;
            if (c.cobrado) {
                totalCobrado += monto;
            } else {
                totalPendiente += monto;
                cantidadPendiente++;
            }
        });

        const cobradoElem = document.getElementById("cobrosCobrado");
        const pendienteElem = document.getElementById("cobrosPendiente");
        const cantidadElem = document.getElementById("cobrosCantidadPendiente");
        if (window.Moneda) await Moneda.listo;
        if (cobradoElem) cobradoElem.innerText = window.Moneda ? Moneda.formato(totalCobrado) : totalCobrado.toFixed(2);
        if (pendienteElem) pendienteElem.innerText = window.Moneda ? Moneda.formato(totalPendiente) : totalPendiente.toFixed(2);
        if (cantidadElem) cantidadElem.innerText = cantidadPendiente;

        widget.style.display = "block";
    } catch (e) {
        console.warn("No se pudo cargar el resumen de cobros:", e);
    }
}

function retraducirContenidoDinamico() {
    const clinicaElem = document.getElementById("clinica");
    const usuarioElem = document.getElementById("usuarioInfo");
    const usuario = localStorage.getItem("usuario");
    const clinicaNombre = localStorage.getItem("clinicaNombre");
    const rol = localStorage.getItem("rol") || "";
    if (clinicaElem) clinicaElem.innerText = clinicaNombre ? `${t("bienvenido_a")} ${clinicaNombre}` : "ClinicOS";
    if (usuarioElem) usuarioElem.innerText = `${usuario || ""} · ${t("rol_prefix")}: ${rol.toUpperCase()}`;

    const textoWhatsapp = document.getElementById("whatsappPendienteTexto");
    if (textoWhatsapp && citasPendientesWhatsappManana > 0) {
        textoWhatsapp.innerText = t("whatsapp_pendiente_banner").replace("{n}", citasPendientesWhatsappManana);
    }
}

document.addEventListener("DOMContentLoaded", () => {
    const clinicaID = localStorage.getItem("clinicaID");
    const rol = localStorage.getItem("rol");
    if (!clinicaID || !rol) {
        window.location.replace("index.html");
        return;
    }
    retraducirContenidoDinamico();
    if (rol === "admin") {
        const cardUsuarios = document.getElementById("cardUsuarios");
        const cardAuditoria = document.getElementById("cardAuditoria");
        if (cardUsuarios) cardUsuarios.style.display = "flex";
        if (cardAuditoria) cardAuditoria.style.display = "flex";
    }
    actualizarEstadisticas(clinicaID);
    cargarWidgetWhatsappPendiente(clinicaID);
    cargarWidgetAsistencia(clinicaID);
    if (rol === "admin" || rol === "doctor") {
        cargarWidgetCobros(clinicaID);
    }
    actualizarBadgeSolicitudesDashboard(clinicaID);
});
