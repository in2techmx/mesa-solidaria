const mealsGrid = document.getElementById('meals-grid');
const paymentBadge = document.getElementById('payment-badge');
const publishForm = document.getElementById('publish-form');
const publishFeedback = document.getElementById('publish-feedback');
const redeemForm = document.getElementById('redeem-search-form');
const redeemResult = document.getElementById('redeem-result');
const voucherModal = document.getElementById('voucher-modal');
const modalBody = document.getElementById('modal-voucher-body');

function formatMXN(cents) {
  return `$${(cents / 100).toFixed(2)} MXN`;
}

// Navegación por pestañas
document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
    document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
  });
});

async function loadHealth() {
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    paymentBadge.textContent =
      data.payment_mode === 'stripe' ? 'Pagos: Stripe Activo' : 'Pagos: Sandbox Local';
  } catch {
    paymentBadge.textContent = 'Sin conexión';
  }
}

async function loadMeals() {
  const res = await fetch('/api/meals');
  const { meals } = await res.json();

  if (!meals || meals.length === 0) {
    mealsGrid.innerHTML =
      '<div class="card">Aún no hay comidas publicadas. ¡Sé el primer restaurante en publicar!</div>';
    return;
  }

  mealsGrid.innerHTML = meals
    .map((m) => {
      const discount = Math.round((1 - m.solidarity_price_cents / m.list_price_cents) * 100);
      const soldOut = m.quantity_available <= 0;
      return `
        <article class="card meal-card">
          <div>
            <div class="meal-restaurant">${m.restaurant_name} · -${discount}%</div>
            <h3 class="meal-title">${m.title}</h3>
            <p class="meal-desc">${m.description}</p>
          </div>
          <div>
            <div class="price-row">
              <span class="price-solidarity">${formatMXN(m.solidarity_price_cents)}</span>
              <span class="price-list">${formatMXN(m.list_price_cents)}</span>
            </div>
            <p class="meal-meta">
              📍 ${m.pickup_address}<br/>
              🕒 ${m.pickup_schedule}<br/>
              🍽️ Disponibles: <strong>${m.quantity_available}</strong>
            </p>
            <button class="btn btn-primary donate-btn" data-id="${m.id}" ${soldOut ? 'disabled' : ''}>
              ${soldOut ? 'Agotado' : 'Pagar comida solidaria'}
            </button>
          </div>
        </article>
      `;
    })
    .join('');

  document.querySelectorAll('.donate-btn').forEach((btn) => {
    btn.addEventListener('click', () => handleDonate(Number(btn.dataset.id)));
  });
}

async function handleDonate(mealId) {
  const donorName = prompt('Tu nombre (opcional, para el registro de ayuda):', 'Donante Anónimo');
  if (donorName === null) return;

  const res = await fetch('/api/donations/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ meal_id: mealId, donor_name: donorName }),
  });
  const data = await res.json();

  if (!res.ok) {
    alert(data.error || 'No se pudo procesar la donación.');
    return;
  }

  if (data.checkout_url) {
    window.location.href = data.checkout_url;
    return;
  }

  modalBody.innerHTML = `
    <div class="folio-code">${data.voucher.folio}</div>
    <img src="${data.qr_data_url}" alt="Código QR del folio ${data.voucher.folio}" />
    <p><strong>${data.voucher.meal_title}</strong><br/>${data.voucher.restaurant_name}</p>
    <p class="meal-meta">📍 ${data.voucher.pickup_address}<br/>🕒 ${data.voucher.pickup_schedule}</p>
  `;
  voucherModal.showModal();
  await loadMeals();
}

document.getElementById('btn-close-modal').addEventListener('click', () => voucherModal.close());
document.getElementById('btn-refresh').addEventListener('click', loadMeals);

publishForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  publishFeedback.hidden = true;
  const fd = new FormData(publishForm);

  const payload = {
    restaurant_name: fd.get('restaurant_name'),
    title: fd.get('title'),
    description: fd.get('description'),
    list_price_cents: Math.round(Number(fd.get('list_price')) * 100),
    solidarity_price_cents: Math.round(Number(fd.get('solidarity_price')) * 100),
    quantity_available: Number(fd.get('quantity_available')),
    pickup_address: fd.get('pickup_address'),
    pickup_schedule: fd.get('pickup_schedule'),
  };

  const res = await fetch('/api/meals', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();

  publishFeedback.hidden = false;
  if (!res.ok) {
    publishFeedback.className = 'feedback error';
    publishFeedback.textContent = (data.details || [data.error]).join(' ');
    return;
  }

  publishFeedback.className = 'feedback';
  publishFeedback.textContent = `Comida "${data.meal.title}" publicada exitosamente.`;
  publishForm.reset();
  await loadMeals();
});

redeemForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const folio = document.getElementById('folio-input').value.trim().toUpperCase();
  const res = await fetch(`/api/vouchers/${encodeURIComponent(folio)}`);
  const data = await res.json();

  redeemResult.hidden = false;
  if (!res.ok) {
    redeemResult.innerHTML = `<p style="color: var(--danger); font-weight: 600;">${data.error}</p>`;
    return;
  }

  const v = data.voucher;
  const isActive = v.status === 'ACTIVE';
  redeemResult.innerHTML = `
    <h3>Folio: ${v.folio}</h3>
    <p><strong>Platillo:</strong> ${v.meal_title} (${v.restaurant_name})</p>
    <p><strong>Estado:</strong> ${v.status}</p>
    ${isActive ? `<button id="btn-confirm-redeem" class="btn btn-primary">Marcar como CANJEADO</button>` : `<p class="muted">Canjeado el: ${v.redeemed_at}</p>`}
  `;

  if (isActive) {
    document.getElementById('btn-confirm-redeem').addEventListener('click', async () => {
      const r2 = await fetch(`/api/vouchers/${encodeURIComponent(v.folio)}/redeem`, { method: 'POST' });
      const d2 = await r2.json();
      if (!r2.ok) {
        alert(d2.error);
        return;
      }
      redeemResult.innerHTML = `<p style="color: var(--accent); font-weight: 700;">✅ ${d2.message}</p>`;
    });
  }
});

loadHealth();
loadMeals();
