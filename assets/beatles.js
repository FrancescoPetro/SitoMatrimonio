// Logica specifica della bozza a tema Beatles:
// 1) RSVP con ricerca del proprio nome nella lista invitati
// 2) Galleria "Lato B": anteprima finché non ci sono foto (dati/foto-lato-b.js)
// 3) Caricamento delle foto degli invitati
//
// Se in dati/config.js è impostato API_URL, ricerca, conferme e foto passano dal servizio Google
// (google-apps-script/Codice.gs). Altrimenti il sito resta in modalità prova.

const API = (window.API_URL || '').trim();

// Rende uguali maiuscole/minuscole e lettere accentate, così "nicolo" trova "Nicolò"
const normalizza = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

function crea(tag, classe, testo) {
  const el = document.createElement(tag);
  if (classe) el.className = classe;
  if (testo != null) el.textContent = testo;
  return el;
}

// Chiamate al servizio Google. Il corpo è inviato come testo semplice per evitare blocchi del browser (CORS).
async function apiGet(parametri) {
  const r = await fetch(API + '?' + new URLSearchParams(parametri));
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
async function apiPost(dati) {
  const r = await fetch(API, { method: 'POST', body: JSON.stringify(dati) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  if (!j.ok) throw new Error(j.errore || 'Errore del servizio');
  return j;
}

// ---------------- RSVP ----------------
// Ogni persona dell'invito può rispondere quando vuole e cambiare idea in seguito:
// cercando di nuovo il nome si vedono le risposte già date e quelle ancora mancanti.
(function () {
  const root = document.querySelector('[data-rsvp-lista]');
  if (!root) return;
  const passi = {
    cerca: root.querySelector('[data-step="cerca"]'),
    conferma: root.querySelector('[data-step="conferma"]'),
    grazie: root.querySelector('[data-step="grazie"]'),
  };
  const input = root.querySelector('[data-cerca]');
  const risultati = root.querySelector('[data-risultati]');
  const form = passi.conferma;
  const errore = root.querySelector('[data-rsvp-errore]');
  const inviaBtn = form.querySelector('button[type="submit"]');
  const campoAllergie = form.querySelector('[name="allergie"]');
  const campoMessaggio = form.querySelector('[name="messaggio"]');
  const minimo = API ? 3 : 2;
  const CHIAVE_PROVA = 'rsvp-prova';
  let invito = null;
  let attesa = null;
  let ultimaRicerca = 0;

  function mostra(nome) {
    Object.entries(passi).forEach(([k, el]) => (el.hidden = k !== nome));
  }

  // In modalità prova le risposte restano solo in questo browser, per poter provare la modifica
  function risposteProva() {
    try { return JSON.parse(localStorage.getItem(CHIAVE_PROVA)) || {}; } catch (e) { return {}; }
  }
  function salvaProva(id, persone) {
    const tutte = risposteProva();
    tutte[id] = tutte[id] || {};
    persone.forEach((p) => (tutte[id][p.nome] = p.presente ? 'si' : 'no'));
    try { localStorage.setItem(CHIAVE_PROVA, JSON.stringify(tutte)); } catch (e) { /* niente */ }
  }

  // Ricerca nella lista di prova (dati/invitati.js), con lo stesso formato del servizio Google
  function cercaLocale(q) {
    const lista = window.INVITATI || [];
    const salvate = risposteProva();
    const trovati = [];
    lista.forEach((g, i) => g.membri.forEach((m) => {
      if (!normalizza(m).includes(q)) return;
      const id = String(i + 1);
      trovati.push({
        persona: m, id, invito: g.gruppo,
        membri: g.membri.map((nome) => ({ nome, presenza: (salvate[id] || {})[nome] || '' })),
      });
    }));
    return trovati.slice(0, 8);
  }

  function messaggio(testo) {
    risultati.replaceChildren(crea('p', 'nessuno', testo));
  }

  function statoInvito(membri) {
    const date = membri.filter((m) => m.presenza).length;
    if (!date) return '';
    if (date === membri.length) return membri.length === 1 ? 'risposta inviata' : 'risposte inviate';
    return date + ' di ' + membri.length + ' risposte';
  }

  function vuotaRicerca() {
    input.value = '';
    risultati.replaceChildren();
    mostra('cerca');
    input.focus();
  }

  input.addEventListener('input', () => {
    clearTimeout(attesa);
    const q = normalizza(input.value);
    if (q.length < minimo) { risultati.replaceChildren(); return; }

    if (!API) { mostraRisultati(cercaLocale(q)); return; }

    messaggio('Cerco…');
    const numero = ++ultimaRicerca;
    attesa = setTimeout(async () => {
      try {
        const j = await apiGet({ azione: 'cerca', q: input.value.trim() });
        if (numero === ultimaRicerca) mostraRisultati(j.risultati || []);
      } catch (err) {
        if (numero === ultimaRicerca) messaggio('Non riusciamo a cercare in questo momento, riprova tra poco.');
      }
    }, 350);
  });

  function mostraRisultati(trovati) {
    risultati.replaceChildren();
    if (!trovati.length) {
      messaggio('Non ti troviamo… prova con il solo cognome, oppure scrivici!');
      return;
    }
    trovati.forEach((t) => {
      const b = crea('button', 'risultato');
      b.type = 'button';
      const stato = statoInvito(t.membri);
      b.append(crea('strong', null, t.persona), crea('small', null, t.invito + (stato ? ' · ' + stato : '')));
      b.addEventListener('click', () => apri(t));
      risultati.append(b);
    });
  }

  function apri(t) {
    invito = t;
    form.reset();
    errore.hidden = true;
    form.querySelector('[data-gruppo]').textContent = t.invito;
    const membri = form.querySelector('[data-membri]');
    membri.replaceChildren();
    t.membri.forEach((m, k) => {
      const riga = crea('div', 'membro');
      const chi = crea('div', 'chi');
      const stato = crea('span', 'stato ' + m.presenza,
        m.presenza === 'si' ? 'Risposta: ci sarà' : m.presenza === 'no' ? 'Risposta: non ci sarà' : 'In attesa di risposta');
      chi.append(crea('strong', null, m.nome), stato);
      const scelta = crea('div', 'scelta');
      [['si', 'Ci sarò'], ['no', 'Non ci sarò']].forEach(([val, testo]) => {
        const lab = crea('label');
        const r = document.createElement('input');
        r.type = 'radio'; r.name = 'p' + k; r.value = val;
        r.checked = m.presenza === val;
        lab.append(r, crea('span', null, testo));
        scelta.append(lab);
      });
      riga.append(chi, scelta);
      membri.append(riga);
    });
    // Allergie e messaggio già inviati non vengono mostrati: lasciandoli vuoti restano quelli di prima
    const giaRisposto = t.membri.some((m) => m.presenza);
    const suggerimento = giaRisposto ? 'Facoltativo · se lo lasci vuoto resta quello già inviato' : 'Facoltativo';
    campoAllergie.placeholder = suggerimento;
    campoMessaggio.placeholder = suggerimento;
    mostra('conferma');
  }

  form.querySelector('[data-indietro]').addEventListener('click', vuotaRicerca);
  root.querySelector('[data-nuova]').addEventListener('click', vuotaRicerca);
  root.querySelector('[data-modifica]').addEventListener('click', () => apri(invito));

  function mostraErrore(testo) {
    errore.textContent = testo;
    errore.hidden = false;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errore.hidden = true;
    const dati = new FormData(form);
    const allergie = (dati.get('allergie') || '').trim();
    const nota = (dati.get('messaggio') || '').trim();

    const scelte = invito.membri
      .map((m, k) => ({ nome: m.nome, prima: m.presenza, ora: dati.get('p' + k) || '' }))
      .filter((p) => p.ora);
    if (!scelte.length) {
      mostraErrore('Scegli “Ci sarò” o “Non ci sarò” per almeno una persona.');
      return;
    }
    // Si inviano le risposte nuove o cambiate (tutte quelle scelte, se c'è anche un messaggio o un'allergia)
    const daInviare = scelte.filter((p) => allergie || nota || p.ora !== p.prima);
    if (!daInviare.length) {
      mostraErrore('Non hai cambiato nessuna risposta.');
      return;
    }
    const persone = daInviare.map((p) => ({ nome: p.nome, presente: p.ora === 'si' }));
    const rsvp = { azione: 'rsvp', id: invito.id, persone, allergie, messaggio: nota, sito_web: dati.get('sito_web') || '' };

    if (API) {
      inviaBtn.disabled = true;
      inviaBtn.textContent = 'Invio in corso…';
      try {
        await apiPost(rsvp);
      } catch (err) {
        mostraErrore('La risposta non è stata inviata. Controlla la connessione e riprova.');
        return;
      } finally {
        inviaBtn.disabled = false;
        inviaBtn.textContent = 'Invia la risposta';
      }
    } else {
      salvaProva(invito.id, persone);
      console.log('Modalità prova: risposta salvata solo in questo browser', rsvp);
    }

    // Aggiorna lo stato mostrato, così "Modifica le risposte" riparte dalle scelte appena inviate
    persone.forEach((p) => {
      const m = invito.membri.find((x) => x.nome === p.nome);
      if (m) m.presenza = p.presente ? 'si' : 'no';
    });
    mostraGrazie(persone);
  });

  function mostraGrazie(persone) {
    const titolo = root.querySelector('[data-grazie-titolo]');
    const tuttiAssenti = persone.every((p) => !p.presente);
    titolo.replaceChildren();
    if (tuttiAssenti) {
      const piu = persone.length > 1;
      titolo.append(
        piu ? 'Ci dispiace che non potrete partecipare…' : 'Ci dispiace che non potrai partecipare…',
        crea('small', null, piu ? 'Suoneremo un pezzo in vostro onore!' : 'Suoneremo un pezzo in tuo onore!'));
    } else {
      titolo.textContent = 'Grazie! Ci vediamo sotto il palco 🎶';
    }

    const mancano = invito.membri.filter((m) => !m.presenza).map((m) => m.nome);
    let testo = persone.length === 1
      ? 'Abbiamo registrato la risposta di ' + persone[0].nome + '.'
      : 'Abbiamo registrato le risposte di ' + persone.map((p) => p.nome).join(', ') + '.';
    if (mancano.length) {
      testo += (mancano.length === 1 ? ' Manca ancora la risposta di ' : ' Mancano ancora le risposte di ') + mancano.join(', ') + ': potete rispondere più avanti cercando di nuovo il nome.';
    }
    root.querySelector('[data-riepilogo]').textContent = testo;
    mostra('grazie');
  }
})();

// ---------------- Lato B ----------------
(function () {
  const box = document.querySelector('[data-lato-b]');
  if (!box) return;
  const foto = window.FOTO_LATO_B || [];

  if (!foto.length) {
    document.querySelector('[data-prossimamente]').hidden = false;
    return;
  }

  const griglia = crea('div', 'grid4');
  foto.forEach((src, i) => {
    const a = crea('a');
    a.href = src; a.target = '_blank'; a.rel = 'noopener';
    const img = document.createElement('img');
    img.src = src; img.alt = 'Foto del matrimonio ' + (i + 1); img.loading = 'lazy';
    a.append(img);
    griglia.append(a);
  });
  box.append(griglia);
})();

// ---------------- Caricamento foto degli invitati ----------------
(function () {
  const root = document.querySelector('[data-upload]');
  if (!root) return;
  const MAX_FOTO = 30;            // foto per ogni invio
  const MAX_MB = 20;              // dimensione massima accettata dal sito
  const MAX_MB_ORIGINALE = 15;    // sopra questa soglia la foto viene ridotta prima dell'invio

  const form = root.querySelector('[data-upload-form]');
  const drop = root.querySelector('[data-drop]');
  const input = root.querySelector('[data-file]');
  const anteprime = root.querySelector('[data-anteprime]');
  const errore = root.querySelector('[data-errore]');
  const invia = root.querySelector('[data-invia]');
  const ok = root.querySelector('[data-upload-ok]');
  let scelte = [];
  let inCorso = false;

  function mostraErrore(testo) {
    errore.textContent = testo;
    errore.hidden = !testo;
  }

  function testoPulsante() {
    return scelte.length ? 'Carica ' + (scelte.length === 1 ? '1 foto' : scelte.length + ' foto') : 'Carica le foto';
  }

  function aggiorna() {
    anteprime.replaceChildren();
    scelte.forEach((f, i) => {
      const box = crea('div', 'anteprima');
      const img = document.createElement('img');
      img.src = f.url; img.alt = f.file.name;
      const x = crea('button', null, '×');
      x.type = 'button';
      x.setAttribute('aria-label', 'Rimuovi ' + f.file.name);
      x.disabled = inCorso;
      x.addEventListener('click', () => {
        URL.revokeObjectURL(f.url);
        scelte.splice(i, 1);
        aggiorna();
      });
      box.append(img, x);
      anteprime.append(box);
    });
    invia.disabled = !scelte.length || inCorso;
    if (!inCorso) invia.textContent = testoPulsante();
  }

  function aggiungi(files) {
    if (inCorso) return;
    mostraErrore('');
    const scartate = [];
    [...files].forEach((file) => {
      if (!file.type.startsWith('image/')) return scartate.push(file.name + ' (non è una foto)');
      if (file.size > MAX_MB * 1024 * 1024) return scartate.push(file.name + ' (più di ' + MAX_MB + ' MB)');
      if (scelte.length >= MAX_FOTO) return scartate.push(file.name + ' (massimo ' + MAX_FOTO + ' foto per volta)');
      scelte.push({ file, url: URL.createObjectURL(file) });
    });
    if (scartate.length) mostraErrore('Non aggiunte: ' + scartate.join(', '));
    aggiorna();
  }

  // Le foto molto pesanti vengono ridotte (lato lungo 3200 px) per stare nei limiti del servizio Google
  async function prepara(file) {
    if (file.size <= MAX_MB_ORIGINALE * 1024 * 1024) return { blob: file, nome: file.name, tipo: file.type };
    try {
      const bmp = await createImageBitmap(file);
      const scala = Math.min(1, 3200 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * scala);
      c.height = Math.round(bmp.height * scala);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
      return { blob, nome: file.name.replace(/\.[^.]+$/, '') + '.jpg', tipo: 'image/jpeg' };
    } catch (err) {
      return { blob: file, nome: file.name, tipo: file.type };
    }
  }

  function inBase64(blob) {
    return new Promise((ris, rif) => {
      const r = new FileReader();
      r.onload = () => ris(String(r.result).split(',')[1]);
      r.onerror = rif;
      r.readAsDataURL(blob);
    });
  }

  input.addEventListener('change', () => { aggiungi(input.files); input.value = ''; });
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', (e) => aggiungi(e.dataTransfer.files));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!scelte.length || inCorso) return;
    const dati = new FormData(form);
    const nome = (dati.get('nome') || '').trim();
    const spam = dati.get('sito_web') || '';
    const daInviare = scelte.slice();
    const fallite = [];

    if (API) {
      inCorso = true;
      aggiorna();
      mostraErrore('');
      for (let i = 0; i < daInviare.length; i++) {
        invia.textContent = 'Caricamento ' + (i + 1) + ' di ' + daInviare.length + '…';
        try {
          const f = await prepara(daInviare[i].file);
          await apiPost({ azione: 'foto', nome, sito_web: spam, file: { nome: f.nome, tipo: f.tipo, base64: await inBase64(f.blob) } });
        } catch (err) {
          fallite.push(daInviare[i]);
        }
      }
      inCorso = false;
    } else {
      console.log('Modalità prova: foto non salvate', { nome, foto: daInviare.map((f) => f.file.name) });
    }

    const riuscite = daInviare.length - fallite.length;
    daInviare.filter((f) => !fallite.includes(f)).forEach((f) => URL.revokeObjectURL(f.url));
    scelte = fallite;
    aggiorna();

    if (fallite.length) {
      mostraErrore((riuscite ? riuscite + ' foto caricate, ma ' : '') +
        (fallite.length === 1 ? '1 foto non è stata caricata' : fallite.length + ' foto non sono state caricate') +
        '. Riprova: sono ancora qui sotto.');
      return;
    }
    form.hidden = true;
    ok.hidden = false;
    root.querySelector('[data-upload-riepilogo]').textContent =
      (riuscite === 1 ? 'Abbiamo ricevuto 1 foto' : 'Abbiamo ricevuto ' + riuscite + ' foto') + (nome ? ', ' + nome : '') + '.';
  });

  root.querySelector('[data-altre]').addEventListener('click', () => {
    form.reset();
    mostraErrore('');
    ok.hidden = true;
    form.hidden = false;
  });
})();

// ---------------- Colonna sonora: il giradischi è il pulsante play/pausa ----------------
// I browser non permettono l'audio automatico: la musica parte solo quando l'invitato clicca.
(function () {
  const pulsante = document.querySelector('[data-musica]');
  const audio = document.querySelector('[data-audio]');
  if (!pulsante || !audio) return;
  const etichetta = pulsante.querySelector('[data-musica-etichetta]');

  function aggiorna(suona) {
    pulsante.classList.toggle('suona', suona);
    pulsante.setAttribute('aria-pressed', String(suona));
    pulsante.setAttribute('aria-label', suona ? 'Metti in pausa la musica' : 'Fai partire la musica');
    etichetta.replaceChildren(crea('span', 'icona', suona ? '❚❚' : '▶'), suona ? ' PAUSA' : ' PLAY');
    etichetta.firstChild.setAttribute('aria-hidden', 'true');
  }

  pulsante.addEventListener('click', () => {
    if (audio.paused) {
      audio.play().catch(() => aggiorna(false));
    } else {
      audio.pause();
    }
  });
  audio.addEventListener('play', () => aggiorna(true));
  audio.addEventListener('pause', () => aggiorna(false));
})();
