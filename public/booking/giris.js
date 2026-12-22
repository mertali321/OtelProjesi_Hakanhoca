import {
  bindFormInvalidReset,
  bindPasswordToggles,
  bindPhoneFormatting,
  byId,
  clearFormInvalid,
  clearNotice,
  composePhoneValue,
  failFormField,
  notify,
  reportError,
  request,
  safeNextUrl,
  saveSession,
  setPasswordToggleState,
  validateBookingForm,
  verifyStoredSession,
} from './booking-core.js';

const params = new URLSearchParams(window.location.search);
const nextTarget = safeNextUrl(params.get('next'), './rezervasyon.html');
const initialMode = params.get('mode') === 'register';

let busy = false;

function setMode(register) {
  byId('login-form').hidden = register;
  byId('register-form').hidden = !register;
  byId('show-login').setAttribute('aria-pressed', String(!register));
  byId('show-register').setAttribute('aria-pressed', String(register));
  byId('auth-heading').textContent = register ? 'Yeni Müşteri Hesabı' : 'Hoş Geldiniz';
  byId('auth-subtitle').textContent = register
    ? 'Bir dakikada hesabınızı oluşturup rezervasyonunuzu tamamlayın.'
    : 'Rezervasyon işleminize devam etmek için giriş yapın.';

  clearFormInvalid(byId('login-form'));
  clearFormInvalid(byId('register-form'));
  clearNotice();
  for (const btn of document.querySelectorAll('[data-password-toggle]')) {
    setPasswordToggleState(btn, byId(btn.dataset.passwordToggle), false);
  }
  const activeInput = byId(register ? 'reg-first-name' : 'login-username');
  activeInput?.focus({ preventScroll: true });
}

async function handleSubmit(form, registration) {
  if (busy) return;
  if (!validateBookingForm(form)) return;

  const body = Object.fromEntries(new FormData(form));
  for (const key of Object.keys(body)) {
    if (key !== 'password') body[key] = String(body[key] || '').trim();
  }

  if (registration) {
    body.phone = composePhoneValue(body.phoneCode, body.phone);
    delete body.phoneCode;
    if (body.phone.length < 5 || body.phone.length > 20) {
      failFormField(byId('register-phone'), 'Telefon numarası alan koduyla birlikte 5 ile 20 karakter arasında olmalıdır.');
      return;
    }
  }

  const submitBtn = form.querySelector('button[type="submit"]');
  busy = true;
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.setAttribute('aria-busy', 'true');
  }
  clearNotice();

  try {
    const data = await request(registration ? '/customer-auth/register' : '/customer-auth/login', {
      method: 'POST',
      body,
      authenticated: false,
    });
    saveSession(data.token, data.user);
    notify(
      registration ? 'Hesabınız oluşturuldu, yönlendiriliyorsunuz…' : 'Giriş başarılı, yönlendiriliyorsunuz…',
      'success',
    );
    window.location.href = nextTarget;
  } catch (error) {
    reportError(error);
  } finally {
    busy = false;
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.removeAttribute('aria-busy');
    }
  }
}

byId('auth-back-link').href = nextTarget.startsWith('./') || nextTarget.startsWith('/booking/') ? nextTarget : './';
byId('show-login').addEventListener('click', () => setMode(false));
byId('show-register').addEventListener('click', () => setMode(true));

bindPasswordToggles();
bindPhoneFormatting(byId('register-phone-code'), byId('register-phone'));

for (const [id, isReg] of [['login-form', false], ['register-form', true]]) {
  const form = byId(id);
  bindFormInvalidReset(form);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    handleSubmit(form, isReg);
  });
}

setMode(initialMode);

verifyStoredSession().then((session) => {
  if (session.user) {
    window.location.replace(nextTarget);
  }
});
