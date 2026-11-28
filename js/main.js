/* TMVS — interações gerais do site */
(function () {
  'use strict';
  var WA = '5511941900116';
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- menu mobile ---------- */
  var nav = $('#nav'), scrim = $('.scrim'), menuBtn = $('.menu-btn');
  function toggleNav(open) {
    if (!nav) return;
    nav.classList.toggle('open', open);
    if (scrim) scrim.classList.toggle('on', open);
    if (menuBtn) menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    document.body.style.overflow = open ? 'hidden' : '';
  }
  if (menuBtn) menuBtn.addEventListener('click', function () { toggleNav(true); });
  if (scrim) scrim.addEventListener('click', function () { toggleNav(false); });
  $$('.nav-close, #nav a').forEach(function (a) { a.addEventListener('click', function () { toggleNav(false); }); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') toggleNav(false); });

  /* ---------- header + progresso de rolagem ---------- */
  var header = $('.header'), bar = $('.progress i');
  var routeEl = $('.route');
  var parallaxEls = $$('[data-parallax]');
  function onScroll() {
    var y = window.scrollY || document.documentElement.scrollTop;
    var h = document.documentElement.scrollHeight - window.innerHeight;
    if (header) header.classList.toggle('scrolled', y > 40);
    if (bar) bar.style.width = (h > 0 ? (y / h) * 100 : 0) + '%';
    if (routeEl) {
      var r = routeEl.getBoundingClientRect();
      var p = (window.innerHeight * 0.85 - r.top) / (window.innerHeight * 0.55 + r.height * 0.4);
      p = Math.max(0, Math.min(1, p));
      routeEl.style.setProperty('--p', p.toFixed(3));
      var steps = $$('.step', routeEl);
      steps.forEach(function (s, i) { s.classList.toggle('on', p >= i / (steps.length - 1) - 0.02); });
    }
    if (!reduce) parallaxEls.forEach(function (el) {
      var rr = el.getBoundingClientRect();
      if (rr.bottom < 0 || rr.top > window.innerHeight) return;
      var off = (rr.top + rr.height / 2 - window.innerHeight / 2) * (parseFloat(el.dataset.parallax) || 0.08);
      el.style.transform = 'translate3d(0,' + off.toFixed(1) + 'px,0)';
    });
  }
  var ticking = false;
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; requestAnimationFrame(function () { onScroll(); ticking = false; }); }
  }, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();

  /* ---------- link ativo no menu (âncoras da home) ---------- */
  var anchors = $$('#nav a.link[href*="#"]').filter(function (a) { return a.pathname === location.pathname || a.getAttribute('href').charAt(0) === '#'; });
  if ('IntersectionObserver' in window && anchors.length) {
    var map = {};
    anchors.forEach(function (a) { var id = a.hash.slice(1); var el = id && document.getElementById(id); if (el) map[id] = a; });
    var spy = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (e.isIntersecting && map[e.target.id]) {
          anchors.forEach(function (a) { a.classList.remove('active'); });
          map[e.target.id].classList.add('active');
        }
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    Object.keys(map).forEach(function (id) { spy.observe(document.getElementById(id)); });
  }

  /* ---------- reveal ---------- */
  var rev = $$('.reveal');
  if ('IntersectionObserver' in window && !reduce) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    rev.forEach(function (el, i) {
      if (!el.style.getPropertyValue('--d') && el.dataset.d) el.style.setProperty('--d', el.dataset.d + 's');
      io.observe(el);
    });
  } else rev.forEach(function (el) { el.classList.add('in'); });
  // o que já está no topo da página aparece sem depender da rolagem
  setTimeout(function () { $$('.hero .reveal').forEach(function (el) { el.classList.add('in'); }); }, 250);

  /* ---------- slideshow do hero ---------- */
  var slides = $$('.hero-slides .slide');
  var slideBox = $('.hero-slides');
  if (slideBox) { slideBox.classList.add('init'); setTimeout(function () { slideBox.classList.remove('init'); }, 300); }
  var dotsWrap = $('.hero-dots');
  if (slides.length > 1) {
    var cur = 0, timer, DUR = 6500;
    var dots = slides.map(function (_, i) {
      var b = document.createElement('button');
      b.type = 'button'; b.setAttribute('aria-label', 'Foto ' + (i + 1));
      b.style.setProperty('--dur', DUR + 'ms');
      b.addEventListener('click', function () { go(i, true); });
      if (dotsWrap) dotsWrap.appendChild(b);
      return b;
    });
    function go(i, manual) {
      slides[cur].classList.remove('active');
      dots[cur].classList.remove('on');
      cur = (i + slides.length) % slides.length;
      slides[cur].classList.add('active');
      void dots[cur].offsetWidth;
      dots[cur].classList.add('on');
      clearTimeout(timer);
      timer = setTimeout(function () { go(cur + 1); }, DUR);
    }
    slides[0].classList.add('active');
    go(0);
  } else if (slides[0]) slides[0].classList.add('active');

  /* ---------- texto rotativo ---------- */
  var rot = $('#rotator');
  if (rot) {
    var words = rot.dataset.words.split('|'), wi = 0;
    setInterval(function () {
      wi = (wi + 1) % words.length;
      rot.textContent = words[wi];
      rot.style.animation = 'none'; void rot.offsetWidth; rot.style.animation = '';
    }, 2200);
  }

  /* ---------- tilt 3D ---------- */
  if (!reduce && window.matchMedia('(hover:hover)').matches) {
    $$('.svc, .vehicle').forEach(function (el) {
      el.addEventListener('mousemove', function (e) {
        var r = el.getBoundingClientRect();
        var x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        el.style.transform = 'perspective(900px) rotateX(' + (-y * 7).toFixed(2) + 'deg) rotateY(' + (x * 9).toFixed(2) + 'deg) translateY(-6px)';
      });
      el.addEventListener('mouseleave', function () { el.style.transform = ''; });
    });
  }

  /* ---------- lightbox ---------- */
  var items = $$('.g-item');
  if (items.length) {
    var lb = document.createElement('div');
    lb.className = 'lb'; lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-modal', 'true');
    lb.innerHTML = '<button class="x" aria-label="Fechar"><svg class="icon"><use href="#i-close"/></svg></button><button class="pv" aria-label="Anterior"><svg class="icon" style="transform:rotate(180deg)"><use href="#i-arrow"/></svg></button><img alt=""><button class="nx" aria-label="Próxima"><svg class="icon"><use href="#i-arrow"/></svg></button><p></p>';
    document.body.appendChild(lb);
    var li = 0, limg = $('img', lb), lcap = $('p', lb);
    function show(i) {
      li = (i + items.length) % items.length;
      var im = $('img', items[li]);
      limg.src = im.dataset.full || im.src; limg.alt = im.alt;
      lcap.textContent = (items[li].querySelector('figcaption') || {}).textContent || '';
      limg.style.animation = 'none'; void limg.offsetWidth; limg.style.animation = '';
    }
    function open(i) { show(i); lb.classList.add('open'); document.body.style.overflow = 'hidden'; $('.x', lb).focus(); }
    function close() { lb.classList.remove('open'); document.body.style.overflow = ''; }
    items.forEach(function (it, i) {
      it.tabIndex = 0; it.setAttribute('role', 'button');
      it.addEventListener('click', function () { open(i); });
      it.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(i); } });
    });
    $('.x', lb).addEventListener('click', close);
    $('.pv', lb).addEventListener('click', function () { show(li - 1); });
    $('.nx', lb).addEventListener('click', function () { show(li + 1); });
    lb.addEventListener('click', function (e) { if (e.target === lb) close(); });
    document.addEventListener('keydown', function (e) {
      if (!lb.classList.contains('open')) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight') show(li + 1);
      if (e.key === 'ArrowLeft') show(li - 1);
    });
    var sx = null;
    lb.addEventListener('touchstart', function (e) { sx = e.touches[0].clientX; }, { passive: true });
    lb.addEventListener('touchend', function (e) {
      if (sx === null) return; var dx = e.changedTouches[0].clientX - sx;
      if (Math.abs(dx) > 50) show(li + (dx < 0 ? 1 : -1)); sx = null;
    });
  }

  /* ---------- bolha do WhatsApp ---------- */
  var bubble = $('.wa-bubble');
  if (bubble) {
    var dismissed = false;
    try { dismissed = sessionStorage.getItem('tmvs-bubble') === '1'; } catch (e) {}
    if (!dismissed) setTimeout(function () { bubble.classList.add('show'); }, 5500);
    $('button', bubble).addEventListener('click', function () {
      bubble.classList.remove('show');
      try { sessionStorage.setItem('tmvs-bubble', '1'); } catch (e) {}
    });
  }

  /* ---------- SOS: enviar localização por WhatsApp ---------- */
  $$('[data-sos]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var label = btn.querySelector('span');
      var original = label ? label.textContent : '';
      function go(text) { window.open('https://wa.me/' + WA + '?text=' + encodeURIComponent(text), '_blank', 'noopener'); }
      if (!navigator.geolocation) { go('Olá! Preciso de guincho agora. Pode me atender?'); return; }
      if (label) label.textContent = 'Buscando sua localização…';
      btn.disabled = true;
      navigator.geolocation.getCurrentPosition(function (pos) {
        var c = pos.coords.latitude.toFixed(6) + ',' + pos.coords.longitude.toFixed(6);
        go('*URGENTE – preciso de guincho agora!*\nMinha localização: https://www.google.com/maps?q=' + c + '\nPode me atender?');
        if (label) label.textContent = original; btn.disabled = false;
      }, function () {
        go('Olá! Preciso de guincho agora. Vou te passar a minha localização aqui.');
        if (label) label.textContent = original; btn.disabled = false;
      }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 20000 });
    });
  });

  /* ---------- botões que levam o modo ao orçamento ---------- */
  $$('[data-quote-mode]').forEach(function (a) {
    a.addEventListener('click', function () {
      try { sessionStorage.setItem('tmvs-mode', a.dataset.quoteMode); } catch (e) {}
      window.dispatchEvent(new CustomEvent('tmvs:mode', { detail: a.dataset.quoteMode }));
    });
  });

  var yr = $('#year'); if (yr) yr.textContent = new Date().getFullYear();
})();
