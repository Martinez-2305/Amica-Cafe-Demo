// Enquiry form behaviour.
// data-delivery="preview":   validates, then shows a local preview; nothing is sent anywhere.
// data-delivery="formspree": validates, then lets the browser submit the form normally to Formspree,
//                            which shows its own CAPTCHA check (if enabled) and thank-you page.
import { validateEnquiry, submitEnquiry, GATHERING_TYPES } from './enquiry-validate.js?v=54534d2b0b';

const form = document.getElementById('enquiry-form');
const summary = document.getElementById('enquiry-errors');
const button = form && form.querySelector('[data-submit-button]');

if (form && summary && button) {
  const delivery = form.dataset.delivery;
  const $ = (id) => document.getElementById(id);
  // Field id → id of the element that should receive focus from the error summary.
  const fields = { type: 'type-birthday', date: 'date', guests: 'guests', frequency: 'frequency-one-off', name: 'name', email: 'email' };
  let validated = false;

  form.noValidate = true;

  const syncDate = () => {
    const undecided = $('dateUndecided').checked;
    $('date').disabled = undecided;
    if (undecided) $('date').value = '';
  };
  const checkedValue = (name) => (form.querySelector(`input[data-field="${name}"]:checked`) || {}).value || '';
  const syncRecurrence = () => { $('recurrence-field').hidden = checkedValue('frequency') !== 'recurring'; };
  $('dateUndecided').addEventListener('change', syncDate);
  form.querySelectorAll('input[data-field="frequency"]').forEach((r) => r.addEventListener('change', syncRecurrence));
  syncDate();
  syncRecurrence();

  const read = () => ({
    type: checkedValue('type'),
    dateUndecided: $('dateUndecided').checked,
    date: $('date').value,
    time: $('time').value,
    guests: $('guests').value,
    frequency: checkedValue('frequency'),
    recurrence: $('recurrence').value,
    name: $('name').value,
    email: $('email').value,
    phone: $('phone').value,
    notes: $('notes').value,
  });

  function showErrors(errors) {
    for (const key of Object.keys(fields)) {
      const msg = $(`${key}-error`);
      msg.textContent = errors[key] || '';
      const inputs = key === 'type' || key === 'frequency' ? form.querySelectorAll(`input[data-field="${key}"]`) : [$(key)];
      inputs.forEach((input) => {
        if (errors[key]) input.setAttribute('aria-invalid', 'true');
        else input.removeAttribute('aria-invalid');
      });
    }
    const failed = Object.keys(fields).filter((k) => errors[k]);
    summary.hidden = failed.length === 0;
    const list = summary.querySelector('ul');
    list.replaceChildren();
    for (const key of failed) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = `#${fields[key]}`;
      a.textContent = errors[key];
      li.append(a);
      list.append(li);
    }
    if (failed.length) summary.focus();
  }

  function formatDate(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }

  function showReview(v) {
    const review = $('enquiry-review');
    const rows = [
      ['Gathering', GATHERING_TYPES[v.type]],
      ['Preferred date', v.dateUndecided ? 'Date not decided' : formatDate(v.date)],
      ['Preferred time', v.time || 'Not given'],
      ['Approximate guests', String(v.guests)],
      ['How often', v.frequency === 'recurring' ? `Recurring${v.recurrence ? ` (${v.recurrence})` : ''}` : 'One-off'],
      ['Name', v.name],
      ['Email', v.email],
      ['Phone', v.phone || 'Not given'],
      ['Message', v.notes || 'Not given'],
    ];
    const dl = review.querySelector('dl');
    dl.replaceChildren();
    for (const [label, value] of rows) {
      const row = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = label;
      dd.textContent = value; // textContent only: user input is never parsed as HTML
      row.append(dt, dd);
      dl.append(row);
    }
    form.hidden = true;
    review.hidden = false;
    review.focus();
  }

  form.addEventListener('submit', async (event) => {
    if (validated) return; // second pass: let the browser send it
    const result = validateEnquiry(read());
    showErrors(result.errors);
    if (!result.valid) { event.preventDefault(); return; }

    if (delivery === 'formspree') {
      const v = result.values;
      $('subject').value = `New enquiry: ${GATHERING_TYPES[v.type]}, ${v.guests} guests${v.dateUndecided ? '' : `, ${formatDate(v.date)}`}`;
      validated = true;
      button.disabled = true;
      button.textContent = 'Sending…';
      return; // no preventDefault: the browser posts the form to Formspree
    }

    event.preventDefault();
    const outcome = await submitEnquiry(result.values);
    if (outcome.delivered === false) showReview(result.values);
  });

  const edit = document.querySelector('#enquiry-review [data-edit]');
  if (edit) edit.addEventListener('click', () => {
    $('enquiry-review').hidden = true;
    form.hidden = false;
    $(fields.type).focus();
  });

  // If the visitor comes back with the browser's Back button, make the form usable again.
  window.addEventListener('pageshow', () => { validated = false; button.disabled = false; button.textContent = button.dataset.label; });

  // Enabled only once the handler above is attached.
  button.disabled = false;
}
