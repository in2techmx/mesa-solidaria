const STORAGE_MEALS_KEY = 'mesa_solidaria_meals_v1';
const STORAGE_VOUCHERS_KEY = 'mesa_solidaria_vouchers_v1';

const SEED_MEALS = [
  {
    id: 1,
    restaurant_name: 'Cocina Doña Mary',
    title: 'Menú del día completo',
    description: 'Sopa de fideo, pechuga asada con ensalada, arroz, agua de jamaica y tortillas.',
    list_price_cents: 12000,
    solidarity_price_cents: 5500,
    quantity_available: 8,
    pickup_address: 'Av. Reforma 123, Col. Centro',
    pickup_schedule: '13:00 a 17:00 hrs',
  },
  {
    id: 2,
    restaurant_name: 'Taquería El Buen Pastor',
    title: 'Orden de 4 tacos + agua fresca',
    description: 'Tacos al pastor o suadero con verdura, salsa y agua de horchata de 500 ml.',
    list_price_cents: 9500,
    solidarity_price_cents: 4000,
    quantity_available: 12,
    pickup_address: 'Calle Morelos 45, Zona Centro',
    pickup_schedule: '14:00 a 20:00 hrs',
  },
  {
    id: 3,
    restaurant_name: 'Panadería La Espiga',
    title: 'Paquete desayuno solidario',
    description: 'Café de olla o leche, 2 piezas de pan dulce artesanal y torta de jamón.',
    list_price_cents: 8000,
    solidarity_price_cents: 3500,
    quantity_available: 6,
    pickup_address: 'Av. Juárez 88, Col. Obrera',
    pickup_schedule: '08:00 a 12:00 hrs',
  },
];

const mealsGrid = document.getElementById('meals-grid');
const paymentBadge = document.getElementById('payment-badge');
const publishForm = document.getElementById('publish-form');
const publishFeedback = document.getElementById('publish-feedback');
const redeemForm = document.getElementById('redeem-search-form');
const redeemResult = document.getElementById('redeem-result');
const voucherModal = document.getElementById('voucher-modal');
const modalBody = document.getElementById('modal-voucher-body');

function getMeals() {
  const raw = localStorage.getItem(STORAGE_MEALS_KEY);
  if (!raw) {
    localStorage.setItem(STORAGE_MEALS_KEY, JSON.stringify(SEED_MEALS));
    return [...SEED_MEALS];
  }
  return JSON.parse(raw);
}

function saveMeals(meals) {
  localStorage.setItem(STORAGE_MEALS_KEY, JSON.stringify(meals));
}

function getVouchers() {
  const raw = localStorage.getItem(STORAGE_VOUCHERS_KEY);
  return raw ? JSON.parse(raw) : [];
}

function saveVouchers(vouchers) {
  localStorage.setItem(STORAGE_VOUCHERS_KEY, JSON.stringify(vouchers));
}

function formatMXN(cents) {
  return `$${(cents / 100).toFixed(2)} MXN`;
}

