/* TMVS — painel de orçamento: mapa (origem → destino) e envio por WhatsApp */
(function () {
  'use strict';
  var WA = '5511941900116';
  var root = document.getElementById('orcamento');
  if (!root) return;
  var $ = function (s, c) { return (c || root).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || root).querySelectorAll(s)); };

  var form = $('#qform');
  var fixed = root.dataset.fixed || '';          // 'guincho' | 'transporte' | ''
  var mode = fixed || 'guincho';
  try { var saved = sessionStorage.getItem('tmvs-mode'); if (!fixed && saved) mode = saved; } catch (e) {}

  var state = { A: null, B: null, km: null, min: null, picking: null };
  var map, mA, mB, line, lineBase, truck, anim, routeCtl;

  /* ---------- modo (guincho / transporte) ---------- */
  function setMode(m) {
    mode = m;
    form.dataset.mode = m;
    $$('.qtabs button').forEach(function (b) { b.classList.toggle('on', b.dataset.mode === m); b.setAttribute('aria-selected', b.dataset.mode === m); });
    $$('[data-for]').forEach(function (el) { el.hidden = el.dataset.for !== m; });
    updatePreview();
  }
  $$('.qtabs button').forEach(function (b) { b.addEventListener('click', function () { setMode(b.dataset.mode); }); });
  window.addEventListener('tmvs:mode', function (e) { if (!fixed) setMode(e.detail); });

  /* ---------- helpers ---------- */
  function fmtKm(km) { return km < 10 ? km.toFixed(1).replace('.', ',') : Math.round(km).toString(); }
  function fmtMin(min) {
    min = Math.max(1, Math.round(min));
    if (min < 60) return min + ' min';
    var h = Math.floor(min / 60), m = min % 60;
    return h + ' h' + (m ? ' ' + (m < 10 ? '0' + m : m) : '');
  }
  function shortAddr(r) {
    var a = r.address || {};
    var road = a.road || a.pedestrian || a.suburb || a.neighbourhood || '';
    var num = a.house_number ? ', ' + a.house_number : '';
    var city = a.city || a.town || a.village || a.municipality || a.county || '';
    var bairro = a.suburb || a.neighbourhood || '';
    var st = a.state_code || (a.state || '');
    var parts = [];
    if (road) parts.push(road + num);
    if (bairro && bairro !== road) parts.push(bairro);
    if (city) parts.push(city);
    if (!parts.length) return (r.display_name || '').split(',').slice(0, 3).join(',').trim();
    var s = parts.join(', ');
    if (st && /^[A-Z]{2}$/.test(st)) s += ' - ' + st;
    return s;
  }
  function debounce(fn, ms) { var t; return function () { var a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms); }; }

  /* ---------- geocodificação (OpenStreetMap / Nominatim) ---------- */
  var NOM = 'https://nominatim.openstreetmap.org';
  function search(q) {
    var url = NOM + '/search?format=jsonv2&addressdetails=1&limit=6&countrycodes=br&accept-language=pt-BR&viewbox=-48.6,-22.2,-44.0,-25.4&q=' + encodeURIComponent(q);
    return fetch(url, { headers: { 'Accept': 'application/json' } }).then(function (r) { if (!r.ok) throw new Error('geo'); return r.json(); });
  }
  function reverse(lat, lng) {
    var url = NOM + '/reverse?format=jsonv2&addressdetails=1&zoom=18&accept-language=pt-BR&lat=' + lat + '&lon=' + lng;
    return fetch(url).then(function (r) { if (!r.ok) throw new Error('geo'); return r.json(); });
  }

  /* ---------- mapa ---------- */
  function pinIcon(letter, cls) {
    return L.divIcon({ className: '', html: '<div class="pin ' + cls + '"><span>' + letter + '</span></div>', iconSize: [34, 34], iconAnchor: [17, 34] });
  }
  var TRUCK_SVG = '<svg viewBox="0 0 200 80" xmlns="http://www.w3.org/2000/svg"><rect x="8" y="42" width="118" height="7" rx="2" fill="#c9ced6"/><path d="M8 42l-6 9h12z" fill="#aab1bd"/><rect x="10" y="49" width="170" height="9" rx="2" fill="#17294a"/><path d="M122 58V22h28l20 18 12 4v14z" fill="#17294a"/><path d="M128 27h19l15 13h-34z" fill="#9fc3e8"/><rect x="122" y="46" width="60" height="4" fill="#f26a1b"/><rect x="131" y="16" width="14" height="6" rx="2" fill="#f26a1b"/><g fill="#0b1628"><circle cx="40" cy="62" r="11"/><circle cx="98" cy="62" r="11"/><circle cx="158" cy="62" r="11"/></g><g fill="#c9ced6"><circle cx="40" cy="62" r="4.5"/><circle cx="98" cy="62" r="4.5"/><circle cx="158" cy="62" r="4.5"/></g></svg>';

  function initMap() {
    var holder = $('#map');
    if (typeof L === 'undefined') {
      var f = $('.map-fallback'); if (f) f.style.display = 'grid';
      return;
    }
    map = L.map(holder, { scrollWheelZoom: false, zoomControl: false }).setView([-23.5228, -46.1883], 10);
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
    // rolagem com o mouse só depois de clicar no mapa (evita travar a página)
    map.on('click', function (e) {
      if (state.picking) { setPoint(state.picking, e.latlng, null, true); setPicking(null); return; }
      map.scrollWheelZoom.enable();
    });
    map.on('mouseout', function () { if (map.scrollWheelZoom.enabled()) map.scrollWheelZoom.disable(); });
    setTimeout(function () { map.invalidateSize(); }, 300);
  }

  function setPicking(which) {
    state.picking = which;
    $('.map-wrap').classList.toggle('picking', !!which);
    $$('.map-tools button[data-pick]').forEach(function (b) { b.classList.toggle('on', b.dataset.pick === which); });
  }
  $$('.map-tools button[data-pick]').forEach(function (b) {
    b.addEventListener('click', function () { setPicking(state.picking === b.dataset.pick ? null : b.dataset.pick); });
  });

  function setPoint(which, latlng, label, doReverse) {
    var p = { lat: +(+latlng.lat).toFixed(6), lng: +(+latlng.lng).toFixed(6), label: label || '' };
    state[which] = p;
    var input = $('#' + (which === 'A' ? 'origem' : 'destino'));
    if (label) input.value = label;
    clearBad(input);
    if (map) {
      var marker = which === 'A' ? mA : mB;
      if (!marker) {
        marker = L.marker([p.lat, p.lng], { icon: pinIcon(which, which === 'A' ? 'a' : 'b'), draggable: true }).addTo(map);
        marker.on('dragend', function () { var ll = marker.getLatLng(); setPoint(which, ll, null, true); });
        if (which === 'A') mA = marker; else mB = marker;
      } else marker.setLatLng([p.lat, p.lng]);
    }
    if (doReverse) {
      input.value = 'Buscando endereço…';
      reverse(p.lat, p.lng).then(function (r) {
        var t = r && (r.address ? shortAddr(r) : r.display_name) || (p.lat + ', ' + p.lng);
        state[which].label = t; input.value = t; updatePreview();
      }).catch(function () {
        var t = 'Ponto no mapa (' + p.lat + ', ' + p.lng + ')'; state[which].label = t; input.value = t; updatePreview();
      });
    }
    drawRoute();
    updatePreview();
  }

  /* ---------- rota (OSRM) ---------- */
  function haversine(a, b) {
    var R = 6371, dLat = (b.lat - a.lat) * Math.PI / 180, dLng = (b.lng - a.lng) * Math.PI / 180;
    var x = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  function clearRoute() {
    if (line) { map.removeLayer(line); line = null; }
    if (lineBase) { map.removeLayer(lineBase); lineBase = null; }
    stopTruck();
  }
  function setStats(km, min, approx) {
    state.km = km; state.min = min;
    $('#stKm').textContent = km == null ? '—' : (approx ? '≈ ' : '') + fmtKm(km) + ' km';
    $('#stMin').textContent = min == null ? '—' : (approx ? '≈ ' : '') + fmtMin(min);
    var sum = $('#stInline'); if (sum) { sum.hidden = km == null; if (km != null) sum.textContent = '📍 Rota: ' + $('#stKm').textContent + ' · ' + $('#stMin').textContent + ' de viagem'; }
  }
  function drawRoute() {
    if (!state.A || !state.B) { setStats(null, null); if (map) { clearRoute(); if (state.A) map.setView([state.A.lat, state.A.lng], Math.max(map.getZoom(), 14)); else if (state.B) map.setView([state.B.lat, state.B.lng], Math.max(map.getZoom(), 14)); } return; }
    if (routeCtl) routeCtl.abort();
    routeCtl = ('AbortController' in window) ? new AbortController() : { abort: function () {} };
    var url = 'https://router.project-osrm.org/route/v1/driving/' + state.A.lng + ',' + state.A.lat + ';' + state.B.lng + ',' + state.B.lat + '?overview=full&geometries=geojson';
    $('#stStatus').textContent = 'Calculando rota…';
    fetch(url, { signal: routeCtl.signal }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.routes || !j.routes.length) throw new Error('noroute');
      var rt = j.routes[0];
      setStats(rt.distance / 1000, rt.duration / 60, false);
      $('#stStatus').textContent = '';
      if (map) {
        clearRoute();
        var ll = rt.geometry.coordinates.map(function (c) { return [c[1], c[0]]; });
        lineBase = L.polyline(ll, { color: '#0b1628', weight: 10, opacity: .85, lineCap: 'round' }).addTo(map);
        line = L.polyline(ll, { color: '#f26a1b', weight: 5, opacity: 1, lineCap: 'round', dashArray: '1 11', className: 'route-glow' }).addTo(map);
        map.fitBounds(L.latLngBounds(ll), { padding: [60, 60] });
        mA && mA.setZIndexOffset(500); mB && mB.setZIndexOffset(500);
        startTruck(ll);
      }
      updatePreview();
    }).catch(function (e) {
      if (e && e.name === 'AbortError') return;
      var km = haversine(state.A, state.B) * 1.3;
      setStats(km, km / 55 * 60, true);
      $('#stStatus').textContent = 'Rota aproximada (sem conexão com o serviço de rotas).';
      if (map) { clearRoute(); map.fitBounds(L.latLngBounds([[state.A.lat, state.A.lng], [state.B.lat, state.B.lng]]), { padding: [70, 70] }); }
      updatePreview();
    });
  }

  /* caminhãozinho percorrendo a rota */
  function stopTruck() { if (anim) cancelAnimationFrame(anim); anim = null; if (truck && map) { map.removeLayer(truck); } truck = null; }
  function startTruck(ll) {
    stopTruck();
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var cum = [0], i;
    for (i = 1; i < ll.length; i++) cum.push(cum[i - 1] + map.distance(ll[i - 1], ll[i]));
    var total = cum[cum.length - 1]; if (!total) return;
    truck = L.marker(ll[0], { icon: L.divIcon({ className: 'truckmark', html: TRUCK_SVG, iconSize: [60, 24], iconAnchor: [30, 20] }), interactive: false, zIndexOffset: 900 }).addTo(map);
    var DUR = Math.min(14000, Math.max(6000, total / 25)), t0 = performance.now(), PAUSE = 1400, seg = 0;
    function frame(now) {
      var t = (now - t0) % (DUR + PAUSE);
      var k = Math.min(1, t / DUR), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      var d = e * total;
      if (d < cum[seg]) seg = 0;
      while (seg < cum.length - 2 && cum[seg + 1] < d) seg++;
      var f = (d - cum[seg]) / ((cum[seg + 1] - cum[seg]) || 1);
      truck.setLatLng([ll[seg][0] + (ll[seg + 1][0] - ll[seg][0]) * f, ll[seg][1] + (ll[seg + 1][1] - ll[seg][1]) * f]);
      var el = truck.getElement(), svg = el && el.querySelector('svg');
      if (svg) { var dx = ll[Math.min(seg + 1, ll.length - 1)][1] - ll[seg][1]; svg.style.transform = dx < 0 ? 'scaleX(-1)' : 'none'; }
      anim = requestAnimationFrame(frame);
    }
    anim = requestAnimationFrame(frame);
  }

  /* ---------- autocomplete ---------- */
  function bindAutocomplete(which) {
    var input = $('#' + (which === 'A' ? 'origem' : 'destino'));
    var box = $('#sug' + which), hl = -1, results = [];
    function close() { box.classList.remove('show'); hl = -1; }
    function render(list, msg) {
      box.innerHTML = '';
      if (msg) { var li = document.createElement('li'); li.className = 'empty'; li.textContent = msg; box.appendChild(li); }
      list.forEach(function (r, i) {
        var li = document.createElement('li');
        li.innerHTML = '<svg class="icon"><use href="#i-pin"/></svg><div></div>';
        var s = shortAddr(r), full = (r.display_name || '').replace(s.split(',')[0], '').replace(/^[,\s]+/, '');
        li.lastChild.innerHTML = '<span></span><small></small>';
        li.lastChild.firstChild.textContent = s;
        li.lastChild.lastChild.textContent = (r.display_name || '').split(',').slice(-4, -1).join(',').trim();
        li.addEventListener('mousedown', function (e) { e.preventDefault(); pick(i); });
        box.appendChild(li);
      });
      box.classList.add('show');
    }
    function pick(i) {
      var r = results[i]; if (!r) return;
      var label = shortAddr(r);
      close();
      setPoint(which, { lat: r.lat, lng: r.lon }, label, false);
      if (map && !(state.A && state.B)) map.setView([r.lat, r.lon], 15);
    }
    var run = debounce(function () {
      var q = input.value.trim();
      if (q.length < 3) { close(); return; }
      render([], 'Buscando…');
      search(q).then(function (list) {
        results = list;
        if (!list.length) render([], 'Nada encontrado. Tente outro nome ou marque no mapa.');
        else render(list);
      }).catch(function () { render([], 'Não foi possível buscar agora. Marque o ponto no mapa.'); });
    }, 450);
    input.addEventListener('input', function () { state[which] = null; drawRoute(); run(); updatePreview(); });
    input.addEventListener('keydown', function (e) {
      var items = $$('li:not(.empty)', box);
      if (e.key === 'ArrowDown') { e.preventDefault(); hl = Math.min(items.length - 1, hl + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); hl = Math.max(0, hl - 1); }
      else if (e.key === 'Enter' && box.classList.contains('show')) { e.preventDefault(); if (hl >= 0) pick(hl); else if (items.length) pick(0); return; }
      else if (e.key === 'Escape') { close(); return; }
      else return;
      items.forEach(function (li, i) { li.classList.toggle('hl', i === hl); });
    });
    input.addEventListener('blur', function () { setTimeout(close, 150); });
  }
  bindAutocomplete('A'); bindAutocomplete('B');

  /* usar minha localização (origem) */
  $('#btnLocate').addEventListener('click', function () {
    var btn = this;
    if (!navigator.geolocation) { alert('Seu navegador não permite localização. Digite o endereço ou marque no mapa.'); return; }
    btn.classList.add('busy');
    navigator.geolocation.getCurrentPosition(function (pos) {
      btn.classList.remove('busy');
      var ll = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      setPoint('A', ll, 'Minha localização atual', true);
      if (map) map.setView([ll.lat, ll.lng], 15);
    }, function () {
      btn.classList.remove('busy');
      alert('Não consegui pegar sua localização. Libere o acesso no navegador, digite o endereço ou marque no mapa.');
    }, { enableHighAccuracy: true, timeout: 12000 });
  });
  $('#btnSwap').addEventListener('click', function () {
    var a = state.A, b = state.B, ia = $('#origem'), ib = $('#destino');
    var va = ia.value; ia.value = ib.value; ib.value = va;
    state.A = null; state.B = null;
    if (mA) { map.removeLayer(mA); mA = null; } if (mB) { map.removeLayer(mB); mB = null; }
    if (b) setPoint('A', b, b.label, false); if (a) setPoint('B', a, a.label, false);
    updatePreview();
  });
  $('#btnClear').addEventListener('click', function () {
    state.A = state.B = null; $('#origem').value = ''; $('#destino').value = '';
    if (mA) { map.removeLayer(mA); mA = null; } if (mB) { map.removeLayer(mB); mB = null; }
    if (map) { clearRoute(); map.setView([-23.5228, -46.1883], 10); }
    setStats(null, null); updatePreview();
  });

  /* ---------- agendamento ---------- */
  $$('input[name=quando]').forEach(function (r) {
    r.addEventListener('change', function () { $('#when').classList.toggle('show', r.value === 'agendar' && r.checked); updatePreview(); });
  });

  /* ---------- mensagem do WhatsApp ---------- */
  function val(id) { var el = $('#' + id); return el ? el.value.trim() : ''; }
  function checked(name) { return $$('input[name=' + name + ']:checked').map(function (i) { return i.value; }); }
  function gmaps(p) { return 'https://www.google.com/maps?q=' + p.lat + ',' + p.lng; }
  function dateBR(d) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d); return m ? m[3] + '/' + m[2] + '/' + m[1] : d; }
  function buildMessage() {
    var L1 = [];
    var g = mode === 'guincho';
    L1.push('*ORÇAMENTO – TMVS Guinchos e Transportes*');
    L1.push('Serviço: ' + (g ? 'Guincho / Resgate' : 'Transporte de carga'));
    L1.push('Nome: ' + (val('nome') || '—'));
    L1.push('Telefone: ' + (val('fone') || '—'));
    L1.push('');
    if (g) {
      var sit = checked('situacao'); if (sit.length) L1.push('Situação: ' + sit.join(', '));
      var v = [val('vtipo'), val('vmodelo')].filter(Boolean).join(' – '); if (v) L1.push('Veículo: ' + v);
      if (val('vlocal')) L1.push('Local: ' + val('vlocal'));
      if ($('#travado').checked) L1.push('⚠ Rodas travadas / veículo não rola');
    } else {
      if (val('ctipo')) L1.push('Carga: ' + val('ctipo'));
      if (val('cpeso')) L1.push('Peso aproximado: ' + val('cpeso'));
      if (val('cdim')) L1.push('Medidas / quantidade: ' + val('cdim'));
      if (val('ctruck')) L1.push('Veículo desejado: ' + val('ctruck'));
      if ($('#cajuda').checked) L1.push('Precisa de ajudantes para carga/descarga');
    }
    L1.push('');
    var o = state.A ? (state.A.label || val('origem')) : val('origem');
    var d = state.B ? (state.B.label || val('destino')) : val('destino');
    L1.push('📍 Origem: ' + (o || '—'));
    if (state.A) L1.push(gmaps(state.A));
    L1.push('🏁 Destino: ' + (d || '—'));
    if (state.B) L1.push(gmaps(state.B));
    if (state.km != null) L1.push('📏 Distância estimada: ' + $('#stKm').textContent + ' (' + $('#stMin').textContent + ' de viagem)');
    var q = $('input[name=quando]:checked');
    if (q && q.value === 'agendar') {
      L1.push('🗓 Quando: ' + (val('data') ? dateBR(val('data')) : 'a combinar') + (val('hora') ? ' às ' + val('hora') : ''));
    } else L1.push('⏱ Quando: AGORA (urgente)');
    if (val('obs')) { L1.push(''); L1.push('Obs: ' + val('obs')); }
    return L1.join('\n');
  }
  function updatePreview() { var p = $('#msgPreview'); if (p) p.textContent = buildMessage(); }
  form.addEventListener('input', updatePreview);
  form.addEventListener('change', updatePreview);

  /* ---------- validação + envio ---------- */
  function markBad(el, msg) { var f = el.closest('.field'); if (f) { f.classList.add('bad'); var e = $('.err', f); if (e && msg) e.textContent = msg; } }
  function clearBad(el) { var f = el.closest('.field'); if (f) f.classList.remove('bad'); }
  $$('input,select,textarea', form).forEach(function (el) { el.addEventListener('input', function () { clearBad(el); }); });

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var bad = null;
    function need(id, msg) { var el = $('#' + id); if (!el.value.trim()) { markBad(el, msg); bad = bad || el; } }
    need('nome', 'Informe seu nome.');
    var digits = val('fone').replace(/\D/g, '');
    if (digits.length < 10) { markBad($('#fone'), 'Informe um telefone com DDD.'); bad = bad || $('#fone'); }
    need('origem', 'Diga onde o veículo/carga está.');
    need('destino', 'Diga para onde levar.');
    if (bad) { bad.focus(); bad.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    try { localStorage.setItem('tmvs-contact', JSON.stringify({ n: val('nome'), f: val('fone') })); } catch (e) {}
    var url = 'https://wa.me/' + WA + '?text=' + encodeURIComponent(buildMessage());
    var w = window.open(url, '_blank', 'noopener');
    if (!w) location.href = url;
    var ok = $('#sentNote'); if (ok) { ok.hidden = false; }
  });

  $('#fone').addEventListener('input', function () {
    var d = this.value.replace(/\D/g, '').slice(0, 11), o = d;
    if (d.length > 2) o = '(' + d.slice(0, 2) + ') ' + d.slice(2);
    if (d.length > 7) o = '(' + d.slice(0, 2) + ') ' + d.slice(2, d.length - 4) + '-' + d.slice(-4);
    this.value = o;
  });
  try {
    var c = JSON.parse(localStorage.getItem('tmvs-contact') || 'null');
    if (c) { $('#nome').value = c.n || ''; $('#fone').value = c.f || ''; }
  } catch (e) {}

  initMap();
  setMode(mode);
})();
