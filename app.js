'use strict';

const year = document.getElementById('year');
if (year) year.textContent = String(new Date().getFullYear());

const menuButton = document.getElementById('menuButton');
const nav = document.querySelector('.nav-links');
if (menuButton && nav) {
  menuButton.addEventListener('click', () => {
    const expanded = menuButton.getAttribute('aria-expanded') === 'true';
    menuButton.setAttribute('aria-expanded', String(!expanded));
    nav.classList.toggle('nav-open', !expanded);
  });
}

const loginForm = document.getElementById('previewLoginForm');
const toast = document.getElementById('toast');
let toastTimer;

function showToast(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('toast-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('toast-visible'), 4200);
}

if (loginForm) {
  loginForm.addEventListener('submit', (event) => {
    event.preventDefault();
    showToast('Preview only: authentication is not connected. Do not enter a real password here.');
    loginForm.reset();
  });
}
