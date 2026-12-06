// Contact: copy the address, and a form that checks itself and goes nowhere.
// Nothing here talks to a network; the thank-you says so.

const toast = (() => {
  let timer = 0;
  return (text) => {
    const el = document.getElementById('toast');
    if (!el) return;
    el.replaceChildren(text);
    el.classList.add('is-on');
    clearTimeout(timer);
    timer = setTimeout(() => el.classList.remove('is-on'), 2400);
  };
})();

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Old browsers, or no permission: select it in a throwaway field.
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(field);
    field.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      /* fall through */
    }
    field.remove();
    return ok;
  }
}

const RULES = {
  name: (v) => (v.trim() ? '' : 'Add your name so I know who to write back to.'),
  email: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()) ? '' : 'That address looks incomplete. It should read like name@example.com.'),
  message: (v) => (v.trim().length >= 12 ? '' : 'Say a little more: at least 12 characters.'),
};

export function init(section, { announce }) {
  /* ------------------------------------------------------------------ copy */
  const mail = section.querySelector('.mail');
  if (mail) {
    const hint = mail.querySelector('.mail__hint');
    let reset = 0;
    mail.addEventListener('click', async () => {
      const address = mail.dataset.copy;
      const ok = await copy(address);
      hint.replaceChildren(ok ? 'Copied' : 'Select it');
      mail.classList.toggle('is-copied', ok);
      toast(ok ? `Copied ${address}` : 'Could not copy: select the address and copy it by hand');
      clearTimeout(reset);
      reset = setTimeout(() => {
        hint.replaceChildren('Copy');
        mail.classList.remove('is-copied');
      }, 2000);
    });
  }

  /* ------------------------------------------------------------------ form */
  const form = section.querySelector('.form');
  if (!form) return;
  const done = form.querySelector('.form__done');
  const again = form.querySelector('[data-reset]');
  const fields = Object.keys(RULES).map((name) => ({ name, input: form.elements[name], error: form.querySelector(`#err-${name}`) }));

  const check = ({ input, error, name }) => {
    const message = RULES[name](input.value);
    error.replaceChildren(message);
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
    return !message;
  };

  for (const f of fields) {
    // Once a field has been flagged, tell the visitor as soon as it is fixed.
    f.input.addEventListener('input', () => f.input.hasAttribute('aria-invalid') && check(f));
    f.input.addEventListener('blur', () => f.input.value && check(f));
  }

  const parts = () => [...form.children].filter((c) => c !== done);
  const lock = (on) => {
    for (const c of parts()) c.inert = on;
    done.setAttribute('aria-hidden', String(!on));
    again.tabIndex = on ? 0 : -1;
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const results = fields.map(check);
    const first = fields.find((_, i) => !results[i]);
    if (first) {
      first.input.focus();
      return;
    }
    form.querySelector('[data-name]').replaceChildren(form.elements.name.value.trim().split(/\s+/)[0]);
    form.classList.add('is-sent');
    lock(true);
    announce?.('Message ready. Nothing was sent: this form has no server.');
    again.focus({ preventScroll: true });
  });

  again.addEventListener('click', () => {
    form.reset();
    for (const f of fields) {
      f.input.removeAttribute('aria-invalid');
      f.error.replaceChildren();
    }
    form.classList.remove('is-sent');
    lock(false);
    form.elements.name.focus();
  });
}
