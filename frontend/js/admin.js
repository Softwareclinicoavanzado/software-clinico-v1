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
  const NOMBRE_METODO = { transferencia: "Transferencia", deposito: "Depósito", enlace_pago: "Enlace de pago", tarjeta: "Tarjeta", efectivo: "Efectivo", otro: "Otro" };
  // Precios de lista por mes (reglas de negocio). Europa en EUR, el resto en USD.
  const PRECIOS = {
    esencial:    { latam: 39,  usa: 89,  europa: 79 },
    profesional: { latam: 66,  usa: 159, europa: 147 },
    equipo:      { latam: 129, usa: 299, europa: 279 },
    hospital:    { latam: 399, usa: 899, europa: 799 },
  };
  // Instalación (solo Equipo y Hospital). Hospital: desde 500.
  const INSTALACION = { latam: 150, usa: 400, europa: 350 };
  const INSTALACION_HOSPITAL_MIN = 500;
  const PAISES = [
    "Guatemala", "El Salvador", "Honduras", "Nicaragua", "Costa Rica", "Panamá", "México",
    "Colombia", "Argentina", "Chile", "Perú", "Uruguay", "España", "Estados Unidos",
    "Canadá", "Francia", "Brasil",
  ];
  const REGION_POR_PAIS = { "Estados Unidos": "usa", "Canadá": "usa", "España": "europa", "Francia": "europa" };
  const MINUTOS_INACTIVIDAD = 20;

  // ---------- Mis servicios (catálogo) ----------
  // Precios verificados en dic 2026 (Supabase Pro, Resend Pro). Revísalos en cada página antes de pagar.
  const SERVICIOS_CATALOGO = [
    {
      id: "supabase", icono: "🗄️", nombre: "Supabase (base de datos y funciones)", costoMensual: 25,
      etiquetas: { gratis: "Plan gratis", pago: "Plan Pro" },
      gratis: "Gratis: el proyecto se pausa tras una semana sin uso y no hay respaldos diarios.",
      pago: "Pro ($25/mes): no se pausa y hay respaldos diarios (7 días).",
      cuando: "Actívalo apenas una clínica te pague. Antes de eso, los datos de tus clientes no tienen respaldo.",
      pasos: [
        "Entra a Supabase y abre tu proyecto ClinicOS-V1.",
        "En el menú izquierdo, sección Billing → Subscription, cambia el plan a Pro.",
        "Confirma con tu tarjeta.",
        "Vuelve aquí y márcalo como «Plan Pro».",
      ],
      enlaces: [
        { t: "Ver precios", u: "https://supabase.com/pricing" },
        { t: "Abrir mi proyecto", u: "https://supabase.com/dashboard/project/klaygjvawybfksmahbhd" },
      ],
    },
    {
      id: "dominio", icono: "🌐", nombre: "Dominio propio", costoMensual: null,
      etiquetas: { gratis: "Pendiente", pago: "Listo" },
      gratis: "Lo necesitas para Resend y para que los correos no salgan de un Gmail.",
      pago: "Costo aproximado de $10 a $15 al año (confírmalo con tu registrador).",
      cuando: "Antes de configurar Resend.",
      pasos: [
        "Compra el dominio en un registrador (por ejemplo Namecheap, GoDaddy o Cloudflare).",
        "Elige uno corto y fácil de decir.",
        "Guárdalo: lo usarás para Resend y, más adelante, para tu página de venta.",
      ],
      enlaces: [],
    },
    {
      id: "resend", icono: "✉️", nombre: "Correos desde tu dominio (Resend)", costoMensual: 20,
      etiquetas: { gratis: "Plan gratis", pago: "Plan Pro" },
      gratis: "Gratis: 3,000 correos al mes, máximo 100 al día.",
      pago: "Pro ($20/mes): 50,000 correos al mes.",
      cuando: "Pásalo a Pro cuando tengas 2 o más clínicas mandando recordatorios: el tope de 100 al día se agota rápido.",
      pasos: [
        "Ten tu dominio (tarjeta de arriba).",
        "Crea una cuenta en resend.com y agrega tu dominio en «Domains».",
        "Copia los registros DNS que te pide en el panel de tu dominio y espera a que diga «Verified».",
        "Crea una API key. En Supabase → Edge Functions → Secrets agrega RESEND_API_KEY, RESEND_FROM_EMAIL y EMAIL_PROVIDER = resend.",
        "Si pasas de 100 correos al día, cambia a Pro.",
      ],
      enlaces: [
        { t: "Ver precios", u: "https://resend.com/pricing" },
        { t: "Mis dominios", u: "https://resend.com/domains" },
      ],
    },
    {
      id: "cobros", icono: "💳", nombre: "Cuenta para cobrar con tarjeta (Paddle, Polar o Recurrente)", costoMensual: null,
      etiquetas: { gratis: "Pendiente", pago: "Lista" },
      gratis: "Sin mensualidad: cobran una comisión por cada pago (Paddle y Polar: 5% + 50¢ en cuentas nuevas).",
      pago: "Cuenta creada y verificada.",
      cuando: "Cuando quieras cobrar con tarjeta de forma automática. Para los primeros clientes puedes cobrar por transferencia.",
      pasos: [
        "Decide con tu contador si vendes como persona o como empresa.",
        "Elige la opción según el país del cliente (pestaña «Cobrar por país»).",
        "Crea la cuenta y completa la verificación (puede tardar unos días).",
        "Vuelve aquí y márcala como «Lista».",
      ],
      enlaces: [
        { t: "Paddle", u: "https://www.paddle.com/pricing" },
        { t: "Polar", u: "https://polar.sh/resources/pricing" },
      ],
    },
    {
      id: "supabase_team", icono: "🏥", nombre: "Supabase Team + HIPAA (solo EE. UU.)", costoMensual: 599, opcional: true,
      etiquetas: { gratis: "No necesario", pago: "Activado" },
      gratis: "Solo hace falta si vendes a clínicas de EE. UU. sujetas a HIPAA.",
      pago: "Team (aprox. $599/mes) más el complemento HIPAA. Confirma el precio en su página.",
      cuando: "Solo después de la revisión legal para vender en EE. UU. No lo actives ahora.",
      pasos: [
        "No lo actives todavía.",
        "Primero haz la revisión legal para vender a clínicas de EE. UU.",
      ],
      enlaces: [{ t: "Ver precios", u: "https://supabase.com/pricing" }],
    },
  ];

  // ---------- Cobrar por país ----------
  const OPCION_TARJETA_MOR = {
    nivel: "recomendada",
    titulo: "Tarjeta con Paddle o Polar",
    para: "Cobras en dólares. Ellos son el vendedor legal ante el cliente y manejan los impuestos por ti.",
    costo: "5% + 50¢ por pago en cuentas nuevas. Polar suma 1.5% extra en tarjetas de fuera de EE. UU.",
    como: [
      "Crea la cuenta en Paddle o Polar y completa la verificación (pestaña «Mis servicios» → Cuenta para cobrar).",
      "Crea un producto por plan, con el precio de lista.",
      "Cuando te avisen del pago, regístralo aquí: Clínicas → Gestionar → Registrar pago.",
    ],
    nota: "Datos verificados en dic 2026. Revisa sus páginas el día que te registres: cambian seguido.",
  };
  const OPCION_TRANSFERENCIA_INTL = {
    nivel: "alternativa",
    titulo: "Transferencia bancaria internacional",
    para: "Clientes grandes (Equipo y Hospital) que prefieren pagar por banco.",
    costo: "Sin comisión de plataforma. Tu banco y el del cliente pueden cobrar por la transferencia.",
    como: [
      "Dale al cliente los datos de tu cuenta.",
      "Pídele el comprobante cuando pague.",
      "Regístralo aquí: Clínicas → Gestionar → Registrar pago.",
    ],
    nota: "Confirma con tu contador cómo facturar este tipo de cobro.",
  };
  const GRUPOS_COBRO = {
    GT: {
      titulo: "Guatemala",
      moneda: "Puedes cobrar en quetzales o en dólares, según tu cuenta bancaria.",
      opciones: [
        {
          nivel: "recomendada",
          titulo: "Transferencia o depósito bancario",
          para: "Lo más simple para empezar con clientes en Guatemala.",
          costo: "Sin comisión de plataforma. Tu banco puede cobrar por recibir.",
          como: [
            "Dale al cliente los datos de tu cuenta bancaria.",
            "Pídele el comprobante cuando pague.",
            "Regístralo aquí: Clínicas → Gestionar → Registrar pago.",
          ],
          nota: "Pregúntale a tu contador cómo facturar (en Guatemala se usa la factura electrónica FEL de la SAT).",
        },
        {
          nivel: "alternativa",
          titulo: "Enlace de pago con tarjeta: Recurrente",
          para: "Plataforma guatemalteca para cobrar con tarjeta y por suscripción.",
          costo: "Pregúntales sus comisiones y si aceptan tarjetas del extranjero: no lo pude verificar.",
          como: [
            "Crea tu cuenta en Recurrente y verifica tu negocio.",
            "Crea un enlace de pago o una suscripción por el precio del plan.",
            "Cuando paguen, regístralo aquí.",
          ],
          nota: "",
        },
        Object.assign({}, OPCION_TARJETA_MOR, { nivel: "alternativa", titulo: "Más adelante: tarjeta con Paddle o Polar", para: "Si el cliente prefiere pagar con tarjeta en dólares sin facturación local." }),
      ],
      avisos: [],
    },
    LATAM: {
      titulo: "América Latina",
      moneda: "Cobras en dólares (USD).",
      opciones: [OPCION_TARJETA_MOR, OPCION_TRANSFERENCIA_INTL],
      avisos: ["Antes de vender, confirma si el país del cliente exige algo especial para guardar datos de salud."],
    },
    NA: {
      titulo: "Estados Unidos y Canadá",
      moneda: "Cobras en dólares (USD).",
      opciones: [
        Object.assign({}, OPCION_TARJETA_MOR, { para: "Cobras en dólares. Ellos son el vendedor legal ante el cliente y manejan los impuestos de venta (sales tax) por ti." }),
        OPCION_TRANSFERENCIA_INTL,
      ],
      avisos: ["Para clínicas de EE. UU. con datos de salud necesitas revisión legal (HIPAA) antes de vender."],
    },
    EU: {
      titulo: "Europa",
      moneda: "Cobras en euros (EUR).",
      opciones: [
        Object.assign({}, OPCION_TARJETA_MOR, { para: "Ellos son el vendedor legal ante el cliente y manejan el IVA (VAT) por ti." }),
        OPCION_TRANSFERENCIA_INTL,
      ],
      avisos: ["Por el GDPR y los datos de salud, haz la revisión legal antes de vender en Europa."],
    },
  };
  const GRUPO_POR_PAIS = { "Guatemala": "GT", "Estados Unidos": "NA", "Canadá": "NA", "España": "EU", "Francia": "EU" };
  const OTRO_PAIS = "Otro país";

  let clinicas = [];
  let servicios = {};
  let serviciosDisponibles = true;
  let seleccionada = null;
  let ocupado = false;
  let temporizadorInactividad = null;
  let vistaActual = "clinicas";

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

  function dinero(monto, moneda) {
    const n = Number(monto);
    return (moneda || "") + " " + (Number.isFinite(n) ? (Math.round(n * 100) % 100 === 0 ? String(Math.round(n)) : n.toFixed(2)) : "—");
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

  // Suma meses calendario (31 ene + 1 mes = 28 feb), igual que la base de datos.
  function sumarMeses(fechaISO, meses) {
    const [a, m, d] = fechaISO.split("-").map(Number);
    const total = (m - 1) + meses;
    const anio = a + Math.floor(total / 12);
    const mes = ((total % 12) + 12) % 12;
    const diasDelMes = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
    const dia = Math.min(d, diasDelMes);
    return new Date(Date.UTC(anio, mes, dia)).toISOString().slice(0, 10);
  }

  // ---------- Precios ----------
  function precioMensual(c) {
    const p = PRECIOS[c.plan];
    return p && p[c.region] ? p[c.region] : 0;
  }

  function monedaDeRegion(region) { return region === "europa" ? "EUR" : "USD"; }

  function planServicio(id) {
    return servicios[id] && servicios[id].plan === "pago" ? "pago" : "gratis";
  }

  // ---------- Resumen ----------
  function cobrosPorRevisar() {
    return clinicas.filter((c) => {
      if (c.estado_cuenta !== "activa") return false;
      const d = diasHasta(c.paga_hasta);
      return d !== null && d <= 7;
    }).length;
  }

  function pintarResumen() {
    const total = clinicas.length;
    const enPrueba = clinicas.filter((c) => c.estado_cuenta === "prueba");
    const activas = clinicas.filter((c) => c.estado_cuenta === "activa");
    const suspendidas = clinicas.filter((c) => c.estado_cuenta === "suspendida");
    const porVencer = enPrueba.filter((c) => { const d = diasHasta(c.fecha_vencimiento_prueba); return d !== null && d >= 0 && d <= 7; }).length;
    const porCobrar = cobrosPorRevisar();

    let usd = 0, eur = 0;
    activas.forEach((c) => { if (c.region === "europa") eur += precioMensual(c); else usd += precioMensual(c); });
    const ingreso = [usd ? "USD " + usd : "", eur ? "EUR " + eur : ""].filter(Boolean).join(" + ") || "—";

    $("resumen").innerHTML =
      `<div class="card"><div class="num">${total}</div><div class="lbl">Clínicas</div></div>` +
      `<div class="card"><div class="num">${enPrueba.length}</div><div class="lbl">En prueba</div><div class="sub">${porVencer} vencen en 7 días o menos</div></div>` +
      `<div class="card"><div class="num">${activas.length}</div><div class="lbl">Activas (pagan)</div></div>` +
      `<div class="card"><div class="num">${porCobrar}</div><div class="lbl">Cobros por revisar</div><div class="sub">Pagos vencidos o que vencen en 7 días</div></div>` +
      `<div class="card"><div class="num">${suspendidas.length}</div><div class="lbl">Suspendidas</div></div>` +
      `<div class="card"><div class="num" style="font-size:20px;">${esc(ingreso)}</div><div class="lbl">Ingreso mensual estimado</div><div class="sub">A precio de lista, sin descuento anual</div></div>`;
  }

  // ---------- Aviso para pasar tus servicios a pago ----------
  function pintarBanner() {
    const b = $("banner");
    const pagan = clinicas.filter((c) => c.estado_cuenta === "activa" && c.ultimo_pago).length;
    let html = "";
    let clase = "";
    if (serviciosDisponibles && pagan >= 1 && planServicio("supabase") === "gratis") {
      clase = "banner-danger";
      html = `<span><strong>Ya tienes ${pagan} clínica${pagan === 1 ? "" : "s"} que paga${pagan === 1 ? "" : "n"}</strong> y Supabase sigue en plan gratis (sin respaldos diarios). Actívalo ahora.</span> <button data-ir="servicios">Ir a Mis servicios</button>`;
    } else if (serviciosDisponibles && pagan >= 2 && planServicio("resend") === "gratis") {
      clase = "banner-warn";
      html = `<span><strong>Tienes ${pagan} clínicas que pagan.</strong> Con el plan gratis de Resend solo salen 100 correos al día; revisa si ya te conviene Pro.</span> <button data-ir="servicios">Ir a Mis servicios</button>`;
    }
    b.className = "banner " + clase;
    b.style.display = html ? "flex" : "none";
    b.innerHTML = html;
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
    const d = diasHasta(c.fecha_vencimiento_prueba);
    if (d === null) return '<span class="urgente">sin fecha</span>';
    const fecha = esc(String(c.fecha_vencimiento_prueba).slice(0, 10));
    if (d < 0) return `<span class="urgente">vencida hace ${-d} d</span><div class="muted">${fecha}</div>`;
    if (d <= 3) return `<span class="urgente">vence en ${d} d</span><div class="muted">${fecha}</div>`;
    return `vence en ${d} d<div class="muted">${fecha}</div>`;
  }

  function celdaPago(c) {
    if (!c.paga_hasta) return '<span class="muted">sin fecha de pago</span>';
    const d = diasHasta(c.paga_hasta);
    if (d === null) return '<span class="muted">—</span>';
    const fecha = esc(String(c.paga_hasta).slice(0, 10));
    if (d < 0) return `<span class="urgente">pago vencido hace ${-d} d</span><div class="muted">${fecha}</div>`;
    if (d <= 7) return `<span class="urgente">pago vence en ${d} d</span><div class="muted">${fecha}</div>`;
    return `paga hasta<div class="muted">${fecha}</div>`;
  }

  function celdaVigencia(c) {
    if (c.estado_cuenta === "prueba") return celdaPrueba(c);
    if (c.estado_cuenta === "activa") return celdaPago(c);
    return '<span class="muted">—</span>';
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
        <td>${celdaVigencia(c)}</td>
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
    pintarBanner();
    if (vistaActual === "servicios") pintarServicios();
  }

  async function cargar() {
    const resp = await llamar("listar");
    clinicas = Array.isArray(resp.clinicas) ? resp.clinicas : [];
    pintar();
  }

  async function cargarServicios() {
    try {
      const resp = await llamar("servicios_listar");
      servicios = {};
      (Array.isArray(resp.servicios) ? resp.servicios : []).forEach((s) => { servicios[s.id] = s; });
      serviciosDisponibles = true;
    } catch (e) {
      if (e.status === 401 || e.status === 403) throw e;
      servicios = {};
      serviciosDisponibles = false;
    }
    pintarBanner();
    if (vistaActual === "servicios") pintarServicios();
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

  // ---------- Pestañas ----------
  function cambiarVista(vista) {
    vistaActual = vista;
    ["clinicas", "servicios", "cobros"].forEach((v) => {
      $("vista-" + v).style.display = v === vista ? "block" : "none";
      $("tab-" + v).classList.toggle("activa", v === vista);
    });
    if (vista === "servicios") pintarServicios();
    if (vista === "cobros") pintarCobros();
  }

  // ---------- Mis servicios ----------
  function pintarServicios() {
    const cont = $("servicios");
    let costoHoy = 0, costoTodo = 0;
    SERVICIOS_CATALOGO.forEach((s) => {
      if (s.costoMensual) {
        if (!s.opcional) costoTodo += s.costoMensual;
        if (planServicio(s.id) === "pago") costoHoy += s.costoMensual;
      }
    });
    const activas = clinicas.filter((c) => c.estado_cuenta === "activa");
    let usd = 0;
    activas.forEach((c) => { if (c.region !== "europa") usd += precioMensual(c); });
    const minimo = PRECIOS.esencial.latam;
    const clientes = Math.ceil(costoTodo / minimo);

    let html = "";
    if (!serviciosDisponibles) {
      html += `<div class="banner banner-warn" style="display:flex;">No se pudo cargar esta sección. Corre el archivo <strong>panel-pagos.sql</strong> en Supabase y recarga la página.</div>`;
    }
    html += `<div class="cards">
      <div class="card"><div class="num" style="font-size:22px;">USD ${costoHoy}/mes</div><div class="lbl">Lo que pagas hoy por tus servicios</div></div>
      <div class="card"><div class="num" style="font-size:22px;">USD ${costoTodo}/mes</div><div class="lbl">Con todo en plan pago</div><div class="sub">Sin el dominio (se paga al año) ni los opcionales</div></div>
      <div class="card"><div class="num" style="font-size:22px;">${clientes}</div><div class="lbl">Clientes para cubrir esos costos</div><div class="sub">Contando el plan Esencial LatAm (USD ${minimo})</div></div>
      <div class="card"><div class="num" style="font-size:22px;">USD ${usd}/mes</div><div class="lbl">Ingreso estimado de clínicas activas</div><div class="sub">A precio de lista, sin comisiones de cobro</div></div>
    </div>`;

    html += '<div class="svc-grid">' + SERVICIOS_CATALOGO.map((s) => {
      const plan = planServicio(s.id);
      const reg = servicios[s.id];
      const fecha = reg && reg.activado_en ? ` · desde ${esc(String(reg.activado_en).slice(0, 10))}` : "";
      return `<div class="svc-card${s.opcional ? " opcional" : ""}">
        <div class="svc-head">
          <div class="svc-titulo">${esc(s.icono)} ${esc(s.nombre)}</div>
          <span class="pill ${plan === "pago" ? "pill-ok" : "pill-gratis"}">${esc(s.etiquetas[plan])}${fecha}</span>
        </div>
        <div class="svc-linea">${esc(s.gratis)}</div>
        <div class="svc-linea">${esc(s.pago)}</div>
        <div class="svc-cuando"><strong>Cuándo:</strong> ${esc(s.cuando)}</div>
        <details><summary>Cómo activarlo, paso a paso</summary>
          <ol>${s.pasos.map((p) => `<li>${esc(p)}</li>`).join("")}</ol>
        </details>
        <div class="svc-acciones">
          <label class="switch"><input type="checkbox" data-servicio="${esc(s.id)}"${plan === "pago" ? " checked" : ""}${serviciosDisponibles ? "" : " disabled"}><span class="slider"></span><span class="switch-txt">${esc(s.etiquetas[plan])}</span></label>
          ${s.enlaces.map((l) => `<a class="enlace" href="${esc(l.u)}" target="_blank" rel="noopener noreferrer">${esc(l.t)} ↗</a>`).join("")}
        </div>
      </div>`;
    }).join("") + "</div>";
    cont.innerHTML = html;
  }

  // El interruptor solo MARCA el servicio en tu panel; el pago se hace en la página del servicio.
  function cambiarServicio(caja) {
    const id = caja.getAttribute("data-servicio");
    const def = SERVICIOS_CATALOGO.find((x) => x.id === id);
    const plan = caja.checked ? "pago" : "gratis";
    if (plan === "pago" && def &&
        !confirm(`Esto solo marca «${def.nombre}» como «${def.etiquetas.pago}» en tu panel.\n\nEl pago se hace en la página del servicio. ¿Ya lo activaste?`)) {
      caja.checked = false;
      return;
    }
    guardarServicio(id, plan);
  }

  async function guardarServicio(id, plan) {
    if (ocupado) { pintarServicios(); return; }
    ocupado = true;
    try {
      const resp = await llamar("servicio_guardar", { id, plan });
      if (resp.servicio) servicios[id] = resp.servicio;
      else servicios[id] = { id, plan };
      toast("Guardado.", "ok");
    } catch (e) {
      toast(e.message, "error");
    } finally {
      ocupado = false;
      pintarBanner();
      pintarServicios();
    }
  }

  // ---------- Cobrar por país ----------
  function pintarCobros() {
    const pais = $("cPais").value || "Guatemala";
    const grupo = GRUPOS_COBRO[GRUPO_POR_PAIS[pais] || "LATAM"];
    const region = REGION_POR_PAIS[pais] || "latam";
    const moneda = monedaDeRegion(region);

    const filasPrecios = Object.keys(PRECIOS).map((p) => {
      const mensual = PRECIOS[p][region];
      const inst = p === "equipo" ? dinero(INSTALACION[region], moneda)
        : p === "hospital" ? "desde " + dinero(Math.max(INSTALACION_HOSPITAL_MIN, INSTALACION[region]), moneda)
        : "—";
      return `<tr><td>${esc(NOMBRE_PLAN[p])}</td><td>${esc(dinero(mensual, moneda))}</td><td>${esc(dinero(mensual * 10, moneda))}</td><td>${esc(inst)}</td></tr>`;
    }).join("");

    const opciones = grupo.opciones.map((o) => `
      <div class="opcion ${o.nivel === "recomendada" ? "recomendada" : ""}">
        <div class="opcion-titulo">${esc(o.titulo)} ${o.nivel === "recomendada" ? '<span class="pill pill-ok">Recomendada</span>' : '<span class="pill pill-gratis">Alternativa</span>'}</div>
        <div class="svc-linea">${esc(o.para)}</div>
        <div class="svc-linea"><strong>Costo:</strong> ${esc(o.costo)}</div>
        <ol>${o.como.map((p) => `<li>${esc(p)}</li>`).join("")}</ol>
        ${o.nota ? `<div class="muted">${esc(o.nota)}</div>` : ""}
      </div>`).join("");

    const avisos = grupo.avisos.map((a) => `<div class="aviso">${esc(a)}</div>`).join("");
    const otro = pais === OTRO_PAIS ? '<div class="aviso">Para otro país, confirma con tu contador los impuestos y la facturación, y revisa si el país exige algo para datos de salud.</div>' : "";

    $("cResultado").innerHTML = `
      <h3 style="margin:18px 0 4px;">Cobrar a una clínica de ${esc(pais)}</h3>
      <div class="muted">${esc(grupo.moneda)}</div>
      ${avisos}${otro}
      <div class="tabla-wrap" style="margin-top:14px;">
        <table style="min-width:520px;">
          <thead><tr><th>Plan</th><th>Mensual</th><th>12 meses (pagas 10)</th><th>Instalación</th></tr></thead>
          <tbody>${filasPrecios}</tbody>
        </table>
      </div>
      <div class="opciones">${opciones}</div>
      <div class="muted" style="margin-top:14px;">No soy contador ni abogado: confirma impuestos y facturación con tu contador antes de cobrar.</div>`;
  }

  // ---------- Modales ----------
  function abrir(id) { $(id).classList.remove("hidden"); }
  function cerrar(id) { $(id).classList.add("hidden"); }

  function bloquear(valor) {
    ocupado = valor;
    ["gGuardar", "nCrear", "pRegistrar"].forEach((id) => { $(id).disabled = valor; });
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

  // ---------- Registrar pago (dentro de "Gestionar") ----------
  function sugerirPago() {
    if (!seleccionada) return;
    const c = seleccionada;
    const concepto = $("pConcepto").value;
    const region = NOMBRE_REGION[c.region] ? c.region : "latam";
    const moneda = monedaDeRegion(region);
    $("pMeses").parentElement.style.display = concepto === "suscripcion" ? "block" : "none";
    $("pMoneda").value = moneda;

    let texto = "";
    let monto = "";
    if (concepto === "suscripcion") {
      const meses = parseInt($("pMeses").value, 10) || 1;
      const mensual = PRECIOS[c.plan] ? PRECIOS[c.plan][region] : 0;
      if (mensual) {
        monto = meses === 12 ? mensual * 10 : mensual * meses;
        texto = `Precio de lista (plan ${NOMBRE_PLAN[c.plan]}, ${NOMBRE_REGION[region]}): ${dinero(mensual, moneda)} al mes` + (meses === 12 ? "; 12 meses = 10 pagados (2 gratis)." : ".");
      }
      const base = (diasHasta(c.paga_hasta) !== null && diasHasta(c.paga_hasta) > 0) ? String(c.paga_hasta).slice(0, 10) : hoyISO();
      $("pVista").textContent = `La clínica quedará ACTIVA hasta aprox. ${sumarMeses(base, meses)}.` + (c.estado_cuenta === "suspendida" ? " Hoy está suspendida: se reactivará." : "");
    } else {
      const fijo = c.plan === "hospital" ? Math.max(INSTALACION_HOSPITAL_MIN, INSTALACION[region]) : INSTALACION[region];
      monto = fijo;
      texto = `Instalación (solo Equipo y Hospital): ${dinero(INSTALACION[region], moneda)}` + (c.plan === "hospital" ? `; Hospital desde ${dinero(INSTALACION_HOSPITAL_MIN, moneda)}.` : ".");
      $("pVista").textContent = "Solo guarda el pago. No cambia el estado ni la fecha de la clínica.";
    }
    $("pMonto").value = monto === "" ? "" : String(monto);
    $("pSugerido").textContent = texto;
  }

  function pintarPagos(lista) {
    $("pHistorial").innerHTML = lista.length
      ? lista.map((p) => {
          const que = p.concepto === "instalacion" ? "Instalación" : `${num(p.meses)} mes(es)`;
          const hasta = p.concepto === "suscripcion" && p.paga_hasta_resultante ? ` → hasta ${esc(String(p.paga_hasta_resultante).slice(0, 10))}` : "";
          return `<li><span>${esc(String(p.fecha).slice(0, 10))} · ${esc(que)} · ${esc(dinero(p.monto, p.moneda))}${hasta}</span><span class="muted">${esc(NOMBRE_METODO[p.metodo] || p.metodo)}${p.referencia ? " · ref " + esc(p.referencia) : ""}</span></li>`;
        }).join("")
      : "<li>Todavía no hay pagos registrados.</li>";
  }

  async function cargarPagos(id) {
    try {
      const resp = await llamar("pagos", { clinica_id: id });
      if (!seleccionada || seleccionada.id !== id) return;
      pintarPagos(Array.isArray(resp.pagos) ? resp.pagos : []);
    } catch (e) {
      $("pHistorial").innerHTML = `<li>No se pudo cargar el historial: ${esc(e.message)}</li>`;
    }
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
    $("gPagaHasta").value = String(c.paga_hasta || "").slice(0, 10);
    $("gUsuarios").innerHTML = "<li>Cargando…</li>";
    $("pHistorial").innerHTML = "<li>Cargando…</li>";
    $("pConcepto").value = "suscripcion";
    $("pMeses").value = "1";
    $("pMetodo").value = "transferencia";
    $("pRef").value = "";
    $("pNota").value = "";
    sugerirPago();
    actualizarAviso();
    abrir("modalGestionar");
    cargarPagos(id);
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
    const paga = $("gPagaHasta").value;
    if (paga && paga !== String(c.paga_hasta || "").slice(0, 10)) cambios.paga_hasta = paga;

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

  async function registrarPago() {
    if (!seleccionada || ocupado) return;
    const c = seleccionada;
    const concepto = $("pConcepto").value;
    const monto = Number($("pMonto").value);
    const moneda = $("pMoneda").value;
    const meses = concepto === "suscripcion" ? parseInt($("pMeses").value, 10) : 0;
    if (!Number.isFinite(monto) || monto <= 0) { toast("Escribe el monto del pago.", "error"); return; }

    let pregunta;
    if (concepto === "suscripcion") {
      const base = (diasHasta(c.paga_hasta) !== null && diasHasta(c.paga_hasta) > 0) ? String(c.paga_hasta).slice(0, 10) : hoyISO();
      pregunta = `¿Registrar un pago de ${dinero(monto, moneda)} (${meses} mes${meses === 1 ? "" : "es"}) de «${c.nombre}»?\n\nLa clínica quedará ACTIVA hasta aprox. ${sumarMeses(base, meses)}.` +
        (c.estado_cuenta === "suspendida" ? "\n\nHoy está suspendida: se reactivará." : "");
    } else {
      pregunta = `¿Registrar el pago de instalación de ${dinero(monto, moneda)} de «${c.nombre}»?\n\nNo cambia el estado ni la fecha de la clínica.`;
    }
    if (!confirm(pregunta)) return;

    bloquear(true);
    try {
      const resp = await llamar("registrar_pago", {
        clinica_id: c.id, concepto, monto, moneda, meses,
        metodo: $("pMetodo").value, referencia: $("pRef").value.trim(), nota: $("pNota").value.trim(),
      });
      toast(concepto === "suscripcion" && resp.paga_hasta
        ? `Pago registrado. La clínica está activa hasta ${String(resp.paga_hasta).slice(0, 10)}.`
        : "Pago registrado.", "ok");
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

    const selCobro = $("cPais");
    selCobro.innerHTML = PAISES.concat([OTRO_PAIS]).map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join("");
    selCobro.value = "Guatemala";
    selCobro.addEventListener("change", pintarCobros);

    document.querySelectorAll("[data-vista]").forEach((b) => {
      b.addEventListener("click", () => cambiarVista(b.getAttribute("data-vista")));
    });
    $("banner").addEventListener("click", (e) => {
      const b = e.target.closest("[data-ir]");
      if (b) cambiarVista(b.getAttribute("data-ir"));
    });
    $("servicios").addEventListener("change", (e) => {
      const s = e.target.closest("input[data-servicio]");
      if (s) cambiarServicio(s);
    });

    $("buscar").addEventListener("input", pintarFilas);
    $("filtroEstado").addEventListener("change", pintarFilas);
    $("filtroPlan").addEventListener("change", pintarFilas);
    $("btnActualizar").addEventListener("click", async () => {
      try { await cargar(); await cargarServicios(); toast("Lista actualizada.", "ok"); } catch (e) { toast(e.message, "error"); }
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
    ["pConcepto", "pMeses"].forEach((id) => { $(id).addEventListener("change", sugerirPago); });
    $("pRegistrar").addEventListener("click", registrarPago);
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
      await cargarServicios();
    } catch (e) {
      if (e.status === 403) mostrarBloqueo(e.message);
      else if (e.status !== 401) {
        toast(e.message, "error");
        const detalle = esc(e.message || "Error desconocido") + (e.status ? " (código " + esc(e.status) + ")" : "");
        $("filas").innerHTML = `<tr><td colspan="10" class="vacio"><strong>No se pudo cargar la lista de clínicas.</strong><br>${detalle}<br><br><button id="btnReintentar">Reintentar</button></td></tr>`;
        const r = $("btnReintentar");
        if (r) r.addEventListener("click", () => window.location.reload());
      }
    }
  }

  iniciar();
})();
