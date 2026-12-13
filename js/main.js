/**
 * MSR Finance – Main JS
 * Handles: navbar scroll, mobile menu, AOS, back-to-top, contact form, misc.
 */
(function () {
  'use strict';

  document.addEventListener('DOMContentLoaded', () => {

    // ── Navbar scroll behaviour ──────────────────────────────
    const navbar = document.getElementById('navbar');
    function onScroll() {
      if (!navbar) return;
      navbar.classList.toggle('scrolled', window.scrollY > 50);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    // ── Mobile hamburger ──────────────────────────────────────
    const hamburger = document.getElementById('hamburger');
    const navLinks  = document.getElementById('navLinks');
    hamburger?.addEventListener('click', () => {
      const isOpen = hamburger.classList.toggle('open');
      navLinks?.classList.toggle('open', isOpen);
      hamburger.setAttribute('aria-expanded', String(isOpen));
    });
    // Close on nav link click
    navLinks?.querySelectorAll('a').forEach(a => {
      a.addEventListener('click', () => {
        hamburger?.classList.remove('open');
        navLinks.classList.remove('open');
        hamburger?.setAttribute('aria-expanded', 'false');
      });
    });

    // ── Back to top ───────────────────────────────────────────
    const btt = document.getElementById('backToTop');
    window.addEventListener('scroll', () => {
      btt?.classList.toggle('visible', window.scrollY > 400);
    }, { passive: true });
    btt?.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

    // ── Footer year ───────────────────────────────────────────
    const yearEl = document.getElementById('footerYear');
    if (yearEl) yearEl.textContent = new Date().getFullYear();

    // ── Smooth scroll for anchor links ────────────────────────
    document.querySelectorAll('a[href^="#"]').forEach(a => {
      a.addEventListener('click', e => {
        const target = document.querySelector(a.getAttribute('href'));
        if (target) {
          e.preventDefault();
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });

    // ── Lightweight AOS (Animate on Scroll) ───────────────────
    function initAOS() {
      const elements = document.querySelectorAll('[data-aos]');
      const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            const delay = entry.target.dataset.aosDelay || 0;
            setTimeout(() => entry.target.classList.add('aos-animate'), parseInt(delay));
            observer.unobserve(entry.target);
          }
        });
      }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

      elements.forEach(el => observer.observe(el));
    }
    initAOS();

    // ── Contact Form ──────────────────────────────────────────
    const contactForm = document.getElementById('contactForm');
    contactForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = contactForm.querySelector('button[type="submit"]');
      btn?.classList.add('loading');

      const payload = {
        name:    document.getElementById('cName')?.value || '',
        email:   document.getElementById('cEmail')?.value || '',
        subject: document.getElementById('cSubject')?.value || '',
        message: document.getElementById('cMsg')?.value || '',
      };

      try {
        if (window.MSR_DB) {
          const { error } = await window.MSR_DB.submitContactMessage(payload);
          if (error) throw new Error(error.message);
        } else {
          await new Promise(r => setTimeout(r, 600));
        }
        showToast('✓ Message sent!', 'success');
        contactForm.reset();
      } catch (err) {
        showToast('Error: ' + err.message, 'error');
      } finally {
        btn?.classList.remove('loading');
      }
    });

    // ── Navbar logo swap ──────────────────────────────────────
    // Already handled via CSS .scrolled class

    // ── Active nav link highlight ─────────────────────────────
    const sections = document.querySelectorAll('section[id]');
    const navALinks = document.querySelectorAll('.navbar__links a[href^="#"]');

    const sectionObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          navALinks.forEach(a => {
            a.classList.toggle('active', a.getAttribute('href') === '#' + entry.target.id);
          });
        }
      });
    }, { threshold: 0.4 });

    sections.forEach(s => sectionObserver.observe(s));

  });

  // ── Toast (global) ────────────────────────────────────────
  function showToast(msg, type = '') {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.className = 'toast show ' + type;
    setTimeout(() => { toast.className = 'toast'; }, 3500);
  }
  window.showToast = showToast;

})();
