(() => {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const icon = (id, extra = '') => '<svg aria-hidden="true" class="ico ' + extra + '"><use href="#i-' + id + '"/></svg>';
  const number = (index) => String(index + 1).padStart(2, '0');
  const worlds = [
    { name: 'Collines Guimauve', image: 'collines', boss: 'carrot', story: 'Bondis de biscuit en biscuit jusqu’au portail que garde la Sergente Carotte.' },
    { name: 'Forêt Acidulée', image: 'foret', boss: 'broccoli', story: 'Traverse les clairières de citron vert et saute par-dessus les ondes de choc du Baron Brocoli.' },
    { name: 'Forteresse Cacao', image: 'cacao', boss: 'eggplant', story: 'Franchis les remparts de chocolat et déjoue les tirs de la Reine Aubergine pour libérer le royaume.' }
  ];
  const cast = {
    mallow: { name: 'Capitaine Mallow', role: 'L’aventurier', colors: ['#f69cb4','#b84170','#ffcad8'], story: 'Lunettes sur le front et sucette en main, ce capitaine guimauve ouvre la voie à la résistance.', gift: 'Tirs de sucre rapides', speed: 7.8, jump: 9.6, hp: 4, fire: .22 },
    gummy: { name: 'Gus Gélatine', role: 'Le costaud', colors: ['#efae52','#af642c','#ffdb87'], story: 'Gus encaisse les coups grâce à son corps d’ourson gélifié. Même les légumes les plus coriaces peinent à le faire fondre.', gift: 'Un cœur supplémentaire', speed: 7.2, jump: 9.6, hp: 5, fire: .31 },
    mint: { name: 'Mina Menthe', role: 'L’acrobate', colors: ['#80d4c0','#367d83','#bdf5d9'], story: 'Les bottes de ce macaron à la menthe effleurent à peine le sol. Mina franchit les ravins d’un bond parfumé.', gift: 'Course et saut renforcés', speed: 8.6, jump: 10.4, hp: 4, fire: .31 },
    carrot: { name: 'Sergente Carotte', role: 'La duelliste', colors: ['#f4a16f','#ab5849','#ffd2a1'], story: 'En garde au bout des Collines Guimauve, la Sergente vise droit devant elle. Décale-toi quand elle prépare sa charge.', gift: 'Charge fulgurante', world: 0 },
    broccoli: { name: 'Baron Brocoli', role: 'Le colosse', colors: ['#99bf76','#4b744d','#d5ecaa'], story: 'Le Baron règne sur la Forêt Acidulée. Lorsqu’il frappe le sol, saute au-dessus de l’onde qui se propage autour de lui.', gift: 'Onde de choc', world: 1 },
    eggplant: { name: 'Reine Aubergine', role: 'La souveraine', colors: ['#ba8dda','#73528f','#dfb9f1'], story: 'Depuis sa forteresse en chocolat, la Reine lance ses graines en éventail. Glisse-toi entre les projectiles pour riposter.', gift: 'Salve de graines', world: 2 }
  };
  const sugar = ['mallow', 'gummy', 'mint'];
  const vegetables = ['carrot', 'broccoli', 'eggplant'];
  const storageKey = 'guerre-des-sucreries-v1';
  let stored = {};
  try { stored = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch {}
  const state = {
    hero: sugar.includes(stored.hero) ? stored.hero : 'mallow',
    unlocked: Math.max(0, Math.min(2, Math.floor(Number(stored.unlocked) || 0))),
    wins: Array.isArray(stored.wins) ? [0,1,2].filter(i => stored.wins.includes(i)) : [],
    saves: stored.saves && typeof stored.saves === 'object' ? stored.saves : {},
    bank: Math.max(0, Math.floor(Number(stored.bank) || 0)),
    sound: stored.sound === true,
    firstPerson: stored.firstPerson === true,
    quality: stored.quality === '4k' ? '4k' : 'auto'
  };
  function persist() { try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch {} }
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tone = {
    context: null, clock: null, beat: 0, index: 0, active: false,
    wake() {
      if (!state.sound) return;
      try {
        this.context ||= new (window.AudioContext || window.webkitAudioContext)();
        if (this.context.state === 'suspended') this.context.resume().catch(() => {});
      } catch {}
    },
    note(hz, duration, type = 'sine', volume = .055, delay = 0, end = hz) {
      if (!state.sound || !this.context || this.context.state !== 'running') return;
      const ctx = this.context, t = ctx.currentTime + delay;
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = type; osc.frequency.setValueAtTime(hz, t); osc.frequency.exponentialRampToValueAtTime(Math.max(20, end), t + duration);
      gain.gain.setValueAtTime(.0001,t); gain.gain.exponentialRampToValueAtTime(volume,t + .012); gain.gain.exponentialRampToValueAtTime(.0001,t + duration);
      osc.connect(gain); gain.connect(ctx.destination); osc.start(t); osc.stop(t + duration + .015);
      osc.onended = () => { osc.disconnect(); gain.disconnect(); };
    },
    effect(kind) {
      if (!state.sound) return;
      if (kind === 'jump') this.note(262,.16,'sine',.065,0,490);
      if (kind === 'fire') this.note(580,.12,'triangle',.043,0,175);
      if (kind === 'candy') { this.note(710,.12); this.note(1065,.16,'sine',.045,.075); }
      if (kind === 'damage') this.note(171,.18,'triangle',.08,0,71);
      if (kind === 'hit') this.note(250,.11,'triangle',.055,0,100);
      if (kind === 'check' || kind === 'win') [392,494,587,784].forEach((n,i) => this.note(n,.22,'sine',.055,i*.085));
      if (kind === 'menu') this.note(587,.12,'sine',.04);
    },
    music(playing, index = this.index) {
      this.active = playing; this.index = index; clearInterval(this.clock); this.clock = null;
      if (!playing || !state.sound) return;
      this.wake();
      const tunes = [[0,7,12,9,7,4,2,7,0,4,9,7,2,5,4,2],[0,3,7,10,7,5,3,7,2,5,9,7,5,2,3,5],[0,7,3,10,7,3,2,5,0,3,8,7,5,3,2,7]];
      const roots = [261.63,293.66,220];
      this.clock = setInterval(() => {
        if (document.hidden) return;
        const step = this.beat++ % 16;
        const frequency = roots[index] * 2 ** (tunes[index][step] / 12);
        this.note(frequency,.26,'sine',.021);
        if (step % 4 === 0) this.note(roots[index] * (step === 12 ? .75 : .5),.40,'triangle',.025);
      }, [285,252,304][index]);
    }
  };
  function refreshSound() {
    $$('.audio-btn').forEach(button => {
      const label = state.sound ? 'Couper le son' : 'Activer le son';
      button.setAttribute('aria-label',label); button.title = label;
      button.setAttribute('aria-pressed',String(state.sound));
      button.innerHTML = icon(state.sound ? 'volume' : 'mute');
    });
  }
  function toggleSound() {
    state.sound = !state.sound; persist(); tone.wake(); tone.effect('menu'); tone.music(tone.active); refreshSound();
  }
  $$('.audio-btn').forEach(button => button.addEventListener('click',toggleSound));
  refreshSound();

  const info = $('#info-dialog'), gameDialog = $('#game-dialog');
  function keepScroll() { document.body.classList.toggle('modal-open',info.open || gameDialog.open); }
  function openInfo(content) {
    $('#info-body').innerHTML = content;
    if (!info.open) info.showModal();
    keepScroll();
  }
  $('[data-close-info]').addEventListener('click',() => info.close());
  info.addEventListener('close',keepScroll);
  info.addEventListener('click',event => {
    if (event.target !== info) return;
    const r = info.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) info.close();
  });
  function controlRows() {
    return '<ul class="control-list">' + [
      ['Se déplacer','<kbd>ZQSD</kbd> / <kbd>WASD</kbd> / <kbd>Flèches</kbd>'],
      ['Sauter · double saut','<kbd>Espace</kbd>'],
      ['Tirer du sucre','<kbd>F</kbd> / <kbd>Clic</kbd>'],
      ['Orienter la caméra','<kbd>Glisser</kbd> / <kbd>J</kbd> <kbd>L</kbd>'],
      ['Changer de vue','<kbd>V</kbd>'],
      ['Mettre en pause','<kbd>P</kbd> / <kbd>Échap</kbd>']
    ].map(row => '<li><span>' + row[0] + '</span><span class="keyset">' + row[1] + '</span></li>').join('') + '</ul>';
  }
  function showHelp() {
    openInfo('<div class="sheet-inner"><p class="kicker">' + icon('pad') + ' Prise en main</p><h2 id="info-title">Les commandes<span>.</span></h2>' + controlRows() + '<p>Sur écran tactile, utilise le joystick pour avancer et glisse sur le décor pour regarder autour de toi. Les deux boutons servent à sauter et à tirer.</p><button class="button primary" data-start-help>' + icon('play') + 'Jouer maintenant</button></div>');
    $('[data-start-help]').addEventListener('click',() => startGame());
  }
  $$('[data-help]').forEach(button => button.addEventListener('click',showHelp));
  function charTheme(person) { return '--tone:' + person.colors[0] + ';--shade:' + person.colors[1] + ';--light:' + person.colors[2]; }
  let currentFaction = 'sucre';
  function drawRoster(next = currentFaction) {
    const roster = $('#roster'), changed = currentFaction !== next;
    currentFaction = next;
    const list = next === 'sucre' ? sugar : vegetables;
    roster.innerHTML = list.map((id,i) => {
      const person = cast[id];
      return '<button class="fighter" data-person="' + id + '" style="' + charTheme(person) + ';--tilt:' + [-3,2,-1][i] + 'deg" aria-label="Découvrir ' + person.name + '">' +
        icon('star','spark') + icon('star','spark second') + '<img class="art" src="assets/' + id + '.webp" alt="" loading="lazy">' +
        '<span class="fighter-caption"><span class="role-chip">' + person.role + '</span><strong class="fighter-name">' + person.name + '</strong></span><span class="fighter-open" aria-hidden="true"></span></button>';
    }).join('');
    roster.scrollLeft = 0;
    if (changed && !reduce) { roster.classList.remove('changing'); void roster.offsetWidth; roster.classList.add('changing'); }
    $$('[data-faction]').forEach(button => button.setAttribute('aria-pressed',String(button.dataset.faction === next)));
  }
  function statBars(p) {
    const rows = [['Vitesse', (p.speed - 6.4) / 2.4], ['Saut', (p.jump - 8.4) / 2.2], ['Résistance', p.hp / 5], ['Cadence de tir', (0.4 - p.fire) / 0.2]];
    return '<ul class="stats">' + rows.map(r => '<li><span>' + r[0] + '</span><i><b style="width:' + Math.round(Math.max(.2, Math.min(1, r[1])) * 100) + '%"></b></i></li>').join('') + '</ul>';
  }
  function showCharacter(id) {
    const person = cast[id], playable = sugar.includes(id);
    const action = playable ? icon('play') + 'Jouer avec ' + (id === 'mallow' ? 'Mallow' : person.name.split(' ')[0]) : icon('pin') + 'Voir son monde';
    openInfo('<div class="sheet-art" style="' + charTheme(person) + '"><img src="assets/' + id + '.webp" alt=""></div><div class="sheet-inner"><p class="kicker">' + icon(playable ? 'candy' : 'leaf') + (playable ? ' Sucreries' : ' Légumes') + ' · ' + person.role + '</p><h2 id="info-title">' + person.name + '<span>.</span></h2><p>' + person.story + '</p><div class="fact">' + icon('star') + person.gift + '</div>' + (playable ? statBars(person) : '') + '<button class="button primary" id="character-action">' + action + '</button></div>');
    $('#character-action').addEventListener('click',() => {
      if (playable) { state.hero = id; persist(); startGame(); }
      else { info.close(); selectMap(person.world); $('#mondes').scrollIntoView({behavior:reduce ? 'instant' : 'smooth'}); }
    });
  }
  $$('[data-faction]').forEach(button => button.addEventListener('click',() => drawRoster(button.dataset.faction)));
  $('#roster').addEventListener('click',event => { const card = event.target.closest('[data-person]'); if (card) showCharacter(card.dataset.person); });
  drawRoster();
  let scene = 0, selection = 0;
  const sceneImages = $$('.hero-art');
  function showScene(next) {
    scene = (next + worlds.length) % worlds.length;
    const image = sceneImages[scene];
    if (!image.hasAttribute('src')) image.src = image.dataset.src;
    const apply = () => {
      if (image !== sceneImages[scene]) return;
      sceneImages.forEach((element,i) => element.classList.toggle('active',i === scene));
      $('#dial-count').innerHTML = 'Monde ' + number(scene) + ' <b>/ 03</b>'; $('#dial-name').textContent = worlds[scene].name;
    };
    if (image.complete) apply(); else image.addEventListener('load',apply,{once:true});
    selectMap(scene);
  }
  $('#scene-prev').addEventListener('click',() => showScene(scene - 1));
  $('#scene-next').addEventListener('click',() => showScene(scene + 1));
  if (!reduce && matchMedia('(hover:hover)').matches) {
    $('#aventure').addEventListener('pointermove',event => $('#aventure').style.setProperty('--pan',((event.clientX / window.innerWidth - .5) * 7).toFixed(2) + 'px'));
    $('#aventure').addEventListener('pointerleave',() => $('#aventure').style.setProperty('--pan','0px'));
  }
  let swipe;
  $('#aventure').addEventListener('touchstart',event => { if (!event.target.closest('button,a')) swipe = [event.touches[0].clientX,event.touches[0].clientY]; },{passive:true});
  $('#aventure').addEventListener('touchend',event => { if (!swipe) return; const dx = event.changedTouches[0].clientX - swipe[0], dy = event.changedTouches[0].clientY - swipe[1]; swipe = null; if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy)*1.5) showScene(scene + (dx < 0 ? 1 : -1)); },{passive:true});
  function selectMap(index) {
    selection = index;
    $('#atlas-list').innerHTML = worlds.map((world,i) => '<button class="map-tab" data-map="' + i + '" aria-pressed="' + (i === index) + '"><img class="map-thumb" src="assets/' + world.image + '.webp" alt="" loading="lazy"><span><span class="micro">Monde ' + number(i) + '</span><b>' + world.name + '</b></span>' + icon(state.wins.includes(i) ? 'check' : (state.unlocked < i ? 'lock' : 'pin')) + '</button>').join('');
    const world = worlds[index], locked = index > state.unlocked;
    $('#map-picture').src = 'assets/' + world.image + '.webp';
    $('#map-boss').src = 'assets/' + world.boss + '.webp';
    $('#progress').innerHTML = '<span><b>' + state.wins.length + '</b> / 3 mondes libérés</span><i><b style="width:' + (state.wins.length / 3 * 100) + '%"></b></i>';
    $('#map-kicker').textContent = 'Monde ' + number(index); $('#map-name').textContent = world.name; $('#map-story').textContent = world.story;
    $('#map-play span').textContent = locked ? 'Jouer le monde ' + number(state.unlocked) : (state.wins.includes(index) ? 'Rejouer ce monde' : 'Jouer ce monde');
    $('#map-access').textContent = locked ? 'À débloquer après le monde ' + number(index-1) : '';
  }
  $('#atlas-list').addEventListener('click',event => { const tab = event.target.closest('[data-map]'); if (tab) { selectMap(Number(tab.dataset.map)); $('#atlas-list [aria-pressed="true"]').focus({preventScroll:true}); } });
  $('#map-play').addEventListener('click',() => startGame(Math.min(selection,state.unlocked)));
  selectMap(0);
  const menu = $('#menu-button'), nav = $('#site-nav');
  function openMenu(open) { nav.classList.toggle('open',open); menu.setAttribute('aria-expanded',String(open)); menu.setAttribute('aria-label',open ? 'Fermer le menu' : 'Ouvrir le menu'); menu.innerHTML = icon(open ? 'close' : 'menu'); }
  menu.addEventListener('click',() => openMenu(!nav.classList.contains('open')));
  nav.addEventListener('click',() => openMenu(false));
  document.addEventListener('keydown',event => { if (event.key === 'Escape' && nav.classList.contains('open')) { openMenu(false); menu.focus(); } });
  const sections = ['aventure','jouer','personnages','mondes'];
  let navScheduled = false;
  function updateNav() {
    const current = sections.filter(id => document.getElementById(id).getBoundingClientRect().top <= innerHeight * .42).pop() || 'aventure';
    $$('.site-nav a').forEach(link => { if (link.hash === '#' + current) link.setAttribute('aria-current','location'); else link.removeAttribute('aria-current'); });
    navScheduled = false;
  }
  window.addEventListener('scroll',() => { if (!navScheduled) { navScheduled=true; requestAnimationFrame(updateNav); } },{passive:true});
  updateNav();
  let pending = $$('.reveal');
  function reveal() {
    pending = pending.filter(el => {
      if (!reduce && el.getBoundingClientRect().top > innerHeight * .92) return true;
      el.classList.add('in'); return false;
    });
  }
  pending.forEach((el, i) => { el.style.transitionDelay = (i % 3) * 70 + 'ms'; });
  window.addEventListener('scroll', reveal, { passive: true });
  window.addEventListener('resize', reveal);
  reveal();
  const loaded = new Map();
  function script(src) {
    if (loaded.has(src)) return loaded.get(src);
    const result = new Promise((resolve,reject) => {
      const el = document.createElement('script'); el.src = src;
      el.onload = resolve; el.onerror = () => { loaded.delete(src); el.remove(); reject(new Error('Chargement impossible')); };
      document.head.appendChild(el);
    });
    loaded.set(src,result); return result;
  }
  let game = null, launchToken = 0;
  function closeGame() {
    launchToken++; game?.dispose(); game = null; tone.music(false);
    if (gameDialog.open) gameDialog.close();
    keepScroll(); selectMap(selection);
  }
  function completed(index) {
    state.wins = [...new Set([...state.wins,index])];
    state.unlocked = Math.max(state.unlocked,Math.min(2,index+1));
    delete state.saves[index]; persist();
  }
  async function startGame(index) {
    if (gameDialog.open) return;
    if (info.open) info.close();
    openMenu(false); tone.wake(); tone.effect('menu');
    const token = ++launchToken;
    $('#game-curtain').hidden = false; $('#game-shell').classList.add('overlay-up');
    $('#game-card').innerHTML = '<p class="kicker">' + icon('candy') + ' Le Royaume Sucré</p><h2>Ouverture du portail…</h2><p>Les personnages prennent place.</p><div class="panel-actions"><button class="button secondary" id="cancel-load">Retour à l’accueil</button></div>';
    $('#cancel-load').onclick = closeGame;
    gameDialog.showModal(); keepScroll();
    try {
      await script('assets/three.min.js'); await Promise.all(['figurines.js?v=8','decor.js?v=8','game.js?v=8'].map(script));
      if (token !== launchToken || !gameDialog.open) return;
      game = new window.CandyGame({worlds,cast,state,persist,completed,tone,toggleSound,closeGame,icon,controlRows});
      game.start(index);
    } catch (error) {
      if (token !== launchToken) return;
      console.error('Démarrage du jeu',error);
      game?.dispose(); game = null;
      $('#game-shell').classList.add('overlay-up'); $('#game-curtain').hidden = false;
      $('#game-card').innerHTML = '<p class="kicker">Ouverture du portail</p><h2>Le jeu n’a pas démarré.</h2><p>Vérifie que les fichiers du jeu ont fini de charger, puis réessaie.</p><div class="panel-actions"><button class="button primary" id="retry-load">Réessayer</button><button class="button secondary" id="back-load">Retour à l’accueil</button></div>';
      $('#retry-load').onclick = () => { closeGame(); startGame(index); }; $('#back-load').onclick = closeGame;
    }
  }
  $$('[data-play]').forEach(button => button.addEventListener('click',() => startGame()));
  gameDialog.addEventListener('cancel',event => { event.preventDefault(); if (game) game.escape(); else closeGame(); });
  gameDialog.addEventListener('close',keepScroll);
})();
