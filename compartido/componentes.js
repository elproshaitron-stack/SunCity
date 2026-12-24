/*
 * SunCity · Comportamiento de los componentes
 * Ver docs/07-PLAN-DE-CIERRE.md, 4.2 y 5. Sin dependencias; script clásico.
 *
 *   <script src="../compartido/componentes.js" defer></script>
 *
 * Expone window.SC:
 *   SC.abrir(dialogo, disparador?)        abre una sc-hoja o un sc-dialogo como modal
 *   SC.confirmar({titulo, texto, aceptar, cancelar})  → Promise<boolean>
 *   SC.toast(texto, {tipo, accion, duracion})         tipo: exito | deshacer | error
 *   SC.cargando(boton, siONo)             estado cargando de un sc-boton
 *   SC.errorCampo(control, mensaje|null)  muestra o quita el error de un sc-campo
 *   SC.ordenarTabla(tabla)                activa el orden de una sc-tabla (automático con data-sc-ordenable); si ya lo estaba, lo reaplica
 *   SC.marcosTabla()                      vuelve enfocable cada .sc-tabla-marco que desborda (automático)
 *
 * Y dos elementos propios, en DOM normal para que los estilen tokens y componentes:
 *   <sc-barra raiz="../" actual="via-a" contenido="resultado"><a href="../">SunCity</a></sc-barra>
 *   (con variante="cristal" la barra flota sobre la escena, sin fondo propio)
 *   <sc-pie raiz="../" datos="NASA POWER, 1981-2025"><p>Fuentes propias de la página…</p></sc-pie>
 * Lo que va dentro de <sc-barra> es la alternativa sin JavaScript (un enlace a la portada);
 * los <p> dentro de <sc-pie> se conservan como fuentes de la página. Sin "software", usa SC.VERSION.
 *
 * Atributos declarativos:
 *   data-sc-abre="id"   en un botón: abre el diálogo o la hoja con ese id
 *   data-sc-cierra      en un botón dentro de un diálogo: lo cierra
 */