function generateFolio() {
  const chars = 'ABCDEF0123456789';
  let code = 'MS-';
  for (let i = 0; i < 8; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function getQrUrl(voucher) {
  const payload = JSON.stringify({
    folio: voucher.folio,
    meal: voucher.meal_title,
    restaurant: voucher.restaurant_name,
  });
  return `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(payload)}`;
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

paymentBadge.textContent = 'Modo: Demo Interactiva (LocalStorage)';

function loadMeals() {
  const meals = getMeals();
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

function handleDonate(mealId) {
  const donorName = prompt('Tu nombre (opcional, para el registro de ayuda):', 'Donante Anónimo');
  if (donorName === null) return;

  const meals = getMeals();
  const meal = meals.find((m) => m.id === mealId);
  if (!meal || meal.quantity_available <= 0) {
    alert('Ya no hay porciones disponibles para esta comida.');
    return;
  }

  meal.quantity_available -= 1;
  saveMeals(meals);

  const voucher = {
    folio: generateFolio(),
    meal_id: meal.id,
    meal_title: meal.title,
    restaurant_name: meal.restaurant_name,
    pickup_address: meal.pickup_address,
    pickup_schedule: meal.pickup_schedule,
    donor_name: donorName.trim() || 'Donante Anónimo',
    amount_paid_cents: meal.solidarity_price_cents,
    status: 'ACTIVE',
    created_at: new Date().toISOString(),
    redeemed_at: null,
  };

  const vouchers = getVouchers();
  vouchers.push(voucher);
  saveVouchers(vouchers);

  modalBody.innerHTML = `
    <div class="folio-code">${voucher.folio}</div>
    <img src="${getQrUrl(voucher)}" alt="Código QR del folio ${voucher.folio}" />
    <p><strong>${voucher.meal_title}</strong><br/>${voucher.restaurant_name}</p>
    <p class="meal-meta">📍 ${voucher.pickup_address}<br/>🕒 ${voucher.pickup_schedule}</p>
  `;
  voucherModal.showModal();
  loadMeals();
}

document.getElementById('btn-close-modal').addEventListener('click', () => voucherModal.close());
document.getElementById('btn-refresh').addEventListener('click', loadMeals);

publishForm.addEventListener('submit', (e) => {
  e.preventDefault();
  publishFeedback.hidden = true;
  const fd = new FormData(publishForm);

  const listPriceCents = Math.round(Number(fd.get('list_price')) * 100);
  const solidarityPriceCents = Math.round(Number(fd.get('solidarity_price')) * 100);

  if (solidarityPriceCents >= listPriceCents) {
    publishFeedback.hidden = false;
    publishFeedback.className = 'feedback error';
    publishFeedback.textContent = 'El precio solidario debe ser estrictamente menor al precio de lista.';
    return;
  }

  const meals = getMeals();
  const newMeal = {
    id: meals.length > 0 ? Math.max(...meals.map((m) => m.id)) + 1 : 1,
    restaurant_name: String(fd.get('restaurant_name')).trim(),
    title: String(fd.get('title')).trim(),
    description: String(fd.get('description')).trim(),
    list_price_cents: listPriceCents,
    solidarity_price_cents: solidarityPriceCents,
    quantity_available: Number(fd.get('quantity_available')),
    pickup_address: String(fd.get('pickup_address')).trim(),
    pickup_schedule: String(fd.get('pickup_schedule')).trim(),
  };

  meals.unshift(newMeal);
  saveMeals(meals);

  publishFeedback.hidden = false;
  publishFeedback.className = 'feedback';
  publishFeedback.textContent = `Comida "${newMeal.title}" publicada exitosamente.`;
  publishForm.reset();
  loadMeals();
});

redeemForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const folio = document.getElementById('folio-input').value.trim().toUpperCase();
  const vouchers = getVouchers();
  const voucher = vouchers.find((v) => v.folio === folio);

  redeemResult.hidden = false;
  if (!voucher) {
    redeemResult.innerHTML = `<p style="color: var(--danger); font-weight: 600;">Folio no encontrado.</p>`;
    return;
  }

  const isActive = voucher.status === 'ACTIVE';
  redeemResult.innerHTML = `
    <h3>Folio: ${voucher.folio}</h3>
    <p><strong>Platillo:</strong> ${voucher.meal_title} (${voucher.restaurant_name})</p>
    <p><strong>Estado:</strong> ${voucher.status}</p>
    ${isActive ? `<button id="btn-confirm-redeem" class="btn btn-primary">Marcar como CANJEADO</button>` : `<p class="muted">Canjeado el: ${voucher.redeemed_at}</p>`}
  `;

  if (isActive) {
    document.getElementById('btn-confirm-redeem').addEventListener('click', () => {
      voucher.status = 'REDEEMED';
      voucher.redeemed_at = new Date().toLocaleString();
      saveVouchers(vouchers);
      redeemResult.innerHTML = `<p style="color: var(--accent); font-weight: 700;">✅ Comida canjeada exitosamente.</p>`;
    });
  }
});

loadMeals();
