// Script comune a tutte le bozze del sito di Francesco & Nadia

// --- Conto alla rovescia fino alla cerimonia (1 ottobre 2027, ore 16:00) ---
(function () {
  const target = new Date('2027-10-01T16:00:00+02:00');
  const box = document.querySelector('[data-countdown]');
  if (!box) return;
  const set = (key, val) => {
    const el = box.querySelector('[data-' + key + ']');
    if (el) el.textContent = String(val).padStart(2, '0');
  };
  function tick() {
    const diff = Math.max(0, target - new Date());
    set('giorni', Math.floor(diff / 864e5));
    set('ore', Math.floor(diff / 36e5) % 24);
    set('minuti', Math.floor(diff / 6e4) % 60);
    set('secondi', Math.floor(diff / 1e3) % 60);
  }
  tick();
  setInterval(tick, 1000);
})();

// --- Modulo RSVP ---
// Per ora mostra solo un messaggio di ringraziamento.
// In seguito lo collegheremo a un servizio (es. Formspree o Google Form) per ricevere le risposte.
document.querySelectorAll('form[data-rsvp]').forEach((form) => {
  const guests = form.querySelector('[data-ospiti]');
  form.querySelectorAll('input[name="partecipazione"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      if (guests) guests.hidden = radio.value === 'no' && radio.checked;
    });
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const thanks = form.parentElement.querySelector('[data-grazie]');
    form.hidden = true;
    if (thanks) thanks.hidden = false;
  });
});

// --- Copia IBAN ---
document.querySelectorAll('[data-copia]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const text = document.querySelector(btn.dataset.copia).textContent.trim();
    try {
      await navigator.clipboard.writeText(text);
      const old = btn.textContent;
      btn.textContent = 'Copiato!';
      setTimeout(() => (btn.textContent = old), 1800);
    } catch (_) {
      /* il browser non consente la copia: l'IBAN resta comunque visibile */
    }
  });
});

// --- Comparsa morbida delle sezioni durante lo scorrimento ---
(function () {
  const items = document.querySelectorAll('.reveal');
  if (!('IntersectionObserver' in window)) {
    items.forEach((el) => el.classList.add('visible'));
    return;
  }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (en.isIntersecting) {
        en.target.classList.add('visible');
        io.unobserve(en.target);
      }
    });
  }, { threshold: 0.12 });
  items.forEach((el) => io.observe(el));
})();
