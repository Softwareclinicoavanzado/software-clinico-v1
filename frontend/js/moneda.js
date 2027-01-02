/* =============================================
   MONEDA DE LA CLÍNICA | ClinicOS
   Un solo lugar para mostrar dinero en toda la app.
   La moneda vive en la base de datos (clinicas.moneda); si la clínica
   no eligió una, se asigna según su país (función mi_moneda()).
============================================= */
(function () {
    "use strict";

    const LISTA = ["GTQ", "USD", "MXN", "HNL", "NIO", "CRC", "COP", "PEN", "CLP", "ARS", "BRL",
                   "UYU", "PYG", "BOB", "DOP", "EUR", "GBP", "CAD", "CHF", "CUP", "VES"];
    const LOCALES = { es: "es-MX", en: "en-US", fr: "fr-FR" };

    let codigo = null;
    try {
        const guardada = localStorage.getItem("moneda");
        if (/^[A-Z]{3}$/.test(guardada || "")) codigo = guardada;
    } catch (_e) { /* modo privado */ }

    function localeActual() {
        let l = "es";
        try { l = localStorage.getItem("lang") || "es"; } catch (_e) { /* modo privado */ }
        return LOCALES[l] || LOCALES.es;
    }

    // Un código es válido si son 3 letras y el navegador lo reconoce como moneda real (ZZZ no).
    function valida(c) {
        if (!/^[A-Z]{3}$/.test(c || "")) return false;
        try {
            if (typeof Intl.supportedValuesOf === "function") return Intl.supportedValuesOf("currency").indexOf(c) !== -1;
            new Intl.NumberFormat("en", { style: "currency", currency: c });
            return true;
        } catch (_e) { return false; }
    }

    // formato(1234.5) -> "Q1,234.50". Mientras no se sepa la moneda, solo el número.
    function formato(monto, conCodigo) {
        const n = Number(monto);
        const v = Number.isFinite(n) ? n : 0;
        if (!codigo) return v.toFixed(2);
        try {
            // Los miles se separan con espacio (3 455.00) y no con coma, para que no se confunda con los decimales.
            return new Intl.NumberFormat(localeActual(), {
                style: "currency", currency: codigo,
                currencyDisplay: conCodigo ? "code" : "narrowSymbol"
            }).formatToParts(v).map(function (parte) {
                return parte.type === "group" ? "\u00A0" : parte.value;
            }).join("");
        } catch (_e) {
            return codigo + " " + v.toFixed(2);
        }
    }

    function nombre(c) {
        try { return new Intl.DisplayNames([localeActual()], { type: "currency" }).of(c) || c; }
        catch (_e) { return c; }
    }

    function fijar(c) {
        if (c === codigo) return;
        codigo = c;
        try { localStorage.setItem("moneda", c); } catch (_e) { /* modo privado */ }
        document.dispatchEvent(new Event("moneda-actualizada"));
    }

    // Se pide una vez al abrir cada página; las pantallas esperan esta promesa antes de pintar montos.
    const listo = (async function () {
        try {
            if (typeof supabaseClient === "undefined") return codigo;
            const r = await supabaseClient.rpc("mi_moneda");
            if (!r.error && valida(r.data)) fijar(r.data);
        } catch (_e) { /* se queda con la guardada */ }
        return codigo;
    })();

    async function guardar(c) {
        const v = String(c || "").trim().toUpperCase();
        if (!valida(v)) throw new Error("moneda_invalida");
        const r = await supabaseClient.rpc("cambiar_moneda", { p_moneda: v });
        if (r.error) throw r.error;
        fijar(v);
        return v;
    }

    window.Moneda = { listo: listo, codigo: function () { return codigo; }, formato: formato,
                      nombre: nombre, valida: valida, guardar: guardar, LISTA: LISTA };
})();
