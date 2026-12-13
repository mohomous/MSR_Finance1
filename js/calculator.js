/**
 * MSR Finance – Financial Calculator Module
 */
(function () {
  'use strict';

  // ── Tab switching ──────────────────────────────────────────
  const tabs  = document.querySelectorAll('.calc-tab');
  const panels = document.querySelectorAll('.calc-panel');

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      panels.forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
      const target = document.getElementById('calc-' + tab.dataset.tab);
      if (target) target.classList.add('active');
    });
  });

  // ── Utility ───────────────────────────────────────────────
  const fmt = n => '€ ' + Math.round(n).toLocaleString('nl-NL');

  /**
   * Sync range ↔ number input, update gradient, trigger calc.
   */
  function linkRangeNumber(rangeId, numId, calcFn) {
    const range = document.getElementById(rangeId);
    const num   = document.getElementById(numId);
    if (!range || !num) return;

    function updateGradient() {
      const min = +range.min, max = +range.max, val = +range.value;
      const pct = ((val - min) / (max - min)) * 100;
      range.style.setProperty('--val', pct + '%');
    }

    range.addEventListener('input', () => {
      num.value = range.value;
      updateGradient();
      calcFn();
    });
    num.addEventListener('input', () => {
      let v = Math.max(+range.min, Math.min(+range.max, +num.value));
      range.value = v;
      updateGradient();
      calcFn();
    });

    updateGradient();
  }

  // ── 1. Mortgage Calculator ─────────────────────────────────
  function calcMortgage() {
    const P  = parseFloat(document.getElementById('loanAmountNum')?.value || 0);
    const r  = parseFloat(document.getElementById('interestRateNum')?.value || 0) / 100 / 12;
    const n  = parseInt(document.getElementById('loanTermNum')?.value || 0) * 12;

    if (!P || !n) return;

    let monthly;
    if (r === 0) {
      monthly = P / n;
    } else {
      monthly = P * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1);
    }

    const total    = monthly * n;
    const interest = total - P;

    const mEl = document.getElementById('monthlyPayment');
    const tEl = document.getElementById('totalPayment');
    const iEl = document.getElementById('totalInterest');

    if (mEl) mEl.textContent = fmt(monthly);
    if (tEl) tEl.textContent = fmt(total);
    if (iEl) iEl.textContent = fmt(interest);
  }

  linkRangeNumber('loanAmount',   'loanAmountNum',   calcMortgage);
  linkRangeNumber('interestRate', 'interestRateNum', calcMortgage);
  linkRangeNumber('loanTerm',     'loanTermNum',     calcMortgage);
  calcMortgage();

  // ── 2. Max Mortgage Calculator ────────────────────────────
  /**
   * Dutch rule-of-thumb: max mortgage ≈ 4.5 × gross annual income
   * Deduct 12 × existing monthly debt × 7 from capacity.
   */
  function calcMaxMortgage() {
    const income1 = parseFloat(document.getElementById('grossIncomeNum')?.value || 0);
    const income2 = parseFloat(document.getElementById('partnerIncomeNum')?.value || 0);
    const debt    = parseFloat(document.getElementById('existingDebtNum')?.value || 0);

    const totalIncome = income1 + income2;
    const baseMax   = totalIncome * 4.5;
    const debtImpact = debt * 12 * 7;
    const maxMortgage = Math.max(0, baseMax - debtImpact);

    // Estimate monthly payment at 4.5% / 30yr
    const r = 0.045 / 12;
    const n = 360;
    const monthly = maxMortgage > 0
      ? maxMortgage * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1)
      : 0;

    const rEl = document.getElementById('maxMortgageResult');
    const mEl = document.getElementById('maxMortgageMonthly');
    if (rEl) rEl.textContent = fmt(maxMortgage);
    if (mEl) mEl.textContent = fmt(monthly);
  }

  linkRangeNumber('grossIncome',    'grossIncomeNum',   calcMaxMortgage);
  linkRangeNumber('partnerIncome',  'partnerIncomeNum', calcMaxMortgage);
  linkRangeNumber('existingDebt',   'existingDebtNum',  calcMaxMortgage);
  calcMaxMortgage();

  // ── 3. Savings Goal Calculator ────────────────────────────
  /**
   * Solve for monthly PMT given FV, PV, and rate.
   * FV = PV*(1+r)^n + PMT*((1+r)^n - 1)/r
   */
  function calcSavings() {
    const goal    = parseFloat(document.getElementById('savingsGoalNum')?.value || 0);
    const initial = parseFloat(document.getElementById('initialSavingsNum')?.value || 0);
    const annRate = parseFloat(document.getElementById('savingsRateNum')?.value || 0) / 100;

    if (!goal) return;

    const monthlyRate = annRate / 12;
    let monthly, timeYears;

    if (monthlyRate === 0) {
      // No interest
      const remaining = goal - initial;
      monthly = remaining / 120; // assume 10yr default
      timeYears = remaining > 0 ? remaining / monthly / 12 : 0;
    } else {
      // Binary search for n (number of months)
      let lo = 1, hi = 600, n = 0;
      while (lo <= hi) {
        const mid = Math.floor((lo + hi) / 2);
        const fv  = initial * Math.pow(1 + monthlyRate, mid);
        // If even saving €0 we reach goal:
        if (fv >= goal) { n = mid; hi = mid - 1; continue; }

        const factor = (Math.pow(1 + monthlyRate, mid) - 1) / monthlyRate;
        const pmtNeeded = (goal - initial * Math.pow(1 + monthlyRate, mid)) / factor;
        if (pmtNeeded > 0) { lo = mid + 1; n = mid; }
        else { hi = mid - 1; n = mid; }
      }
      n = n || 120; // default 10yr

      const fvInit  = initial * Math.pow(1 + monthlyRate, n);
      const factor  = (Math.pow(1 + monthlyRate, n) - 1) / monthlyRate;
      monthly       = Math.max(0, (goal - fvInit) / factor);
      timeYears     = n / 12;
    }

    const mEl = document.getElementById('monthlySavingsNeeded');
    const tEl = document.getElementById('timeToGoal');
    if (mEl) mEl.textContent = fmt(monthly) + '/mo';
    if (tEl) tEl.textContent = timeYears.toFixed(1) + ' yr';
  }

  linkRangeNumber('savingsGoal',    'savingsGoalNum',    calcSavings);
  linkRangeNumber('initialSavings', 'initialSavingsNum', calcSavings);
  linkRangeNumber('savingsRate',    'savingsRateNum',    calcSavings);
  calcSavings();

  // Re-run calcs on language change to keep labels correct
  document.addEventListener('langchange', () => {
    calcMortgage();
    calcMaxMortgage();
    calcSavings();
  });

})();
