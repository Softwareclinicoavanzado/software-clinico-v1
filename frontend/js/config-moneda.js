/* =============================================
   CONFIGURACIÓN DE MONEDA | ClinicOS (solo administrador)
============================================= */
if (localStorage.getItem("rol") !== "admin") {
    window.location.href = "dashboard.html";
}

function escMoneda(valor) {
    return String(valor == null ? "" : valor).replace(/[&<>"']/g, function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
}

function textoMoneda(clave) {
    return typeof t === "function" ? t(clave) : clave;
}

function pintarMoneda() {
    const sel = document.getElementById("monedaSelect");
    if (!sel) return;
    const actual = Moneda.codigo();
    const lista = Moneda.LISTA.slice();
    if (actual && lista.indexOf(actual) === -1) lista.unshift(actual);

    sel.innerHTML = lista.map(function (c) {
        return '<option value="' + c + '">' + c + " · " + escMoneda(Moneda.nombre(c)) + "</option>";
    }).join("") + '<option value="__otra__">' + escMoneda(textoMoneda("moneda_otra")) + "</option>";
    if (actual) sel.value = actual;

    document.getElementById("monedaActual").textContent = actual ? Moneda.nombre(actual) + " (" + actual + ")" : "—";
    document.getElementById("monedaEjemplo").textContent = Moneda.formato(1234.5);
    alternarOtraMoneda();
}

function alternarOtraMoneda() {
    const otra = document.getElementById("monedaOtra");
    otra.style.display = document.getElementById("monedaSelect").value === "__otra__" ? "block" : "none";
}

function mensajeMoneda(texto, ok) {
    const m = document.getElementById("monedaMsg");
    m.textContent = texto;
    m.style.color = ok ? "#22c55e" : "#f87171";
}

async function guardarMoneda() {
    const sel = document.getElementById("monedaSelect");
    const btn = document.getElementById("btnGuardarMoneda");
    const codigo = sel.value === "__otra__"
        ? document.getElementById("monedaOtra").value.trim().toUpperCase()
        : sel.value;

    if (!Moneda.valida(codigo)) { mensajeMoneda(textoMoneda("moneda_invalida"), false); return; }

    btn.disabled = true;
    try {
        await Moneda.guardar(codigo);
        if (typeof registrarAuditoria === "function") {
            registrarAuditoria("editar", "moneda_clinica", "Moneda de la clínica cambiada a " + codigo);
        }
        pintarMoneda();
        mensajeMoneda(textoMoneda("moneda_guardada"), true);
    } catch (e) {
        mensajeMoneda(textoMoneda("moneda_error") + " " + ((e && e.message) || ""), false);
    } finally {
        btn.disabled = false;
    }
}

// Al cambiar de idioma se vuelven a escribir los nombres de las monedas
(function () {
    const original = window.changeLanguage;
    if (typeof original === "function") {
        window.changeLanguage = function (lang) {
            const r = original(lang);
            pintarMoneda();
            return r;
        };
    }
})();

Moneda.listo.then(pintarMoneda);
