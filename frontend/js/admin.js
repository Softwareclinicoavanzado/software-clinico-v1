/* =============================================
   PANEL DE LA PLATAFORMA | ClinicOS
   Toda la información viene de la Edge Function "admin-plataforma",
   que exige sesión iniciada Y estar en la tabla plataforma_admins.
   Esta página no guarda ninguna llave secreta.
============================================= */
(function () {
  "use strict";

  const LIMITES = { esencial: 2, profesional: 4, equipo: 10, hospital: null };
  const NOMBRE_PLAN = { esencial: "Esencial", profesional: "Profesional", equipo: "Equipo", hospital: "Hospital" };
  const NOMBRE_REGION = { latam: "LatAm", usa: "USA", europa: "Europa" };
  const NOMBRE_ESTADO = { prueba: "En prueba", activa: "Activa", suspendida: "Suspendida" };
  // Precios de lista por mes (reglas de negocio). Europa en EUR, el resto en USD.
  const PRECIOS = {
    esencial:    { latam: 39,  usa: 89,  europa: 79 },
    profesional: { latam: 66,  usa: 159, europa: 147 },
    equipo:      { latam: 129, usa: 299, europa: 279 },
    hospital:    { latam: 399, usa: 899, europa: 799 },
  };
  const PAISES = [
    "Guatemala", "El Salvador", "Honduras", "Nicaragua", "Costa Rica", "Panamá", "México",
    "Colombia", "Argentina", "Chile", "Perú", "Uruguay", "España", "Estados Unidos",
    "Canadá", "Francia", "Brasil",
  ];
  const REGION_POR_PAIS = { "Estados Unidos": "usa", "Canadá": "usa", "España": "europa", "Francia": "europa" };
  const MINUTOS_INACTIVIDAD = 20;

  let clinicas = [];
  let seleccionada = null;
  let ocupado = false;
  let temporizadorInactividad = null;

  const $ = (id) => document.getElementById(id);

  function esc(valor) {
    return String(valor === undefined || valor === null ? "" : valor)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function num(valor) {
    const n = Number(valor);
    return Number.isFinite(n) ? n : 0;
  }

  let temporizadorToast = null;
  function toast(mensaje, tipo) {
    const t = $("toast");
    t.textContent = mensaje;
    t.className = tipo || "";
    t.style.display = "block";
    clearTimeout(temporizadorToast);
    temporizadorToast = setTimeout(() => { t.style.display = "none"; }, tipo === "error" ? 7000 : 3500);
  }

  function irAlLogin() {
    window.location.href = "index.html";
  }

  async function obtenerToken() {
    try {
      const { data } = await supabaseClient.auth.getSession();
      return data && data.session ? data.session.access_token : null;
    } catch (_e) {
      return null;
    }
  }

  async function llamar(accion, datos) {
    const token = await obtenerToken();
    if (!token) { irAlLogin(); throw new Error("Sin sesión"); }
    const res = await fetch(`${supabaseUrl}/functions/v1/admin-plataforma`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + token,
        "apikey": supabaseKey,
      },
      body: JSON.stringify(Object.assign({ accion }, datos || {})),
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 401) { irAlLogin(); }
    if (!res.ok) {
      const e = new Error(json.error || json.message || ("Error " + res.status));
      e.status = res.status;
      throw e;
    }
    return json;
  }

  // ---------- Fechas ----------
  function hoyISO() { return new Date().toISOString().slice(0, 10); }

  function diasHasta(fecha) {
    const f = String(fecha || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return null;
    return Math.round((Date.parse(f + "T00:00:00Z") - Date.parse(hoyISO() + "T00:00:00Z")) / 86400000);
  }

  // ---------- Resumen ----------
  function precioMensual(c) {
    const p = PRECIOS[c.plan];
    return p && p[c.region] ? p[c.region] : 0;
  }

  function pintarResumen() {
    const total = clinicas.length;
    const enPrueba = clinicas.filter((c) => c.estado_cuenta === "prueba");
    const activas = clinicas.filter((c) => c.estado_cuenta === "activa");
    const suspendidas = clinicas.filter((c) => c.estado_cuenta === "suspendida");
    const porVencer = enPrueba.filter((c) => { const d = diasHasta(c.fecha_vencimiento_prueba); return d !== null && d >= 0 && d <= 7; }).length;

    let usd = 0, eur = 0;
    activas.forEach((c) => { if (c.region === "europa") eur += precioMensual(c); else usd += precioMensual(c); });
    const ingreso = [usd ? "USD " + usd : "", eur ? "EUR " + eur : ""].filter(Boolean).join(" + ") || "—";

    $("resumen").innerHTML =
      `<div class="card"><div class="num">${total}</div><div class="lbl">Clínicas</div></div>` +
      `<div class="card"><div class="num">${enPrueba.length}</div><div class="lbl">En prueba</div><div class="sub">${porVencer} vencen en 7 días o menos</div></div>` +
      `<div class="card"><div class="num">${activas.length}</div><div class="lbl">Activas (pagan)</div></div>` +
      `<div class="card"><div class="num">${suspendidas.length}</div><div class="lbl">Suspendidas</div></div>` +
      `<div class="card"><div class="num" style="font-size:20px;">${esc(ingreso)}</div><div class="lbl">Ingreso mensual estimado</div><div class="sub">A precio de lista, sin descuento anual</div></div>`;
  }

  // ---------- Tabla ----------
  function filtradas() {
    const q = $("buscar").value.trim().toLowerCase();
    const estado = $("filtroEstado").value;
    const plan = $("filtroPlan").value;
    return clinicas.filter((c) => {
      if (estado && c.estado_cuenta !== estado) return false;
      if (plan && c.plan !== plan) return false;
      if (!q) return true;
      return [c.nombre, c.id, c.admin_email, c.admin_nombre].some((v) => String(v || "").toLowerCase().includes(q));
    });
  }

  function celdaPrueba(c) {
    if (c.estado_cuenta !== "prueba") return '<span class="muted">—</span>';
    const d = diasHasta(c.fecha_vencimiento_prueba);
    if (d === null) return '<span class="urgente">sin fecha</span>';
    const fecha = esc(String(c.fecha_vencimiento_prueba).slice(0, 10));
    if (d < 0) return `<span class="urgente">vencida hace ${-d} d</span><div class="muted">${fecha}</div>`;
    if (d <= 3) return `<span class="urgente">vence en ${d} d</span><div class="muted">${fecha}</div>`;
    return `vence en ${d} d<div class="muted">${fecha}</div>`;
  }

  function pintarFilas() {
    const lista = filtradas();
    const tbody = $("filas");
    if (lista.length === 0) {
      tbody.innerHTML = `<tr><td colspan="11" class="vacio">${clinicas.length === 0 ? "Todavía no hay clínicas." : "Ninguna clínica coincide con el filtro."}</td></tr>`;
      return;
    }
    tbody.innerHTML = lista.map((c) => {
      const limite = Object.prototype.hasOwnProperty.call(LIMITES, c.plan) ? LIMITES[c.plan] : null;
      const activos = num(c.usuarios_activos);
      const excede = limite !== null && activos > limite;
      const usuarios = `<span class="${excede ? "urgente" : ""}">${activos}/${limite === null ? "∞" : limite}</span>`;
      const estado = String(c.estado_cuenta || "");
      return `<tr>
        <td><div class="nombre">${esc(c.nombre)}</div><div class="muted">${esc(c.id)}</div></td>
        <td>${esc(NOMBRE_PLAN[c.plan] || c.plan || "—")}</td>
        <td>${esc(NOMBRE_REGION[c.region] || c.region || "—")}</td>
        <td><span class="badge b-${esc(estado)}">${esc(NOMBRE_ESTADO[estado] || estado || "—")}</span></td>
        <td>${celdaPrueba(c)}</td>
        <td>${usuarios}</td>
        <td>${num(c.pacientes)}</td>
        <td>${num(c.citas)}</td>
        <td><div>${esc(c.admin_nombre || "—")}</div><div class="muted">${esc(c.admin_email || "")}</div></td>
        <td class="muted">${esc(String(c.creado || "").slice(0, 10))}</td>
        <td><button data-gestionar="${esc(c.id)}">Gestionar</button></td>
      </tr>`;
    }).join("");
  }

  function pintar() {
    pintarResumen();
    pintarFilas();
  }

  async function cargar() {
    const resp = await llamar("listar");
    clinicas = Array.isArray(resp.clinicas) ? resp.clinicas : [];
    pintar();
  }

  function mostrarBloqueo(mensaje) {
    $("contenido").style.display = "none";
    const b = $("bloqueo");
    b.style.display = "block";
    b.textContent = mensaje + " ";
    const a = document.createElement("a");
    a.href = "dashboard.html";
    a.textContent = "Volver al software";
    a.style.color = "var(--accent)";
    b.appendChild(a);
  }

  // ---------- Modales ----------
  function abrir(id) { $(id).classList.remove("hidden"); }
  function cerrar(id) { $(id).classList.add("hidden"); }

  function bloquear(valor) {
    ocupado = valor;
    ["gGuardar", "nCrear"].forEach((id) => { $(id).disabled = valor; });
    document.querySelectorAll("[data-extender]").forEach((b) => { b.disabled = valor; });
  }

  function actualizarAviso() {
    if (!seleccionada) return;
    const avisos = [];
    const plan = $("gPlan").value;
    const limite = Object.prototype.hasOwnProperty.call(LIMITES, plan) ? LIMITES[plan] : null;
    const activos = num(seleccionada.usuarios_activos);
    if (limite !== null && activos > limite) {
      avisos.push(`Tiene ${activos} usuarios activos y el plan ${NOMBRE_PLAN[plan]} permite ${limite}. Los actuales se quedan, pero no podrá agregar más.`);
    }
    if ($("gEstado").value === "suspendida") {
      avisos.push("Suspender bloquea de inmediato el acceso de todos los usuarios de esta clínica.");
    }
    if ($("gEstado").value === "prueba" && !$("gVence").value) {
      avisos.push("No hay fecha de vencimiento: se pondrán 20 días desde hoy.");
    }
    const a = $("gAviso");
    a.style.display = avisos.length ? "block" : "none";
    a.textContent = avisos.join(" ");
  }

  async function abrirGestionar(id) {
    const c = clinicas.find((x) => x.id === id);
    if (!c) return;
    seleccionada = c;
    $("gTitulo").textContent = c.nombre || c.id;
    $("gSub").textContent = `id: ${c.id} · administrador: ${c.admin_email || "—"}`;
    $("gNombre").value = c.nombre || "";
    $("gPlan").value = PRECIOS[c.plan] ? c.plan : "esencial";
    $("gRegion").value = NOMBRE_REGION[c.region] ? c.region : "latam";
    $("gEstado").value = NOMBRE_ESTADO[c.estado_cuenta] ? c.estado_cuenta : "prueba";
    $("gVence").value = String(c.fecha_vencimiento_prueba || "").slice(0, 10);
    $("gUsuarios").innerHTML = "<li>Cargando…</li>";
    actualizarAviso();
    abrir("modalGestionar");
    try {
      const resp = await llamar("usuarios", { clinica_id: id });
      if (!seleccionada || seleccionada.id !== id) return;
      const us = Array.isArray(resp.usuarios) ? resp.usuarios : [];
      $("gUsuarios").innerHTML = us.length
        ? us.map((u) => `<li><span>${esc(u.nombre || "Sin nombre")} <span class="muted">${esc(u.email || "")}</span></span><span class="muted">${esc(u.rol || "")}${u.activo === false ? " · desactivado" : ""}</span></li>`).join("")
        : "<li>Sin usuarios</li>";
    } catch (e) {
      $("gUsuarios").innerHTML = `<li>No se pudieron cargar: ${esc(e.message)}</li>`;
    }
  }

  async function guardarCambios() {
    if (!seleccionada || ocupado) return;
    const c = seleccionada;
    const cambios = {};
    const nombre = $("gNombre").value.trim();
    if (nombre !== (c.nombre || "")) cambios.nombre = nombre;
    if ($("gPlan").value !== c.plan) cambios.plan = $("gPlan").value;
    if ($("gRegion").value !== c.region) cambios.region = $("gRegion").value;
    if ($("gEstado").value !== c.estado_cuenta) cambios.estado_cuenta = $("gEstado").value;
    const vence = $("gVence").value;
    if (vence && vence !== String(c.fecha_vencimiento_prueba || "").slice(0, 10)) cambios.fecha_vencimiento_prueba = vence;

    if (Object.keys(cambios).length === 0) { toast("No hay cambios que guardar."); return; }

    if (cambios.estado_cuenta === "suspendida" &&
        !confirm(`¿Suspender «${c.nombre}»?\n\nSus usuarios perderán el acceso de inmediato.`)) return;
    if (cambios.plan) {
      const limite = Object.prototype.hasOwnProperty.call(LIMITES, cambios.plan) ? LIMITES[cambios.plan] : null;
      const activos = num(c.usuarios_activos);
      if (limite !== null && activos > limite &&
          !confirm(`«${c.nombre}» tiene ${activos} usuarios activos y el plan ${NOMBRE_PLAN[cambios.plan]} permite ${limite}.\n\nLos usuarios actuales se quedan, pero no podrá agregar más.\n\n¿Continuar?`)) return;
    }

    bloquear(true);
    try {
      await llamar("actualizar", { clinica_id: c.id, cambios });
      toast("Cambios guardados.", "ok");
      cerrar("modalGestionar");
      seleccionada = null;
      await cargar();
    } catch (e) {
      toast(e.message, "error");
    } finally {
      bloquear(false);
    }
  }

  async function extenderPrueba(dias) {
    if (!seleccionada || ocupado) return;
    const c = seleccionada;
    bloquear(true);
    try {
      await llamar("extender_prueba", { clinica_id: c.id, dias });
      toast(`Prueba extendida ${dias} días.`, "ok");
      cerrar("modalGestionar");
      seleccionada = null;
      await cargar();
    } catch (e) {
      toast(e.message, "error");
    } finally {
      bloquear(false);
    }
  }

  function abrirNueva() {
    ["nNombre", "nAdminNombre", "nAdminEmail"].forEach((id) => { $(id).value = ""; });
    $("nEstado").value = "prueba";
    $("nPlan").value = "profesional";
    $("nPais").value = "Guatemala";
    $("nRegion").value = "latam";
    abrir("modalNueva");
    $("nNombre").focus();
  }

  async function crearClinica() {
    if (ocupado) return;
    const datos = {
      nombre_clinica: $("nNombre").value.trim(),
      admin_nombre: $("nAdminNombre").value.trim(),
      admin_email: $("nAdminEmail").value.trim(),
      pais: $("nPais").value,
      plan: $("nPlan").value,
      region: $("nRegion").value,
      estado: $("nEstado").value,
    };
    if (!datos.nombre_clinica || !datos.admin_nombre || !datos.admin_email) {
      toast("Llena el nombre de la clínica, el nombre y el correo del administrador.", "error");
      return;
    }
    bloquear(true);
    try {
      await llamar("crear_clinica", datos);
      toast(`Clínica creada. Se envió el correo de activación a ${datos.admin_email}.`, "ok");
      cerrar("modalNueva");
      await cargar();
    } catch (e) {
      toast(e.message, "error");
    } finally {
      bloquear(false);
    }
  }

  // ---------- Inactividad (20 min) ----------
  function reiniciarInactividad() {
    clearTimeout(temporizadorInactividad);
    temporizadorInactividad = setTimeout(async () => {
      try { await supabaseClient.auth.signOut(); } catch (_e) { /* igual salimos */ }
      irAlLogin();
    }, MINUTOS_INACTIVIDAD * 60 * 1000);
  }

  // ---------- Conexión de botones ----------
  function conectar() {
    const selPais = $("nPais");
    selPais.innerHTML = PAISES.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join("");
    selPais.addEventListener("change", () => { $("nRegion").value = REGION_POR_PAIS[selPais.value] || "latam"; });

    $("buscar").addEventListener("input", pintarFilas);
    $("filtroEstado").addEventListener("change", pintarFilas);
    $("filtroPlan").addEventListener("change", pintarFilas);
    $("btnActualizar").addEventListener("click", async () => {
      try { await cargar(); toast("Lista actualizada.", "ok"); } catch (e) { toast(e.message, "error"); }
    });
    $("btnNueva").addEventListener("click", abrirNueva);
    $("btnSalir").addEventListener("click", async () => {
      try { await supabaseClient.auth.signOut(); } catch (_e) { /* igual salimos */ }
      irAlLogin();
    });

    $("filas").addEventListener("click", (e) => {
      const b = e.target.closest("[data-gestionar]");
      if (b) abrirGestionar(b.getAttribute("data-gestionar"));
    });

    ["gPlan", "gEstado", "gVence"].forEach((id) => {
      $(id).addEventListener("change", actualizarAviso);
      $(id).addEventListener("input", actualizarAviso);
    });
    $("gGuardar").addEventListener("click", guardarCambios);
    $("gCerrar").addEventListener("click", () => { cerrar("modalGestionar"); seleccionada = null; });
    document.querySelectorAll("[data-extender]").forEach((b) => {
      b.addEventListener("click", () => extenderPrueba(parseInt(b.getAttribute("data-extender"), 10)));
    });

    $("nCrear").addEventListener("click", crearClinica);
    $("nCerrar").addEventListener("click", () => cerrar("modalNueva"));

    ["modalGestionar", "modalNueva"].forEach((id) => {
      $(id).addEventListener("click", (e) => { if (e.target === $(id)) { cerrar(id); if (id === "modalGestionar") seleccionada = null; } });
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { cerrar("modalGestionar"); cerrar("modalNueva"); seleccionada = null; }
    });

    ["click", "keydown", "mousemove", "touchstart", "scroll"].forEach((ev) => {
      document.addEventListener(ev, reiniciarInactividad, { passive: true });
    });
    reiniciarInactividad();
  }

  async function iniciar() {
    conectar();
    const token = await obtenerToken();
    if (!token) { irAlLogin(); return; }
    try {
      const { data } = await supabaseClient.auth.getUser();
      $("quien").textContent = data && data.user ? data.user.email || "" : "";
    } catch (_e) { /* no es crítico */ }
    try {
      await cargar();
    } catch (e) {
      if (e.status === 403) mostrarBloqueo(e.message);
      else if (e.status !== 401) toast(e.message, "error");
    }
  }

  iniciar();
})();
