// Let users inspect the password they entered before signing in.
(() => {
  const button = document.querySelector('[data-password-visibility]');
  if (!button) return;
  const password = document.getElementById(button.getAttribute('aria-controls'));
  const eye = button.querySelector('[data-password-eye]');
  const eyeOff = button.querySelector('[data-password-eye-off]');

  button.hidden = false;
  button.addEventListener('click', () => {
    const visible = password.type === 'password';
    password.type = visible ? 'text' : 'password';
    button.setAttribute('aria-label', visible ? 'Ocultar contraseña' : 'Ver contraseña');
    eye.hidden = visible;
    eyeOff.hidden = !visible;
  });
})();