(function (raiz) {
  "use strict";

  var SC = raiz.SC = raiz.SC || {};
  // Versión del software que muestra <sc-pie>. Se cambia en cada entrega (ver CHANGELOG).
  SC.VERSION = "2.0.0";
  var doc = raiz.document;

  function porId(x) { return typeof x === "string" ? doc.getElementById(x) : x; }
  function crear(etiqueta, clase, texto) {
    var el = doc.createElement(etiqueta);
    if (clase) el.className = clase;
    if (texto != null) el.textContent = texto;
    return el;
  }
  var cuenta = 0;
  function idNuevo(prefijo) { cuenta += 1; return prefijo + "-" + cuenta; }

  /* ── Hoja y diálogo ──────────────────────────────────────────────
     Usan <dialog> con showModal(): el navegador atrapa el foco y cierra con Escape.
     Aquí: recordar quién abrió, devolverle el foco al cerrar y cerrar al tocar el velo. */

  var origen = new WeakMap();

  SC.abrir = function (dialogo, disparador) {
    dialogo = porId(dialogo);
    if (!dialogo || dialogo.open) return;
    origen.set(dialogo, disparador || doc.activeElement);
    if (!dialogo.dataset.scListo) {
      dialogo.dataset.scListo = "1";
      dialogo.addEventListener("close", function () {
        var quien = origen.get(dialogo);
        origen.delete(dialogo);
        if (quien && quien.isConnected && typeof quien.focus === "function") quien.focus();
      });
      // Un clic en el velo (fuera de la caja) cierra
      dialogo.addEventListener("click", function (e) {
        if (e.target !== dialogo) return;
        var r = dialogo.getBoundingClientRect();
        var fuera = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        if (fuera) dialogo.close("velo");
      });
    }
    dialogo.showModal();
    // En un diálogo de confirmación el foco inicial va en Cancelar (o en el autofocus que haya)
    var inicial = dialogo.querySelector("[autofocus]") ||
      (dialogo.classList.contains("sc-dialogo") && dialogo.querySelector("[data-sc-cierra]"));
    if (inicial) inicial.focus();
  };

  SC.confirmar = function (op) {
    op = op || {};
    return new Promise(function (resolver) {
      var d = crear("dialog", "sc-dialogo");
      var idT = idNuevo("sc-dlg-t"), idX = idNuevo("sc-dlg-x");
      d.setAttribute("aria-labelledby", idT);
      var t = crear("h2", "sc-dialogo__titulo", op.titulo || "¿Continuar?"); t.id = idT;
      d.appendChild(t);
      if (op.texto) { var x = crear("p", "sc-dialogo__texto", op.texto); x.id = idX; d.setAttribute("aria-describedby", idX); d.appendChild(x); }
      var acc = crear("div", "sc-dialogo__acciones");
      var si = crear("button", "sc-boton sc-boton--primario", op.aceptar || "Continuar");
      var no = crear("button", "sc-boton sc-boton--secundario", op.cancelar || "Cancelar");
      si.type = no.type = "button";
      no.setAttribute("data-sc-cierra", "");
      si.addEventListener("click", function () { d.close("si"); });
      acc.appendChild(si); acc.appendChild(no); // en pantalla: Cancelar a la izquierda por wrap-reverse
      d.appendChild(acc);
      d.addEventListener("close", function () {
        resolver(d.returnValue === "si");
        setTimeout(function () { d.remove(); }, 0);
      });
      doc.body.appendChild(d);
      SC.abrir(d);
      no.focus();
    });
  };

  doc.addEventListener("click", function (e) {
    var abre = e.target.closest && e.target.closest("[data-sc-abre]");
    if (abre) { e.preventDefault(); SC.abrir(abre.getAttribute("data-sc-abre"), abre); return; }
    var cierra = e.target.closest && e.target.closest("[data-sc-cierra]");
    if (cierra) { var d = cierra.closest("dialog"); if (d) d.close("cancelar"); }
  });

  /* ── Toast ──────────────────────────────────────────────────────
     Dos regiones: una cortés para éxito y deshacer, otra de alerta para errores.
     Éxito se va solo a los 5 s, deshacer a los 8 s, error nunca. Pasar el cursor
     o enfocar un toast detiene su cuenta. */

  var regiones = null;
  function prepararRegiones() {
    if (regiones) return false;
    var caja = crear("div", "sc-toasts");
    var cortes = crear("div", "sc-toasts__region"); cortes.setAttribute("aria-live", "polite");
    var alerta = crear("div", "sc-toasts__region"); alerta.setAttribute("role", "alert");
    caja.appendChild(cortes); caja.appendChild(alerta);
    doc.body.appendChild(caja);
    regiones = { cortes: cortes, alerta: alerta };
    return true;
  }

  function quitar(t) {
    if (t.dataset.saliendo) return;
    t.dataset.saliendo = "1";
    setTimeout(function () { t.remove(); }, 250);
  }

  SC.toast = function (texto, op) {
    op = op || {};
    var tipo = op.tipo || "exito";
    var recien = prepararRegiones();
    var t = crear("div", "sc-toast" + (tipo !== "exito" ? " sc-toast--" + tipo : ""));
    t.appendChild(crear("p", "sc-toast__texto", texto));
    if (op.accion) {
      var b = crear("button", "sc-boton sc-boton--texto sc-boton--compacto", op.accion.texto);
      b.type = "button";
      b.addEventListener("click", function () { if (op.accion.alHacer) op.accion.alHacer(); quitar(t); });
      t.appendChild(b);
    }
    if (tipo === "error" || op.cerrable) {
      var c = crear("button", "sc-boton sc-boton--texto sc-boton--compacto", "Cerrar");
      c.type = "button";
      c.addEventListener("click", function () { quitar(t); });
      t.appendChild(c);
    }
    var duracion = op.duracion != null ? op.duracion : (tipo === "error" ? 0 : tipo === "deshacer" ? 8000 : 5000);
    if (duracion > 0) {
      var reloj = null, resta = duracion, desde = 0;
      var corre = function () { desde = Date.now(); reloj = setTimeout(function () { quitar(t); }, resta); };
      var para = function () { if (reloj) { clearTimeout(reloj); reloj = null; resta -= Date.now() - desde; } };
      t.addEventListener("mouseenter", para); t.addEventListener("focusin", para);
      t.addEventListener("mouseleave", corre); t.addEventListener("focusout", corre);
      corre();
    }
    var region = tipo === "error" ? regiones.alerta : regiones.cortes;
    // Una región recién creada necesita un momento para que el lector de pantalla la registre
    if (recien) setTimeout(function () { region.appendChild(t); }, 120);
    else region.appendChild(t);
    return { cerrar: function () { quitar(t); } };
  };

  /* ── Botón cargando ───────────────────────────────────────────── */

  SC.cargando = function (boton, si) {
    boton = porId(boton);
    if (!boton) return;
    if (si) {
      // El texto suelto va en un span para que el CSS lo oculte sin cambiar el ancho
      Array.prototype.slice.call(boton.childNodes).forEach(function (n) {
        if (n.nodeType === 3 && n.textContent.trim()) { var s = crear("span"); n.replaceWith(s); s.appendChild(n); }
      });
      boton.setAttribute("aria-busy", "true");
      boton.setAttribute("aria-disabled", "true");
    } else {
      boton.removeAttribute("aria-busy");
      boton.removeAttribute("aria-disabled");
    }
  };
  // Un botón ocupado o deshabilitado con aria no dispara su acción
  doc.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest('.sc-boton[aria-disabled="true"]');
    if (b) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  /* ── Error de campo ───────────────────────────────────────────── */

  SC.errorCampo = function (control, mensaje) {
    control = porId(control);
    if (!control) return;
    var campo = control.closest(".sc-campo") || control.parentElement;
    var p = campo.querySelector(".sc-campo__error");
    var ids = (control.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean);
    if (mensaje) {
      if (!p) { p = crear("p", "sc-campo__error"); p.id = idNuevo((control.id || "sc-campo") + "-error"); campo.appendChild(p); }
      p.textContent = mensaje;
      p.hidden = false;
      if (ids.indexOf(p.id) < 0) ids.push(p.id);
      control.setAttribute("aria-invalid", "true");
    } else {
      control.removeAttribute("aria-invalid");
      if (p) { p.hidden = true; ids = ids.filter(function (i) { return i !== p.id; }); }
    }
    if (ids.length) control.setAttribute("aria-describedby", ids.join(" "));
    else control.removeAttribute("aria-describedby");
  };

  /* ── Segmento ─────────────────────────────────────────────────────
     Las flechas ya mueven la selección en un grupo de radios. Se suman Inicio y Fin,
     y se saltan las opciones deshabilitadas. */

  doc.addEventListener("keydown", function (e) {
    if (e.key !== "Home" && e.key !== "End") return;
    var grupo = e.target.closest && e.target.closest(".sc-segmento, .sc-chips[role=radiogroup]");
    if (!grupo || e.target.type !== "radio") return;
    var radios = Array.prototype.filter.call(grupo.querySelectorAll('input[type="radio"]'), function (r) { return !r.disabled; });
    if (!radios.length) return;
    var r = e.key === "Home" ? radios[0] : radios[radios.length - 1];
    e.preventDefault();
    r.focus();
    if (!r.checked) { r.checked = true; r.dispatchEvent(new Event("change", { bubbles: true })); }
  });

  /* ── Tabla ordenable ──────────────────────────────────────────────
     <th scope="col"><button class="sc-tabla__orden">LST</button></th>. Una columna con
     class="sc-num" ordena como número. El valor de orden puede ir en data-orden de la celda. */

  function valorCelda(fila, i, numero) {
    var c = fila.children[i];
    if (!c) return numero ? -Infinity : "";
    var v = c.hasAttribute("data-orden") ? c.getAttribute("data-orden") : c.textContent.trim();
    if (!numero) return v;
    var n = parseFloat(v.replace(/−/g, "-").replace(/[^\d.eE+\-]/g, ""));
    return isNaN(n) ? -Infinity : n;
  }

  function aplicarOrden(tabla) {
    var th = tabla.querySelector('thead th[aria-sort="ascending"], thead th[aria-sort="descending"]'), cuerpo = tabla.tBodies[0];
    if (!th || !cuerpo) return;
    var i = Array.prototype.indexOf.call(th.parentElement.children, th);
    var numero = th.classList.contains("sc-num"), sube = th.getAttribute("aria-sort") === "ascending";
    var filas = Array.prototype.slice.call(cuerpo.rows);
    filas.sort(function (a, b) {
      var x = valorCelda(a, i, numero), y = valorCelda(b, i, numero);
      var r = numero ? x - y : String(x).localeCompare(String(y), "es", { numeric: true });
      return sube ? r : -r;
    });
    filas.forEach(function (f) { cuerpo.appendChild(f); });
  }
  SC.ordenarTabla = function (tabla) {
    tabla = porId(tabla);
    if (!tabla) return;
    // Ya activa: llegaron filas nuevas, y quedan en el orden que la persona haya elegido
    if (tabla.dataset.scOrden) { aplicarOrden(tabla); return; }
    tabla.dataset.scOrden = "1";
    tabla.addEventListener("click", function (e) {
      var b = e.target.closest(".sc-tabla__orden");
      if (!b) return;
      var th = b.closest("th"), sube = th.getAttribute("aria-sort") !== "ascending";
      Array.prototype.forEach.call(th.parentElement.children, function (h) { if (h !== th) h.removeAttribute("aria-sort"); });
      th.setAttribute("aria-sort", sube ? "ascending" : "descending");
      aplicarOrden(tabla);
    });
  };

  /* ── <sc-barra> y <sc-pie> ───────────────────────────────────── */

  var VIAS = [
    { id: "via-a", texto: "Región", ruta: "via-a/" },
    { id: "via-b", texto: "Hermosillo", ruta: "via-b/" },
    { id: "metodo", texto: "Método", ruta: "metodo/" }
  ];

  function definir(nombre, clase) {
    if (raiz.customElements && !raiz.customElements.get(nombre)) raiz.customElements.define(nombre, clase);
  }

  if (raiz.customElements) {
    class Barra extends HTMLElement {
      connectedCallback() {
        if (this.dataset.scListo) return;
        this.dataset.scListo = "1";
        var base = this.getAttribute("raiz") || "/";
        var actual = this.getAttribute("actual");
        var destino = this.getAttribute("contenido") || "contenido";
        this.textContent = "";

        var saltar = crear("a", "sc-saltar", "Saltar al contenido");
        saltar.href = "#" + destino;
        // Lleva el foco sin cambiar la dirección: Región guarda ahí la consulta, y Atrás no debe pasar por este salto
        saltar.addEventListener("click", function (e) {
          var contenido = document.getElementById(destino);
          if (!contenido) return;
          e.preventDefault();
          contenido.focus(); contenido.scrollIntoView();
        });

        var variante = this.getAttribute("variante");   // "cristal": flota sobre la escena (tema térmico)
        var barra = crear("header", "sc-barra" + (variante ? " sc-barra--" + variante : ""));
        var marca = crear("a", "sc-barra__marca");
        marca.href = base;
        var logo = crear("img", "sc-barra__logo");
        logo.src = base + "compartido/marca/logo-96.png"; logo.alt = ""; logo.width = 30; logo.height = 30;
        marca.appendChild(logo);
        marca.appendChild(doc.createTextNode("SunCity"));
        var nav = crear("nav"); nav.setAttribute("aria-label", "Secciones");
        var lista = crear("ul", "sc-barra__nav");
        VIAS.forEach(function (v) {
          var li = crear("li"), a = crear("a", null, v.texto);
          a.href = base + v.ruta;
          if (v.id === actual) a.setAttribute("aria-current", "page");
          li.appendChild(a); lista.appendChild(li);
        });
        nav.appendChild(lista);
        barra.appendChild(marca); barra.appendChild(nav);
        this.appendChild(saltar); this.appendChild(barra);
      }
    }
    definir("sc-barra", Barra);

    class Pie extends HTMLElement {
      static get observedAttributes() { return ["metadatos", "datos"]; }

      attributeChangedCallback(nombre) {
        if (nombre === "metadatos" && this.detalleDatos) this.actualizarMetadatos();
        if (nombre === "datos" && this.versionDatos) this.actualizarVersionDatos();
      }

      actualizarVersionDatos() {
        var datos = this.getAttribute("datos");
        this.versionDatos.hidden = !datos;
        this.versionDatos.textContent = datos ? "Datos: " + datos : "";
      }

      actualizarMetadatos() {
        var detalle = this.detalleDatos;
        var enlace = detalle.querySelector("a");
        var lista = detalle.querySelector("ul");
        var estado = detalle.querySelector("[role='status']");
        var ruta = this.getAttribute("metadatos");
        detalle.hidden = !ruta;
        enlace.href = ruta || "#";
        lista.replaceChildren();
        estado.textContent = "";
        var consultada = false;
        var cargar = async function () {
          if (!detalle.open || consultada || !ruta) return;
          consultada = true;
          estado.textContent = "Cargando procedencia de los datos.";
          try {
            var respuesta = await fetch(enlace.href);
            if (!respuesta.ok) throw new Error(respuesta.status);
            var m = await respuesta.json();
            if (detalle.ontoggle !== cargar) return;
            var producto = (m.productos || []).map(function (p) { return p.producto; }).join(", ");
            var version = m.version || {}, fechas = m.fechas || {};
            // Solo el día, tal como viene en el archivo: convertirlo a la hora del navegador podría moverlo a otro
            var dia = /^(\d{4})-(\d\d)-(\d\d)/.exec(fechas.descarga || fechas.descarga_mas_reciente || fechas.generado || "");
            [
              ["Fuente", m.fuente],
              ["Producto", producto],
              ["Versión", version.api_power || version.coleccion_modis],
              ["Fecha", dia && new Date(+dia[1], dia[2] - 1, +dia[3]).toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric" })],
              ["Completitud", m.completitud && m.completitud.regla]
            ].forEach(function (par) {
              if (par[1]) lista.appendChild(crear("li", null, par[0] + ": " + par[1]));
            });
            estado.textContent = "";
          } catch (error) {
            if (detalle.ontoggle !== cargar) return;
            consultada = false;
            estado.textContent = "No se pudo cargar la procedencia. Cierra y vuelve a abrir para reintentar.";
          }
        };
        detalle.ontoggle = cargar;
        if (detalle.open) cargar();
      }

      connectedCallback() {
        if (this.dataset.scListo) return;
        this.dataset.scListo = "1";
        var base = this.getAttribute("raiz") || "/";
        // Los párrafos propios de la página (sus fuentes) se conservan; sin ellos va el texto general
        var propios = Array.prototype.slice.call(this.querySelectorAll(":scope > p"));
        this.textContent = "";

        var pie = crear("footer", "sc-pie");
        if (propios.length) propios.forEach(function (p) { pie.appendChild(p); });
        else pie.appendChild(crear("p", null, "Datos: NASA POWER (MERRA-2), MODIS y ECOSTRESS."));
        var linea = crear("p");
        var metodo = crear("a", null, "Método, fuentes y límites"); metodo.href = base + "metodo/";
        linea.appendChild(metodo);
        pie.appendChild(linea);

        var versiones = crear("p", "sc-pie__versiones");
        this.versionDatos = crear("span");
        versiones.appendChild(this.versionDatos);
        this.actualizarVersionDatos();
        versiones.appendChild(crear("span", null, "Software: " + (this.getAttribute("software") || SC.VERSION)));
        pie.appendChild(versiones);
        this.detalleDatos = crear("details");
        this.detalleDatos.appendChild(crear("summary", null, "Procedencia de los datos"));
        var estadoDatos = crear("p");
        estadoDatos.setAttribute("role", "status");
        this.detalleDatos.appendChild(estadoDatos);
        this.detalleDatos.appendChild(crear("ul"));
        this.detalleDatos.appendChild(crear("a", null, "Ver metadatos completos"));
        pie.appendChild(this.detalleDatos);
        this.actualizarMetadatos();
        pie.appendChild(crear("p", null, "Proyecto SunCity, NASA Space Apps Challenge 2026, Hermosillo."));
        this.appendChild(pie);
      }
    }
    definir("sc-pie", Pie);
  }

  /* ── Marco de tabla con desplazamiento ────────────────────────────
     Una tabla más ancha que su marco solo se puede leer completa desplazándola: el marco recibe
     el foco (tabindex="0") y un nombre, para moverlo con las flechas sin ratón (WCAG 2.1.1).
     Se revisa al cargar, al cambiar el ancho y cuando una página agrega tablas después. */
  SC.marcosTabla = function () {
    Array.prototype.forEach.call(doc.querySelectorAll(".sc-tabla-marco"), function (m) {
      var desborda = m.scrollWidth > m.clientWidth + 1;
      var propio = m.hasAttribute("data-sc-desplazable");
      if (desborda && !m.hasAttribute("tabindex")) {
        var titulo = m.querySelector("caption");
        m.setAttribute("tabindex", "0");
        m.setAttribute("data-sc-desplazable", "");
        if (!m.hasAttribute("role")) {
          m.setAttribute("role", "region");
          m.setAttribute("data-sc-rol-desplazable", "");
        }
        if (!m.hasAttribute("aria-label") && !m.hasAttribute("aria-labelledby")) {
          m.setAttribute("aria-label", (titulo && titulo.textContent.trim() ? titulo.textContent.trim() + ". " : "") +
            "Tabla con desplazamiento horizontal");
          m.setAttribute("data-sc-etiqueta-desplazable", "");
        }
      } else if (!desborda && propio) {
        m.removeAttribute("tabindex");
        m.removeAttribute("data-sc-desplazable");
        if (m.hasAttribute("data-sc-rol-desplazable")) {
          m.removeAttribute("data-sc-rol-desplazable");
          m.removeAttribute("role");
        }
        if (m.hasAttribute("data-sc-etiqueta-desplazable")) {
          m.removeAttribute("data-sc-etiqueta-desplazable");
          m.removeAttribute("aria-label");
        }
      }
    });
  };
  var turnoMarcos = 0;
  function revisarMarcos() {
    if (turnoMarcos) return;
    turnoMarcos = raiz.requestAnimationFrame(function () { turnoMarcos = 0; SC.marcosTabla(); });
  }

  /* ── Filas que se deslizan ────────────────────────────────────────
     Si lo que recibe el foco solo asoma en una fila con desplazamiento horizontal, el navegador lo deja así. Aquí se trae
     completo, con lugar para el desvanecido de las orillas (WCAG 2.4.11). Con el dedo o el ratón se espera al clic: moverlo
     al bajar el dedo haría que el toque cayera en otra parte. */
  doc.addEventListener("focusin", function (e) { if (e.target.matches(":focus-visible")) traerEnSuFila(e.target.closest("label") || e.target); });
  doc.addEventListener("click", function (e) { var opcion = e.target.closest("label"); if (opcion) traerEnSuFila(opcion); });
  function traerEnSuFila(pieza) {
    for (var fila = pieza.parentElement; fila && fila !== doc.body; fila = fila.parentElement) {
      if (fila.scrollWidth <= fila.clientWidth + 1 || !/auto|scroll/.test(getComputedStyle(fila).overflowX)) continue;
      var p = pieza.getBoundingClientRect(), f = fila.getBoundingClientRect();
      if (p.left < f.left + 14 || p.right > f.right - 40) fila.scrollBy({ left: (p.left + p.right - f.left - f.right) / 2 });
      return;
    }
  }

  /* ── Arranque ─────────────────────────────────────────────────── */

  function iniciar() {
    Array.prototype.forEach.call(doc.querySelectorAll("table.sc-tabla[data-sc-ordenable]"), SC.ordenarTabla);
    SC.marcosTabla();
    raiz.addEventListener("resize", revisarMarcos);
    if (raiz.MutationObserver) new MutationObserver(function (cambios) {
      for (var i = 0; i < cambios.length; i++) {
        var n = cambios[i].addedNodes;
        for (var j = 0; j < n.length; j++) {
          if (n[j].nodeType === 1 && (n[j].matches(".sc-tabla-marco") || n[j].querySelector(".sc-tabla-marco"))) { revisarMarcos(); return; }
        }
      }
    }).observe(doc.body, { childList: true, subtree: true });
  }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})(window);
