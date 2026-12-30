/**
 * Contratos de interfaz (DTOs) y validadores deterministas para Mesa Solidaria.
 * Cero cajas negras: toda entrada se valida explicitamente antes de tocar la BD.
 */

export function validateCreateMealDTO(body) {
  const errors = [];
  if (!body || typeof body !== 'object') {
    return { valid: false, errors: ['El cuerpo de la solicitud debe ser un objeto JSON.'] };
  }

  const restaurantName = String(body.restaurant_name || '').trim();
  const title = String(body.title || '').trim();
  const description = String(body.description || '').trim();
  const pickupAddress = String(body.pickup_address || '').trim();
  const pickupSchedule = String(body.pickup_schedule || '').trim();

  const listPriceCents = Number(body.list_price_cents);
  const solidarityPriceCents = Number(body.solidarity_price_cents);
  const quantityAvailable = Number(body.quantity_available);

  if (restaurantName.length < 2) errors.push('restaurant_name debe tener al menos 2 caracteres.');
  if (title.length < 3) errors.push('title debe tener al menos 3 caracteres.');
  if (description.length < 5) errors.push('description debe tener al menos 5 caracteres.');
  if (pickupAddress.length < 5) errors.push('pickup_address debe tener al menos 5 caracteres.');
  if (pickupSchedule.length < 3) errors.push('pickup_schedule debe tener al menos 3 caracteres.');

  if (!Number.isInteger(listPriceCents) || listPriceCents <= 0) {
    errors.push('list_price_cents debe ser un entero positivo (centavos).');
  }
  if (!Number.isInteger(solidarityPriceCents) || solidarityPriceCents <= 0) {
    errors.push('solidarity_price_cents debe ser un entero positivo (centavos).');
  }
  if (
    Number.isInteger(listPriceCents) &&
    Number.isInteger(solidarityPriceCents) &&
    solidarityPriceCents >= listPriceCents
  ) {
    errors.push('solidarity_price_cents debe ser estrictamente menor que list_price_cents.');
  }
  if (!Number.isInteger(quantityAvailable) || quantityAvailable < 1) {
    errors.push('quantity_available debe ser un entero mayor o igual a 1.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: {
      restaurant_name: restaurantName,
      title,
      description,
      list_price_cents: listPriceCents,
      solidarity_price_cents: solidarityPriceCents,
      quantity_available: quantityAvailable,
      pickup_address: pickupAddress,
      pickup_schedule: pickupSchedule,
    },
  };
}

export function validateCheckoutDTO(body) {
  const errors = [];
  if (!body || typeof body !== 'object') {
    return { valid: false, errors: ['El cuerpo de la solicitud debe ser un objeto JSON.'] };
  }

  const mealId = Number(body.meal_id);
  const donorName = String(body.donor_name || 'Donante Anónimo').trim() || 'Donante Anónimo';

  if (!Number.isInteger(mealId) || mealId <= 0) {
    errors.push('meal_id debe ser un entero positivo.');
  }
  if (donorName.length > 80) {
    errors.push('donor_name no puede exceder 80 caracteres.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: {
      meal_id: mealId,
      donor_name: donorName,
    },
  };
}
